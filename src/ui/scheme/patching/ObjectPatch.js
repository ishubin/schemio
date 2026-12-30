import utils from "../../utils";
import { forEach, forEachObject } from "../../collections";
import { SchemaExplorer, fieldTypeMatchesSchema } from "./SchemaExplorer";
import { generateIdArrayPatch, applyIdArrayPatch } from "./IDArrayPatch";
import { generateArrayPatch, generateStringPatch, applyStringPatch, applyArrayPatch } from "./LCSPatch";
import { generateMapPatch, applyMapPatch } from "./MapPatch";
import { generateSetPatch, applySetPatch } from "./SetPatch";

/**
 * @typedef {Object} PatchChange
 * @property {string} [id]
 * @property {Array<string>} path
 * @property {string} op
 * @property {Array<PatchChange>} [changes]
 * @property {any} [value]
 * @property {Object} [patch]
 */

/**
 * Generates patch operations for a plain object by comparing origin and
 * modified versions field by field, guided by the schema.
 *
 * Fields are processed in this order:
 *   1. deletes for fields present in origin but missing in modified
 *   2. named non-conditional schema fields
 *   3. named conditional schema fields (resolved against the modified object)
 *   4. remaining fields covered by the wildcard '*' schema
 *
 * @param {Object} origin
 * @param {Object} modified
 * @param {SchemaExplorer} explorer
 * @param {SchemaExplorer|null} originExplorer - origin-side schema explorer
 *   for delete permission checks. When null, falls back to the modified-side
 *   explorer. Used in cases when conditional schema switch to another due
 *   a change in conditionalParentField.
 * @returns {Array<PatchChange>}
 */
export function generateObjectPatch(origin, modified, explorer, originExplorer = null) {
    if (!utils.isPlainObject(modified)) {
        return [];
    }
    if (!utils.isPlainObject(origin)) {
        origin = {};
    }

    const schema = explorer.schema;
    const fieldPath = explorer.fieldPath;
    // Removals check permission against the origin-side schema.
    // Additions and changes use the modified-side schema.
    const deleteExplorer = originExplorer || explorer;

    const ops = [];
    const fieldNames = new Set();

    // Phase 1: iterate origin fields. Fields also present in modified are
    // tracked for later processing. Fields missing from modified are
    // candidates for delete operations (gated by the schema).
    forEachObject(origin, (value, name) => {
        if (modified.hasOwnProperty(name)) {
            fieldNames.add(name);
            return;
        }
        const hasNamedField = schema.fields && schema.fields.hasOwnProperty(name);
        const hasWildcardField = schema.fields && schema.fields.hasOwnProperty('*');
        const hasStructuralField = name === schema.childrenField;
        if (!hasNamedField && !hasWildcardField && !hasStructuralField) {
            return; // fields outside the schema are never patched
        }
        if (hasStructuralField && !hasNamedField) {
            return; // structural childrenField is managed by id-array patching, not wire deletes
        }
        const fieldSchema = hasNamedField ? schema.fields[name] : null;
        if (fieldSchema && fieldSchema.type === 'ignored') {
            return; // ignored fields are never patched
        }
        // Named patchable fields are handled below; conditional fields,
        // fields without patching methods, and wildcard-covered fields are
        // deleted here. Delete permission is checked against the origin-side schema
        const handledBelow = fieldSchema &&
            fieldSchema.type !== 'conditional' &&
            Array.isArray(fieldSchema.patching) && fieldSchema.patching.length > 0;
        if (!handledBelow) {
            if (deleteExplorer.canDelete([name], origin)) {
                ops.push({op: 'delete', path: fieldPath.concat(name)});
            }
        }
    });

    // Phase 2: track all modified field names
    forEachObject(modified, (value, name) => fieldNames.add(name));

    // Phase 3: separate named field schemas from the wildcard schema
    const namedFields = new Map();
    let wildcardSchema = null;
    if (schema.fields) {
        for (let name in schema.fields) {
            if (!schema.fields.hasOwnProperty(name)) {
                continue;
            }
            if (name === '*') {
                wildcardSchema = schema.fields[name];
            } else {
                namedFields.set(name, schema.fields[name]);
            }
        }
    }

    // Recursive reference passed to sub-patch generators (id-array, map)
    const objectPatchGenerator = (originObj, modifiedObj, childExplorer) => {
        return generateObjectPatch(originObj, modifiedObj, childExplorer);
    };

    /**
     * Generates patch operations for a single field and appends them to ops.
     *
     * @param {PatchSchema} fieldSchema
     * @param {string} fieldName
     */
    const processField = (fieldSchema, fieldName) => {
        fieldNames.delete(fieldName);
        if (!Array.isArray(fieldSchema.patching) || fieldSchema.patching.length === 0) {
            return;
        }
        const op = fieldSchema.patching[0];

        let originValue = origin[fieldName];
        const modifiedValue = modified[fieldName];
        const hasModifiedValue = modified.hasOwnProperty(fieldName);
        let shouldHealOrigin = false;

        // Validate values and heal inconsistent origin values when the
        // schema supports it. Invalid modified values are rejected silently.
        if (op !== 'replace' && op !== 'auto' && hasModifiedValue) {
            const modifiedContainerValid = (op !== 'modify' && op !== 'patch-map') || utils.isPlainObject(modifiedValue);
            const modifiedValueValid = modifiedValue !== null &&
                typeof modifiedValue !== 'undefined' &&
                fieldTypeMatchesSchema(modifiedValue, fieldSchema) &&
                modifiedContainerValid;
            if (!modifiedValueValid) {
                return;
            }

            let originValueValid = originValue !== null &&
                typeof originValue !== 'undefined' &&
                fieldTypeMatchesSchema(originValue, fieldSchema);
            if (op === 'patch-text') {
                originValueValid = typeof originValue === 'string';
            } else if (op === 'modify' || op === 'patch-map') {
                originValueValid = utils.isPlainObject(originValue);
            } else if (op === 'patch-set' || op === 'patch-array' || op === 'patch-id-array') {
                originValueValid = Array.isArray(originValue);
            }

            if (!originValueValid) {
                if (fieldSchema.patching.indexOf('replace') >= 0) {
                    ops.push({
                        op: 'replace',
                        path: fieldPath.concat([fieldName]),
                        value: utils.clone(modifiedValue)
                    });
                    return;
                }
                shouldHealOrigin = true;
                // Diff against a valid empty value; apply heals the inconsistent origin.
                if (op === 'patch-text') {
                    originValue = originValue === null || typeof originValue === 'undefined' ? '' : String(originValue);
                } else if (op === 'modify' || op === 'patch-map') {
                    originValue = {};
                } else if (op === 'patch-set' || op === 'patch-array' || op === 'patch-id-array') {
                    originValue = [];
                } else {
                    ops.push({
                        op: 'replace',
                        path: fieldPath.concat([fieldName]),
                        value: utils.clone(modifiedValue)
                    });
                    return;
                }
            }
        }

        if (origin.hasOwnProperty(fieldName) && !modified.hasOwnProperty(fieldName)) {
            if (deleteExplorer.canDelete([fieldName], origin)) {
                ops.push({
                    path: fieldPath.concat([fieldName]),
                    op: 'delete',
                });
            }
        } else if (op === 'replace') {
            if (!utils.equals(originValue, modifiedValue) && fieldTypeMatchesSchema(modifiedValue, fieldSchema)) {
                ops.push({
                    path: fieldPath.concat([fieldName]),
                    op: 'replace',
                    value: utils.clone(modifiedValue)
                });
            }
        } else if (op === 'patch-text') {
            if (shouldHealOrigin || !utils.equals(originValue, modifiedValue)) {
                ops.push({
                    path: fieldPath.concat([fieldName]),
                    op: 'patch-text',
                    patch: generateStringPatch(originValue, modifiedValue)
                });
            }
        } else if (op === 'modify' && originValue && modifiedValue) {
            const childExplorer = new SchemaExplorer(fieldSchema, shouldHealOrigin ? [] : fieldPath.concat([fieldName]), explorer.autoAncestry);
            const childOriginExplorer = originExplorer
                ? new SchemaExplorer(fieldSchema, shouldHealOrigin ? [] : fieldPath.concat([fieldName]), originExplorer.autoAncestry)
                : null;
            const changes = generateObjectPatch(originValue, modifiedValue, childExplorer, childOriginExplorer);
            if (shouldHealOrigin) {
                ops.push({
                    path: fieldPath.concat([fieldName]),
                    op: 'modify',
                    changes: changes
                });
            } else {
                ops.push(...changes);
            }
        } else if (op === 'patch-set') {
            const changes = generateSetPatch(originValue, modifiedValue);
            if (shouldHealOrigin || (changes && changes.length > 0)) {
                ops.push({
                    path: fieldPath.concat([fieldName]),
                    op: 'patch-set',
                    changes: changes
                });
            }
        } else if (op === 'patch-id-array') {
            if (fieldTypeMatchesSchema(modifiedValue, fieldSchema)) {
                const fieldExplorer = new SchemaExplorer(fieldSchema, fieldPath.concat([fieldName]));
                const changes = generateIdArrayPatch(originValue, modifiedValue, fieldExplorer, objectPatchGenerator);
                if (shouldHealOrigin || (changes && changes.length > 0)) {
                    ops.push({
                        path: fieldPath.concat([fieldName]),
                        op: 'patch-id-array',
                        changes: changes
                    });
                }
            }
        } else if (op === 'patch-map') {
            const fieldExplorer = new SchemaExplorer(fieldSchema, fieldPath.concat([fieldName]));
            const changes = generateMapPatch(originValue, modifiedValue, fieldExplorer, objectPatchGenerator);
            if (shouldHealOrigin || (changes && changes.length > 0)) {
                ops.push({
                    path: fieldPath.concat([fieldName]),
                    op: 'patch-map',
                    changes: changes
                });
            }
        } else if (op === 'patch-array') {
            if (fieldTypeMatchesSchema(modifiedValue, fieldSchema)) {
                const arrayPatch = generateArrayPatch(originValue, modifiedValue);
                const hasChanges = arrayPatch && (
                    (arrayPatch.delete && arrayPatch.delete.length > 0) ||
                    (arrayPatch.add && arrayPatch.add.length > 0) ||
                    (arrayPatch.replace && arrayPatch.replace.length > 0)
                );
                if (arrayPatch && (shouldHealOrigin || hasChanges)) {
                    ops.push({
                        path: fieldPath.concat([fieldName]),
                        op: 'patch-array',
                        patch: arrayPatch
                    });
                }
            }
        } else if (op === 'auto') {
            const autoOps = generateAutoPatch(origin, modified, fieldName, fieldPath, fieldSchema);
            ops.push(...autoOps);
        }
    };

    // Phase 4: process named non-conditional fields first. Conditional fields
    // are postponed until all other changes are generated.
    const conditionalFields = [];
    namedFields.forEach((fieldSchema, fieldName) => {
        if (fieldSchema.type !== 'conditional') {
            processField(fieldSchema, fieldName);
        } else {
            conditionalFields.push({fieldSchema, fieldName});
        }
    });

    // Phase 5: process conditional fields, resolving the condition against
    // the modified object. When the conditional parent field (discriminator)
    // was also changed, delete ops are inserted before the discriminator
    // change and the remaining ops after it.
    conditionalFields.forEach(({fieldSchema, fieldName}) => {
        if (!modified.hasOwnProperty(fieldName)) {
            return;
        }
        if (!fieldSchema.conditionalParentField || !Array.isArray(fieldSchema.conditions)) {
            return;
        }
        const fieldExplorer = explorer.getField(fieldName, modified);
        if (!fieldExplorer) {
            return;
        }
        // Resolve the origin-side schema for delete permission checks.
        // When the origin's discriminator is unresolvable, originExplorer
        // is null and the nested call falls back to modified-side permissions
        const originFieldExplorer = explorer.getField(fieldName, origin);
        const cOps = generateObjectPatch(origin[fieldName], modified[fieldName], fieldExplorer, originFieldExplorer);
        if (cOps.length === 0) {
            return;
        }
        const cIdx = ops.findIndex(op =>
            op.path.length === fieldPath.length + 1 &&
            op.path[fieldPath.length] === fieldSchema.conditionalParentField
        );
        if (cIdx < 0) {
            ops.push(...cOps);
        } else {
            const deleteOps = [];
            const otherOps = [];
            cOps.forEach(cOp => {
                if (cOp.op === 'delete') {
                    deleteOps.push(cOp);
                } else {
                    otherOps.push(cOp);
                }
            });
            ops.splice(cIdx, 0, ...deleteOps);
            ops.splice(cIdx + deleteOps.length + 1, 0, ...otherOps);
        }
    });

    // Phase 6: process remaining fields through the wildcard schema
    if (wildcardSchema) {
        fieldNames.forEach(fieldName => {
            processField(wildcardSchema, fieldName);
        });
    }

    return ops;
}

/**
 * Generates patch operations for 'auto' patching mode by detecting types at
 * runtime.
 *
 * @param {Object} originObject
 * @param {Object} modifiedObject
 * @param {string} field
 * @param {Array<string>} fieldPath
 * @param {PatchSchema} fieldSchema
 * @returns {Array<PatchChange>}
 */
function generateAutoPatch(originObject, modifiedObject, field, fieldPath, fieldSchema) {
    const ops = [];
    const originValue = originObject[field];
    const modifiedValue = modifiedObject[field];

    // If field was deleted
    if (!modifiedObject.hasOwnProperty(field) && originObject.hasOwnProperty(field)) {
        ops.push({
            path: fieldPath.concat([field]),
            op: 'delete',
        });
        return ops;
    }

    // If field was added
    if (!originObject.hasOwnProperty(field) && modifiedObject.hasOwnProperty(field)) {
        ops.push({
            path: fieldPath.concat([field]),
            op: 'replace',
            value: utils.clone(modifiedValue)
        });
        return ops;
    }

    // Arrays and plain objects are different value kinds although typeof both is 'object'.
    if (Array.isArray(originValue) !== Array.isArray(modifiedValue)) {
        ops.push({
            path: fieldPath.concat([field]),
            op: 'replace',
            value: utils.clone(modifiedValue)
        });
        return ops;
    }

    // If values are equal, no patch needed
    if (utils.equals(originValue, modifiedValue)) {
        return ops;
    }

    const originType = typeof originValue;
    const modifiedType = typeof modifiedValue;

    // Handle null values
    const originIsNull = originValue === null;
    const modifiedIsNull = modifiedValue === null;

    // Type mismatch (including null) -> use replace
    if (originType !== modifiedType || originIsNull !== modifiedIsNull) {
        ops.push({
            path: fieldPath.concat([field]),
            op: 'replace',
            value: utils.clone(modifiedValue)
        });
        return ops;
    }

    // Both are objects (not arrays, not null)
    if (originType === 'object' && !Array.isArray(originValue) && originValue !== null) {
        const autoFieldSchema = {
            type: 'object',
            patching: ['auto'],
            fields: {
                '*': {type: 'any', patching: ['auto']}
            }
        };
        const autoExplorer = new SchemaExplorer(autoFieldSchema, []);
        const nestedOps = generateObjectPatch(originValue, modifiedValue, autoExplorer);
        if (nestedOps.length > 0) {
            ops.push({
                path: fieldPath.concat([field]),
                op: 'modify',
                changes: nestedOps
            });
        }
        return ops;
    }

    // Both are arrays
    if (Array.isArray(originValue) && Array.isArray(modifiedValue)) {
        const arrayPatch = generateArrayPatch(originValue, modifiedValue);
        if (arrayPatch && (
            (arrayPatch.delete && arrayPatch.delete.length > 0) ||
            (arrayPatch.add && arrayPatch.add.length > 0) ||
            (arrayPatch.replace && arrayPatch.replace.length > 0))) {
            ops.push({
                path: fieldPath.concat([field]),
                op: 'patch-array',
                patch: arrayPatch
            });
        }
        return ops;
    }

    // Both are strings -> use patch-text
    if (originType === 'string' && modifiedType === 'string') {
        ops.push({
            path: fieldPath.concat([field]),
            op: 'patch-text',
            patch: generateStringPatch(originValue, modifiedValue)
        });
        return ops;
    }

    // For all other primitive types (numbers, booleans, etc.) or when we
    // can't determine a better operation
    ops.push({
        path: fieldPath.concat([field]),
        op: 'replace',
        value: utils.clone(modifiedValue)
    });

    return ops;
}

/**
 * Applies a list of patch changes to an object.
 * Clones the origin before applying changes to avoid mutating the input.
 *
 * @param {Object} origin
 * @param {Array<PatchChange>} changes
 * @param {SchemaExplorer} explorer - schema explorer for the object
 * @returns {Object} modified object
 */
export function applyObjectPatch(origin, changes, explorer) {
    const clonedOrigin = utils.clone(origin);
    if (!changes || changes.length === 0) {
        return clonedOrigin;
    }
    const modifiedObject = utils.isPlainObject(clonedOrigin) ? clonedOrigin : {};
    forEach(changes, change => {
        applyChange(modifiedObject, change, explorer);
    });
    return modifiedObject;
}

/**
 * Applies a single patch change to an object (modified in place).
 *
 * @param {Object} obj - the object to modify
 * @param {PatchChange} change - the change to apply
 * @param {SchemaExplorer} explorer - schema explorer for the object
 */
export function applyChange(obj, change, explorer) {
    switch(change.op) {
        case 'delete':
            if (explorer.canDelete(change.path, obj)) {
                utils.deleteObjectProperty(obj, change.path, change.value);
            }
            break;
        case 'replace':
            if (explorer.canReplace(change.path, change.value, obj)) {
                utils.setObjectProperty(obj, change.path, utils.clone(change.value), true);
            }
            break;
        case 'patch-text': {
            const origin = utils.getObjectProperty(obj, change.path);
            utils.setObjectProperty(obj, change.path, applyStringPatch(origin, change.patch), true);
            break;
        }
        case 'patch-set': {
            const origin = utils.getObjectProperty(obj, change.path);
            const modified = applySetPatch(origin, change.changes);
            utils.setObjectProperty(obj, change.path, modified, true);
            break;
        }
        case 'patch-id-array': {
            const fieldExplorer = explorer.navigate(change.path, obj);
            applyIdArrayPatch(obj, change, fieldExplorer, applyChange);
            break;
        }
        case 'modify': {
            const targetObj = utils.getObjectProperty(obj, change.path);
            const target = utils.isPlainObject(targetObj) ? targetObj : {};
            const childExplorer = explorer.navigate(change.path, obj);
            const modifiedObj = applyObjectPatch(target, change.changes, childExplorer);
            utils.setObjectProperty(obj, change.path, modifiedObj, true);
            break;
        }
        case 'patch-map': {
            const originMap = utils.getObjectProperty(obj, change.path);
            const map = utils.isPlainObject(originMap) ? originMap : {};
            const mapExplorer = explorer.navigate(change.path, obj);
            const modifiedMap = applyMapPatch(map, change.changes, mapExplorer, applyObjectPatch);
            utils.setObjectProperty(obj, change.path, modifiedMap, true);
            break;
        }
        case 'patch-array': {
            if (change.patch) {
                const originArray = utils.getObjectProperty(obj, change.path);
                const array = Array.isArray(originArray) ? originArray : [];
                const modifiedArray = applyArrayPatch(array, change.patch);
                utils.setObjectProperty(obj, change.path, modifiedArray, true);
            }
            break;
        }
    }
}
