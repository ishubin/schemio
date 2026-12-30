import { forEach } from "../../collections";

/**
 * Generates add/delete operations to transform origin set into modified set.
 *
 * @param {Array} origin
 * @param {Array} modified
 * @returns {Array} array of {op: 'add'|'delete', value} operations
 */
export function generateSetPatch(origin, modified) {
    const ops = [];
    const originSet = new Set();
    const modSet = new Set();
    forEach(origin, value => originSet.add(value));
    forEach(modified, value => {
        if (!originSet.has(value)) {
            ops.push({
                op: 'add',
                value
            });
        }
        modSet.add(value);
    });

    forEach(origin, value => {
        if (!modSet.has(value)) {
            ops.push({
                op: 'delete',
                value
            });
        }
    })
    return ops;
}

/**
 * Applies set patch operations to an origin array.
 *
 * @param {Array} originArray
 * @param {Array} changes - array of {op: 'add'|'delete', value}
 * @returns {Array} modified array
 */
export function applySetPatch(originArray, changes) {
    const arr = Array.isArray(originArray) ? originArray : [];
    const set = new Set(arr);
    forEach(changes, change => {
        if (change.op === 'delete') {
            set.delete(change.value);
        } else if (change.op === 'add') {
            set.add(change.value);
        }
    });

    const modified = [];
    set.forEach(value => modified.push(value));
    return modified;
}