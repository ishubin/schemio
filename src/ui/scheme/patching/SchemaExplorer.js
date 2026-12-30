
/**
 * @typedef {Object} PatchSchema
 * @property {string} type - type of the object (if `ignored` than this object is ignored in both patch generation and application)
 * @property {string} [of] - used when type = 'array', then it specifies the type of the elements in the array
 * @property {number} [min] - minimum value for a number
 * @property {number} [max] - maximum value for a number
 * @property {string} [childrenField]
 * @property {Array<string>} patching - array of support patching operations on this object (e.g. replace, delete, patch-text, patch-id-array, patch-map, modify, etc)
 * @property {Object.<string, PatchSchema>} [fields]
 * @property {string} [conditionalParentField] - used when type = 'conditional', specifies the parent field that defines the condition for this object patching operation
 * @property {Array<PatchSchemaCondition>} [conditions]
 */


/**
 * @typedef {PatchSchema & {on: string}} PatchSchemaCondition
 */

export class SchemaExplorer {
    /**
     * @param {PatchSchema} schema
     * @param {Array<string>} fieldPath
     * @param {boolean} autoAncestry - true if this schema or any ancestor supports 'auto' patching
     */
    constructor(schema, fieldPath = [], autoAncestry = false) {
        /** @type {PatchSchema} */
        this.schema = schema;

        /** @type {Array<string>} */
        this.fieldPath = fieldPath;

        /** @type {boolean} */
        this.autoAncestry = autoAncestry ||
            (Array.isArray(schema.patching) && schema.patching.indexOf('auto') >= 0);
    }

    /**
     * Returns the raw field schema for a given field name without resolving
     * conditional schemas. Matches named fields first, then the wildcard '*'.
     *
     * @param {string} name
     * @returns {PatchSchema|null}
     */
    getFieldSchema(name) {
        if (!this.schema.fields) {
            return null;
        }
        if (this.schema.fields.hasOwnProperty(name)) {
            return this.schema.fields[name];
        }
        return this.schema.fields['*'] || null;
    }

    /**
     * Returns true if the named field has a conditional schema.
     *
     * @param {string} name
     * @returns {boolean}
     */
    isConditionalField(name) {
        const fieldSchema = this.getFieldSchema(name);
        return !!fieldSchema && fieldSchema.type === 'conditional';
    }

    /**
     * Returns the schema explorer for a named field, resolving conditional
     * schemas against the provided object (typically the modified object).
     *
     * @param {string} name - name of the field in the current object schema
     * @param {Object} [object] - object used to resolve conditional schemas
     * @returns {SchemaExplorer|null}
     */
    getField(name, object) {
        const fieldSchema = this.getFieldSchema(name);
        if (!fieldSchema) {
            return null;
        }

        const fieldPath = this.fieldPath.concat([name]);
        if (fieldSchema.type !== 'conditional') {
            return new SchemaExplorer(fieldSchema, fieldPath, this.autoAncestry);
        }

        // field schema is conditional
        if (!fieldSchema.conditionalParentField || !Array.isArray(fieldSchema.conditions)) {
            return null;
        }

        const conditionalValue = object ? object[fieldSchema.conditionalParentField] : undefined;

        let conditionalSchema = null;
        for (let i = 0; i < fieldSchema.conditions.length; i++) {
            if (!conditionalSchema && fieldSchema.conditions[i].on === null) {
                conditionalSchema = fieldSchema.conditions[i];
            }
            if (fieldSchema.conditions[i].on === conditionalValue) {
                conditionalSchema = fieldSchema.conditions[i];
                break;
            }
        }
        if (!conditionalSchema) {
            return null;
        }

        return new SchemaExplorer(conditionalSchema, fieldPath, this.autoAncestry);
    }

    /**
     * Navigates to a sub-schema at the given relative path, resolving
     * conditional schemas against the provided object at each level.
     * Used during patch application to find the schema for a change target.
     * Throws an error if the path cannot be resolved in the schema.
     *
     * @param {Array<string>} path - relative path from current position
     * @param {Object} [object] - the object at current position (for conditional resolution)
     * @returns {SchemaExplorer}
     */
    navigate(path, object) {
        let current = this;
        let currentObj = object;
        for (const segment of path) {
            current = current.getField(segment, currentObj);
            if (!current) {
                const fullPath = this.fieldPath.concat(path).join('.');
                throw new Error(`Cannot resolve schema for path "${fullPath}" at segment "${segment}"`);
            }
            currentObj = currentObj ? currentObj[segment] : undefined;
        }
        return current;
    }

    /**
     * Checks whether a wire delete operation at the given path is permitted
     * by the schema. Returns false for:
     *   - unresolvable paths (field not in schema, no wildcard)
     *   - structural childrenField targets (always skipped, even with
     *     explicit delete permission)
     *   - fields whose schema doesn't include 'delete' and have no
     *     'auto' ancestry
     *
     * Conditional schemas are resolved against the current document state
     * at each level, so permission reflects discriminator values as they
     * exist at the time this delete is applied.
     *
     * @param {Array<string>} path - relative path from current position
     * @param {Object} obj - the object at current position
     * @returns {boolean}
     */
    canDelete(path, obj) {
        if (!path || path.length === 0) {
            return false;
        }

        let current = this;
        let currentObj = obj;

        // Walk intermediate segments
        for (let i = 0; i < path.length - 1; i++) {
            const segment = path[i];
            if (segment === current.schema.childrenField) {
                return false; // structural field, never via wire ops
            }
            const child = current.getField(segment, currentObj);
            if (!child) {
                // A conditional field whose discriminator doesn't resolve
                // to any condition (e.g. deprecated shape/effect). The
                // generator vetted this delete against the modified-side
                // schema — trust it and allow the delete through so stale
                // properties are cleaned up on the server.
                const rawSchema = current.getFieldSchema(segment);
                if (rawSchema && rawSchema.type === 'conditional') {
                    return true;
                }
                return false; // truly unresolvable path
            }
            current = child;
            currentObj = currentObj ? currentObj[segment] : undefined;
        }

        const lastSegment = path[path.length - 1];

        // Structural childrenField: always skip direct wire deletes,
        // even if a schema entry explicitly grants delete permission.
        if (lastSegment === current.schema.childrenField) {
            return false;
        }

        const fieldExplorer = current.getField(lastSegment, currentObj);
        if (!fieldExplorer) {
            // Same as above: unresolvable conditional — trust the generator.
            const rawSchema = current.getFieldSchema(lastSegment);
            if (rawSchema && rawSchema.type === 'conditional') {
                return true;
            }
            // Field not in schema (no named entry, no wildcard). When the
            // parent has auto ancestry, dynamic fields are covered by auto
            // patching and may be deleted.
            return current.autoAncestry;
        }

        // Auto ancestry (this field or any ancestor supports 'auto')
        if (fieldExplorer.autoAncestry) {
            return true;
        }

        // Explicit delete permission on the resolved field schema
        return fieldExplorer.supportsOp('delete');
    }

    /**
     * Checks whether a wire replace operation at the given path is permitted by the schema.
     * Returns false for:
     *   - unresolvable paths (field not in schema, no wildcard, no auto ancestry)
     *   - structural childrenField targets
     *   - fields whose schema doesn't support 'replace' and have no 'auto' ancestry
     *   - values that fail schema type validation (e.g. null for concrete types, wrong primitive type)
     *
     * Null is valid for auto-patched and any/missing-type fields, invalid for concrete schema-driven fields.
     *
     * @param {Array<string>} path - relative path from current position
     * @param {*} value - the replacement value
     * @param {Object} obj - the object at current position
     * @returns {boolean}
     */
    canReplace(path, value, obj) {
        if (!path || path.length === 0) {
            return false;
        }

        let current = this;
        let currentObj = obj;

        // Walk intermediate segments
        for (let i = 0; i < path.length - 1; i++) {
            const segment = path[i];
            if (segment === current.schema.childrenField) {
                return false;
            }
            const child = current.getField(segment, currentObj);
            if (!child) {
                const rawSchema = current.getFieldSchema(segment);
                if (rawSchema && rawSchema.type === 'conditional') {
                    return true; // option B: trust the generator
                }
                return false;
            }
            current = child;
            currentObj = currentObj ? currentObj[segment] : undefined;
        }

        const lastSegment = path[path.length - 1];

        if (lastSegment === current.schema.childrenField) {
            return false;
        }

        const fieldExplorer = current.getField(lastSegment, currentObj);
        if (!fieldExplorer) {
            const rawSchema = current.getFieldSchema(lastSegment);
            if (rawSchema && rawSchema.type === 'conditional') {
                return true;
            }
            // Dynamic field: auto ancestry permits any replacement
            return current.autoAncestry;
        }

        // Operation support: explicit 'replace' or auto ancestry
        if (!fieldExplorer.supportsOp('replace') && !fieldExplorer.autoAncestry) {
            return false;
        }

        // Value validation against the resolved schema
        return fieldTypeMatchesSchema(value, fieldExplorer.schema);
    }

    /**
     * Returns the first patching operation for this schema, or null if none.
     *
     * @returns {string|null}
     */
    get patchingOp() {
        const patching = this.schema.patching;
        if (!Array.isArray(patching) || patching.length === 0) {
            return null;
        }
        return patching[0];
    }

    /**
     * Returns true if this schema supports the given patching operation.
     *
     * @param {string} op
     * @returns {boolean}
     */
    supportsOp(op) {
        return Array.isArray(this.schema.patching) && this.schema.patching.indexOf(op) >= 0;
    }

    /**
     * @param {*} value
     * @returns {boolean}
     */
    fieldTypeMatchesSchema(value) {
        return fieldTypeMatchesSchema(value, this.schema);
    }
}

/**
 *
 * @param {*} value
 * @param {PatchSchema} schema
 */
export function fieldTypeMatchesSchema(value, schema) {
    if (!schema.type || schema.type ===  'any') {
        return true;
    }
    if (value === null) {
        return false;
    }
    const type = typeof value;

    if (schema.type === 'array') {
        return Array.isArray(value) && arrayTypeMatchesSchema(value, schema);
    }
    if (schema.type === 'map' || schema.type === 'object') {
        return type === 'object' && !Array.isArray(value);
    }
    return schema.type === type;
}

/**
 *
 * @param {Array} arr
 * @param {PatchSchema} schema
 */
function arrayTypeMatchesSchema(arr, schema) {
    if (!schema.of) {
        return true;
    }
    let matches = true;
    const itemSchema = {type: schema.of, fields: schema.fields};
    for (let i = 0; i < arr.length && matches; i++) {
        matches = fieldTypeMatchesSchema(arr[i], itemSchema);
    }
    return matches;
}

