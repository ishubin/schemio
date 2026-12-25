import { SchemaExplorer } from "./SchemaExplorer";
import { ArrayIndex, traverseIdArrayLowestFirst } from "./ArrayIndex";

/*

This comment section explains how the algorithm detects the optimal set
of reorder operations to bring the origin list to the same order as modified list


CASE 1: Moving a small batch of items
    Old  New
    a1   b1
    a2   b2
    b1   b3
    b2   a1
    b3   a2
    c1   c1

    Reconstructing the sequence of changes based on the old positions:
        a1   b1    a1|        *
        a2   b2      | a2|    |   *
        b1   b3      |   |  b1|   |   *
        b2   a1      *   |      b2|   |
        b3   a2          *          b3|
        c1   c1                         c1

    Noting the changes:
        a1 3↓
        a2 3↓
        b1 2↑
        b2 2↑
        b3 2↑

    Sorting all the changes by number of moves. In this case the array stays the same

    The resulting patch should include:
        a1 3↓
        a2 3↓


CASE 2: Moving another batch of items
    Old  New
    a1   b1
    a2   b2
    a3   a1
    b1   a2
    b2   a3
    c1   c1

    Reconstructing the sequence of changes based on the old positions:
    0  a1   b1   a1|              *
    1  a2   b2     |  a2|         |    *
    2  a3   a1     *    |  a3|    |    |
    3  b1   a2          *    |  b1|    |
    4  b2   a3               *       b2|
    5  c1   c1                           c1

    Noting the changes
        a1 2↓ from 0 to 3
        a2 2↓ from 1 to 4
        a3 2↓ from 2 to 5
        b1 3↑ from 3 to 0
        b2 3↑ from 4 to 1

    Sorting changes first by distance, then by from position:
        b1 3↑ from 3 to 0
        b2 3↑ from 4 to 1
        a1 2↓ from 0 to 3
        a2 2↓ from 1 to 4
        a3 2↓ from 2 to 5

    Executing changes one at a time and checking whether next change is needed
        b1 3↑ from 3 to 0 - valid change
               old curr dst
            0  a1  b1  b1
            1  a2  a1  b2
            2  a3  a2  a1
            3  b1  a3  a2
            4  b2  b2  a3
            5  c1  c1  c1

        b2 3↑ from 4 to 1 - valid change
               old curr dst
            0  a1  b1  b1
            1  a2  b2  b2
            2  a3  a1  a1
            3  b1  a2  a2
            4  b2  a3  a3
            5  c1  c1  c1

        a1 2↓ from 0 to 3 - discarded as the element is in the right place already
        a2 2↓ from 1 to 4 - dscarded
        a3 2↓ from 2 to 5 - discarded

CASE 3: Overlapping reorder
    Old New
    0  a  b
    1  b  g
    2  c  c
    3  d  d
    4  e  e
    5  f  a
    6  g  f
    7  h  h

    Reconstructing the sequence of changes based on the old positions:
        0   a  b     a|   *
        1   b  g      |  b|               *
        2   c  c      |     c             |
        3   d  d      |        d          |
        4   e  e      |           e       |
        5   f  a      *              f|   |
        6   g  f                      *  g|
        7   h  h                            h

    Noting the changes
        a 5↓ from 0 to 5
        b 1↑ from 1 to 0
        f 1↓ from 5 to 6
        g 5↑ from 6 to 1

    sorting the changes first by distance then by from position
        a 5↓ from 0 to 5
        g 5↑ from 6 to 1
        b 1↑ from 1 to 0
        f 1↓ from 5 to 6

    executing every change from top to bottom and checking which changes are not needed anymore and which need to be adjusted
        a 5↓ from 0 to 5
               old  curr dst
            0  a    b    b
            1  b    c    g
            2  c    d    c
            3  d    e    d
            4  e    f    e
            5  f    a    a
            6  g    g    f
            7  h    h    h

        g 5↑ from 6 to 1 - g in the same position as in old so distance stays the same and the change is valid:
               old  curr  dst
            0  a    b    b
            1  b    g    h
            2  c    c    c
            3  d    d    d
            4  e    e    e
            5  f    f    a
            6  g    a    f
            7  h    h    h

        b 1↑ from 1 to 0 - change is discarded as b is already in the right due to previous changes


        f 1↓ from 5 to 6 - change is valid. f is at pos 5 and by moving it by 1 pos we arrange all the symbols as it is supposed to be
               old  curr  dst
            0  a    b    b
            1  b    g    h
            2  c    c    c
            3  d    d    d
            4  e    e    e
            5  f    a    a
            6  g    f    f
            7  h    h    h



CASE 4: Deletion and reorder

       old  new (deleted d, and moved g in front of b)
    0  a    a
    1  b    g
    2  c    b
    3  d    c
    4  e    e
    5  f    f
    6  g

    first we align the list by removing the d element
           old  dst
        0  a    a
        1  b    g
        2  c    b
        3  e    c
        4  f    e
        5  g    f


    Reconstructing the sequence of changes based on the old positions:
           old  dst
        0  a    a    a
        1  b    g      b|               *
        2  c    b       *  c|           |
        3  e    c           *  e|       |
        4  f    e               *  f|   |
        5  g    f                   *  g|

    Noting the changes
        b 1↓ from 1 to 2
        c 1↓ from 2 to 3
        e 1↓ from 3 to 4
        f 1↓ from 4 to 5
        g 4↑ from 5 to 1

    Sorting by distance
        g 4↑ from 5 to 1    <- this is the only valid change,
        b 1↓ from 1 to 2       once it is done the other changes can be discarded
        c 1↓ from 2 to 3       as all elements will be in the right positions
        e 1↓ from 3 to 4
        f 1↓ from 4 to 5


CASE 5: complete shuffle, e.g. reverse
       old new
    0  a   e
    1  b   d
    2  c   c
    3  d   b
    4  e   a

    Reconstructing the sequence of changes based on the old positions:
           old dst
        0  a   e     a|               *
        1  b   d      |   b|      *   |
        2  c   c      |    |  c   |   |
        3  d   b      |    *     d|   |
        4  e   a      *              e|

    Noting the changes
        a 4↓ from 0 to 4
        b 2↓ from 1 to 3
        d 2↑ from 3 to 1
        e 4↑ from 4 to 0

    Sort by distance
        a 4↓ from 0 to 4
        e 4↑ from 4 to 0
        b 2↓ from 1 to 3
        d 2↑ from 3 to 1

    Iterating through every change and testing it on old array
        a 4↓ from 0 to 4
               old cur dst
            0  a   b   e
            1  b   c   d
            2  c   d   c
            3  d   e   b
            4  e   a   a

        e 4↑ from 4 to 0 - almost valid, but it needs to go to by 1 jump less (3↑ from 3 to 0)
               old cur dst
            0  a   e   e
            1  b   b   d
            2  c   c   c
            3  d   d   b
            4  e   a   a

        b 2↓ from 1 to 3 - change is valid
               old cur dst
            0  a   e   e
            1  b   c   d
            2  c   d   c
            3  d   b   b
            4  e   a   a

        d 2↑ from 3 to 1 - change is almost valid, but its jump is reduced by 1 (1↑ from 2 to 1)
               old cur dst
            0  a   e   e
            1  b   d   d
            2  c   c   c
            3  d   b   b
            4  e   a   a
*/


/**
 * Generates patch operations for an array of objects with unique ids.
 * Supports nested items via a children field, remounting items between
 * parents, and reordering within each parent array.
 *
 * Operations are emitted in application order:
 *   1. deletes (lowest items in the tree first)
 *   2. adds and mounts (in modified tree order)
 *   3. modifies and reorders (scanning the origin tree)
 *
 * @param {Array} origin
 * @param {Array} modified
 * @param {SchemaExplorer} schemaExplorer
 * @param {function} objectPatchGenerator - (origin, modified, explorer) => Array<PatchChange>
 * @returns {Array}
 */
export function generateIdArrayPatch(origin, modified, schemaExplorer, objectPatchGenerator) {
    if (!Array.isArray(origin)) {
        origin = [];
    }
    if (!Array.isArray(modified)) {
        modified = [];
    }

    const schema = schemaExplorer.schema;
    const childrenField = schema.childrenField || null;

    const originIndex = new ArrayIndex(origin, childrenField);
    const modifiedIndex = new ArrayIndex(modified, childrenField);

    const ops = [];
    const deletedItemIds = new Set();

    // 1. Deletes - lowest items first so children are removed before parents
    traverseIdArrayLowestFirst(origin, childrenField, null, (item) => {
        if (!item || !item.id) {
            return;
        }
        if (!modifiedIndex.has(item.id)) {
            ops.push({
                id: item.id,
                op: 'delete'
            });
            deletedItemIds.add(item.id);
        }
    });

    // 2. Adds and mounts - sortOrder is relative to the modified arrays
    modifiedIndex.walk((itemEntry) => {
        const originEntry = originIndex.get(itemEntry.id);
        if (!originEntry) {
            ops.push({
                id: itemEntry.id,
                op: 'add',
                value: cloneWithoutChildrenAndIgnoredFields(itemEntry.item, schema),
                parentId: itemEntry.parentId,
                sortOrder: itemEntry.sortOrder,
            });
        } else if (originEntry.parentId !== itemEntry.parentId) {
            ops.push({
                id: itemEntry.id,
                op: 'mount',
                parentId: itemEntry.parentId,
                sortOrder: itemEntry.sortOrder,
            });
        }
    });

    // 3. Modifies and reorders - scan the origin tree level by level
    scanItemsByLevel(origin, childrenField, (items, parentId) => {
        // 3a. Field modifications for items that were not deleted
        items.forEach(item => {
            if (!item || !item.id || deletedItemIds.has(item.id)) {
                return;
            }
            const modEntry = modifiedIndex.get(item.id);
            if (!modEntry) {
                return;
            }
            const itemSchema = {
                type: 'object',
                patching: ['modify'],
                fields: schema.fields,
                childrenField: schema.childrenField
            };
            const itemExplorer = new SchemaExplorer(itemSchema, []);
            const fieldChanges = objectPatchGenerator(item, modEntry.item, itemExplorer);
            if (fieldChanges.length > 0) {
                ops.push({
                    id: item.id,
                    op: 'modify',
                    changes: fieldChanges
                });
            }
        });

        // 3b. Reorder operations within this parent array
        let modItems = null;
        if (parentId) {
            const modParentEntry = modifiedIndex.get(parentId);
            if (modParentEntry && childrenField) {
                modItems = modParentEntry.item[childrenField];
            }
        } else {
            modItems = modified;
        }

        if (modItems) {
            const reorderOps = generateIdArrayReorderOperations(items, modItems).map(op => {
                return {
                    ...op,
                    parentId: parentId || null
                };
            });
            ops.push(...reorderOps);
        }
    });

    return ops;
}

/**
 * Creates a copy of an item without the children field and without fields
 * marked as 'ignored' in the schema. Used for 'add' operation values.
 *
 * @param {Object} item
 * @param {PatchSchema} schema
 * @returns {Object}
 */
function cloneWithoutChildrenAndIgnoredFields(item, schema) {
    const newItem = {};
    for (let key in item) {
        if (item.hasOwnProperty(key)) {
            let allowedField = false;
            if (key === schema.childrenField) {
                allowedField = false;
            } else if (schema.fields && schema.fields.hasOwnProperty(key)) {
                allowedField = schema.fields[key].type !== 'ignored';
            } else {
                allowedField = true;
            }
            if (allowedField) {
                newItem[key] = item[key];
            }
        }
    }
    return newItem;
}

/**
 * Scans a tree of items level by level (each array of siblings at a time).
 * The callback receives (items, parentId) for each level.
 *
 * @param {Array} items
 * @param {string|null} childrenField
 * @param {function} callback - receives (items, parentId)
 * @param {string|null} parentId
 */
function scanItemsByLevel(items, childrenField, callback, parentId) {
    callback(items, parentId || null);
    for (let i = 0; i < items.length; i++) {
        if (childrenField && items[i] && items[i][childrenField]) {
            scanItemsByLevel(items[i][childrenField], childrenField, callback, items[i].id);
        }
    }
}

/**
 * Generates reorder operations to transform oldItems order into modItems order.
 * Uses a greedy pass (largest displacement first) followed by a repair pass
 * (move leftmost misplaced item into its final position).
 *
 * @param {Array} oldItems
 * @param {Array} modItems
 * @returns {Array} array of {id, op: 'reorder', sortOrder} operations
 */
export function generateIdArrayReorderOperations(oldItems, modItems) {
    const createIndex = (items) => {
        const index = new Map();
        items.forEach((item, sortOrder) => {
            index.set(item.id, {item, sortOrder});
        });
        return index;
    };
    const oldIndex = createIndex(oldItems);
    const modIndex = createIndex(modItems);

    // Build srcItemIds aligned with modItems: deleted items removed,
    // added items inserted at their target positions
    const srcItemIds = [];
    oldItems.forEach(item => {
        if (modIndex.has(item.id)) {
            srcItemIds.push(item.id);
        }
    });

    modItems.forEach((item, idx) => {
        if (!oldIndex.has(item.id)) {
            srcItemIds.splice(idx, 0, item.id);
        }
    });

    // Collect all items that are out of place
    const changes = [];
    srcItemIds.forEach((itemId, idx) => {
        if (!modIndex.has(itemId) || !oldIndex.has(itemId)) {
            return;
        }
        const dstIdx = modIndex.get(itemId).sortOrder;
        if (idx !== dstIdx) {
            changes.push({
                id: itemId,
                steps: dstIdx - idx,
                absSteps: Math.abs(dstIdx - idx),
                from: idx,
                to: dstIdx,
            });
        }
    });

    // Sort by distance (largest first), then by origin position
    changes.sort((a, b) => {
        if (a.absSteps === b.absSteps) {
            return a.from - b.from;
        }
        return b.absSteps - a.absSteps;
    });

    const operations = [];

    // Greedy pass: largest displacement first keeps the patch small
    changes.forEach(change => {
        const idx = srcItemIds.indexOf(change.id);
        if (idx < 0) {
            return;
        }

        const modEntry = modIndex.get(change.id);
        if (!modEntry || modEntry.sortOrder === idx) {
            return;
        }

        srcItemIds.splice(idx, 1);
        srcItemIds.splice(modEntry.sortOrder, 0, change.id);

        operations.push({
            id: change.id,
            op: 'reorder',
            sortOrder: modEntry.sortOrder
        });
    });

    // Repair pass: the greedy pass moves each item at most once, so it can
    // leave items misplaced. Repeatedly move the leftmost misplaced item into
    // its final position until the order matches the target.
    const targetIds = modItems.map(item => item.id);
    for (let guard = 0; guard < srcItemIds.length; guard++) {
        let mismatchIdx = -1;
        for (let i = 0; i < srcItemIds.length; i++) {
            if (srcItemIds[i] !== targetIds[i]) {
                mismatchIdx = i;
                break;
            }
        }
        if (mismatchIdx < 0) {
            break;
        }
        const wantedId = targetIds[mismatchIdx];
        const fromIdx = srcItemIds.indexOf(wantedId);
        if (fromIdx < 0) {
            break; // id sets differ (invalid input) - bail out instead of looping
        }
        srcItemIds.splice(fromIdx, 1);
        srcItemIds.splice(mismatchIdx, 0, wantedId);
        operations.push({
            id: wantedId,
            op: 'reorder',
            sortOrder: mismatchIdx
        });
    }

    return operations;
}
