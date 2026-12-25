import { forEach } from "../../collections";

/**
 *
 * @param {Array} origin
 * @param {Array} modified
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