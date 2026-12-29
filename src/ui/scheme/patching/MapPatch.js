import utils from "../../utils";
import { SchemaExplorer, fieldTypeMatchesSchema } from "./SchemaExplorer";
import { objectEqualityOperator } from "./LCSPatch";

/**
 * Generates patch operations for a map object (a plain object used as a
 * key-value store where keys are dynamic).
 *
 * For each key:
 *   - key only in origin      -> delete
 *   - key only in modified    -> add
 *   - key in both, field schema uses 'replace' -> replace if values differ
 *   - key in both, both values are plain objects -> modify with recursive patch
 *   - key in both, otherwise  -> replace if values differ
 *
 * @param {Object} origin
 * @param {Object} modified
 * @param {SchemaExplorer} schemaExplorer
 * @param {function} objectPatchGenerator - (origin, modified, explorer) => Array<PatchChange>
 * @returns {Array}
 */
export function generateMapPatch(origin, modified, schemaExplorer, objectPatchGenerator) {
    if (!origin || !modified) {
        return [];
    }

    const schema = schemaExplorer.schema;

    // Schema for patching individual map values: same fields as the map
    // schema but treated as a plain object with modify patching.
    const valueSchema = Object.assign({}, schema, {
        type: 'object',
        patching: ['modify']
    });

    const changes = [];

    for (let key in origin) {
        if (!origin.hasOwnProperty(key)) {
            continue;
        }
        const mHas = modified.hasOwnProperty(key);

        if (!mHas) {
            changes.push({
                id: key,
                op: 'delete'
            });
            continue;
        }

        const oVal = origin[key];
        const mVal = modified[key];
        const fieldSchema = schemaExplorer.getFieldSchema(key);

        if (fieldSchema && Array.isArray(fieldSchema.patching) && fieldSchema.patching[0] === 'replace') {
            if (!objectEqualityOperator(oVal, mVal) && fieldTypeMatchesSchema(mVal, fieldSchema)) {
                changes.push({
                    id: key,
                    op: 'replace',
                    value: utils.clone(mVal)
                });
            }
        } else if (utils.isPlainObject(oVal) && utils.isPlainObject(mVal)) {
            const valueExplorer = new SchemaExplorer(valueSchema, []);
            const subChanges = objectPatchGenerator(oVal, mVal, valueExplorer);
            if (subChanges.length > 0) {
                changes.push({
                    id: key,
                    op: 'modify',
                    changes: subChanges
                });
            }
        } else if (!objectEqualityOperator(oVal, mVal)) {
            // Values that cannot be diffed field-by-field need whole-value replacement.
            // Validate against the entry schema when one exists.
            if (!fieldSchema || fieldTypeMatchesSchema(mVal, fieldSchema)) {
                changes.push({
                    id: key,
                    op: 'replace',
                    value: utils.clone(mVal)
                });
            }
        }
    }

    for (let key in modified) {
        if (modified.hasOwnProperty(key) && !origin.hasOwnProperty(key)) {
            changes.push({
                id: key,
                op: 'add',
                value: utils.clone(modified[key])
            });
        }
    }

    return changes;
}

/**
 * Applies map patch operations to an origin map object.
 *
 * @param {Object} origin
 * @param {Array} changes - array of {id, op: 'delete'|'modify'|'replace'|'add', ...}
 * @param {SchemaExplorer} explorer - schema explorer for the map field
 * @param {function} applyObjectPatchFn - (origin, changes, explorer) => modifiedObject
 * @returns {Object|null} modified map
 */
export function applyMapPatch(origin, changes, explorer, applyObjectPatchFn) {
    if (origin === null || origin === undefined) {
        return null;
    }

    if (!Array.isArray(changes)) {
        return origin;
    }

    const modified = utils.clone(origin);

    // Schema for patching individual map values: same fields as the map
    // schema but treated as a plain object with modify patching.
    const valueSchema = Object.assign({}, explorer.schema, {
        type: 'object',
        patching: ['modify']
    });

    changes.forEach(change => {
        if (change.op === 'delete' && modified.hasOwnProperty(change.id)) {
            delete modified[change.id];
        } else if (change.op === 'modify' && modified.hasOwnProperty(change.id)) {
            const target = utils.isPlainObject(modified[change.id]) ? modified[change.id] : {};
            const valueExplorer = new SchemaExplorer(valueSchema, []);
            modified[change.id] = applyObjectPatchFn(target, change.changes, valueExplorer);
        } else if (change.op === 'replace' && modified.hasOwnProperty(change.id)) {
            modified[change.id] = utils.clone(change.value);
        } else if (change.op === 'add' && !modified.hasOwnProperty(change.id)) {
            modified[change.id] = utils.clone(change.value);
        }
    });

    return modified;
}
