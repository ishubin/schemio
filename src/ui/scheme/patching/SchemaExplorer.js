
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
     */
    constructor(schema, fieldPath = []) {
        /** @type {PatchSchema} */
        this.schema = schema;

        /** @type {Array<string>} */
        this.fieldPath = fieldPath;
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
            return new SchemaExplorer(fieldSchema, fieldPath);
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

        return new SchemaExplorer(conditionalSchema, fieldPath);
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

