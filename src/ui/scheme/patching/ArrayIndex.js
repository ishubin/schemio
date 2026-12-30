
/**
 * Indexes a tree of items with ids (connected via a children field) for fast
 * lookup by id. Each entry records the item, its parent id and its sort order
 * within its parent array.
 */
export class ArrayIndex {
    /**
     * @param {Array} arr
     * @param {string|null} childrenField
     */
    constructor(arr, childrenField) {
        /** @type {Array<{id: string, item: Object, parentId: string|null, sortOrder: number}>} */
        this.items = [];

        /** @type {Map<string, {id: string, item: Object, parentId: string|null, sortOrder: number}>} */
        this.itemTable = new Map();

        if (!Array.isArray(arr)) {
            return;
        }

        traverseIdArray(arr, childrenField, null, (item, parentId, sortOrder) => {
            if (!item || !item.id) {
                // ignoring invalid items
                return;
            }

            if (this.itemTable.has(item.id)) {
                // ignoring duplicated ids
                return;
            }

            const itemInfo = {id: item.id, item, parentId, sortOrder};
            this.items.push(itemInfo);
            this.itemTable.set(item.id, itemInfo);
        });
    }

    /**
     * @param {string} id
     * @returns {{id: string, item: Object, parentId: string|null, sortOrder: number}|undefined}
     */
    get(id) {
        return this.itemTable.get(id);
    }

    /**
     * @param {string} id
     * @returns {boolean}
     */
    has(id) {
        return this.itemTable.has(id);
    }

    /**
     * Iterates over all indexed items in tree order (parents before children).
     *
     * @param {function} callback
     */
    walk(callback) {
        this.items.forEach(callback);
    }

    /**
     * Iterates over all indexed items in reverse tree order (children before parents).
     *
     * @param {function} callback
     */
    walkLowestFirst(callback) {
        for (let i = this.items.length - 1; i >= 0; i--) {
            callback(this.items[i]);
        }
    }
}


/**
 * Traverses a tree of items connected via a children field.
 * The callback receives (item, parentId, sortOrder) for each item.
 *
 * @param {Array} arr
 * @param {string|null} childrenField
 * @param {string|null} parentId
 * @param {function} callback
 */
export function traverseIdArray(arr, childrenField, parentId, callback) {
    for (let i = 0; i < arr.length; i++) {
        const item = arr[i];
        callback(item, parentId, i);

        if (childrenField && item && item.hasOwnProperty(childrenField) && Array.isArray(item[childrenField])) {
            traverseIdArray(item[childrenField], childrenField, item.id, callback);
        }
    }
}

/**
 * Traverses a tree of items so that each item is visited after its entire
 * subtree. Children within each subtree are visited in top-down order
 * (matching the legacy traverseItemsLowestFirst behavior used for delete
 * operation ordering).
 *
 * @param {Array} arr
 * @param {string|null} childrenField
 * @param {string|null} parentId
 * @param {function} callback
 */
export function traverseIdArrayLowestFirst(arr, childrenField, parentId, callback) {
    for (let i = 0; i < arr.length; i++) {
        const item = arr[i];
        if (childrenField && item && item.hasOwnProperty(childrenField) && Array.isArray(item[childrenField])) {
            traverseIdArray(item[childrenField], childrenField, item.id, callback);
        }
        callback(item, parentId, i);
    }
}
