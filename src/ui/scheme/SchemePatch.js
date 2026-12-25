import { forEach} from "../collections";
import utils from "../utils";
import { getSchemioDocSchema } from "./SchemioDocSchema";



class SchemaIndexNode {
    constructor(name, fieldSchema) {
        this.name = name;
        this.fieldSchema = fieldSchema;
        this.fields = new Map();
        this.defaultField = null;
    }

    indexFieldEntry(name, fieldSchema) {
        const childField = new SchemaIndexNode(name, fieldSchema);
        if (name === '*') {
            this.defaultField = childField;
        } else {
            this.fields.set(name, childField);
        }

        if (fieldSchema.fields) {
            childField.indexFieldEntries(fieldSchema.fields);
        }
    }

    indexFieldEntries(fieldSchemas) {
        forEach(fieldSchemas, (fieldSchema, name) => {
            this.indexFieldEntry(name, fieldSchema);
        });
    }

    findRelevantFieldEntry(path) {
        if (path.length === 0) {
            return this.fieldSchema;
        }
        if (path.length === 1 && this.name === path[0]) {
            return this.fieldSchema;
        }
        if (this.fields.has(path[0])) {
            return this.fields.get(path[0]).findRelevantFieldEntry(path.slice(1));
        }
        if (this.defaultField) {
            return this.defaultField.findRelevantFieldEntry(path.slice(1));
        }
        return null;
    }
}

function createSchemaIndex(schema) {
    const rootNode = new SchemaIndexNode();
    rootNode.indexFieldEntries(schema.fields);
    return rootNode;
}


function traverseItems(items, childrenField, callback) {
    _traverseItems(items, childrenField, null, callback);
}
function _traverseItems(items, childrenField, parentItem, callback) {
    forEach(items, (item, i) => {
        callback(item, parentItem, i);
        if (childrenField && item[childrenField]) {
            _traverseItems(item[childrenField], childrenField, item, callback);
        }
    });
}


function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}



/**
 * @typedef {Object} FieldSchema
 * @property {String} type
 * @property {String} of
 * @property {String} on
 * @property {String} childrenField
 * @property {Array<String>} patching
 * @property {String} contidionalParentField
 * @property {Array<FieldSchema>} conditions
 * @property {Object} fields
 */



export function applySchemePatch(origin, patch) {
    return applyPatch(origin, patch, [], createSchemaIndex(getSchemioDocSchema()));
}

export function applySchemePatchWithSchema(origin, patch, schema) {
    return applyPatch(origin, patch, [], createSchemaIndex(schema));
}

/**
 * Applies a patch to an object
 * @param {Object} origin
 * @param {Patch} patch
 * @param {SchemaIndex} schemaIndex
 */
function applyPatch(origin, patch, fieldPath, schemaIndex) {
    const clonedOrigin = utils.clone(origin);
    if (!patch.changes || patch.changes.length === 0) {
        return clonedOrigin;
    }
    const modifiedObject = isPlainObject(clonedOrigin) ? clonedOrigin : {};
    forEach(patch.changes, change => {
        applyChange(modifiedObject, change, fieldPath, schemaIndex);
    });
    return modifiedObject;
}


function applyChange(obj, change, rootPath, schemaIndex) {
    switch(change.op) {
        case 'delete':
            utils.deleteObjectProperty(obj, change.path, change.value);
            break;
        case 'replace':
            utils.setObjectProperty(obj, change.path, utils.clone(change.value), true);
            break;
        case 'patch-text':
            const origin = utils.getObjectProperty(obj, change.path);
            utils.setObjectProperty(obj, change.path, applyStringPatch(origin, change.patch), true);
            break;
        case 'patch-set':
            applySetPatch(obj, change);
            break;
        case 'patch-id-array':
            applyIdArrayPatch(obj, change, rootPath.concat(change.path), schemaIndex);
            break;
        case 'modify':
            const targetObj = utils.getObjectProperty(obj, change.path);
            const target = isPlainObject(targetObj) ? targetObj : {};
            const modifiedObj = applyPatch(target, {changes: change.changes}, rootPath.concat(change.path), schemaIndex);
            utils.setObjectProperty(obj, change.path, modifiedObj, true);
            break;
        case 'patch-map':
            const originMap = utils.getObjectProperty(obj, change.path);
            const map = isPlainObject(originMap) ? originMap : {};
            const modifiedMap = applyMapPatch(map, change.changes, rootPath.concat(change.path), schemaIndex);
            utils.setObjectProperty(obj, change.path, modifiedMap, true);
            break;
        case 'patch-array':
            if (change.patch) {
                const originArray = utils.getObjectProperty(obj, change.path);
                const array = Array.isArray(originArray) ? originArray : [];
                const modifiedArray = applyArrayPatch(array, change.patch);
                utils.setObjectProperty(obj, change.path, modifiedArray, true);
            }
            break;
    }
}

function applySetPatch(obj, setPatchChange) {
    const origin = utils.getObjectProperty(obj, setPatchChange.path);
    const arr = Array.isArray(origin) ? origin : [];
    const set = new Set(arr);
    forEach(setPatchChange.changes, change => {
        if (change.op === 'delete') {
            set.delete(change.value);
        } else if (change.op === 'add') {
            set.add(change.value);
        }
    });

    const modified = [];
    set.forEach(value => modified.push(value));
    utils.setObjectProperty(obj, setPatchChange.path, modified, true);
}

export function applyMapPatch(origin, changes, fieldPath, schemaIndex) {
    if (origin === null || origin === undefined) {
        return null;
    }

    if (!Array.isArray(changes)) {
        return origin;
    }

    const modified = utils.clone(origin);

    changes.forEach(change => {
        if (change.op === 'delete' && modified.hasOwnProperty(change.id)) {
            delete modified[change.id];
        } else if (change.op === 'modify' && modified.hasOwnProperty(change.id)) {
            const target = isPlainObject(modified[change.id]) ? modified[change.id] : {};
            modified[change.id] = applyPatch(target, change, fieldPath, schemaIndex);
        } else if (change.op === 'replace' && modified.hasOwnProperty(change.id)) {
            modified[change.id] = utils.clone(change.value);
        } else if (change.op === 'add' && !modified.hasOwnProperty(change.id)) {
            modified[change.id] = utils.clone(change.value);
        }
    });

    return modified;
}

/**
 *
 * @param {*} obj
 * @param {*} arrChange
 * @param {*} rootPath
 * @param {SchemaIndexNode} schemaIndex
 */
function applyIdArrayPatch(obj, arrChange, rootPath, schemaIndex) {
    let arr = utils.getObjectProperty(obj, arrChange.path);

    if (!Array.isArray(arr)) {
        arr = [];
        utils.setObjectProperty(obj, arrChange.path, arr, true);
    }

    const fieldSchema = schemaIndex.findRelevantFieldEntry(rootPath);

    let childrenField = null;
    if (fieldSchema && fieldSchema.childrenField) {
        childrenField = fieldSchema.childrenField;
    }

    const itemMap = new Map();
    const parentMap = new Map();
    traverseItems(arr, childrenField, (item, parentItem) => {
        itemMap.set(item.id, item);
        parentMap.set(item.id, parentItem);
    });

    // Ops are applied in phases because add/mount sortOrder values are relative to
    // the FINAL modified arrays, while the arrays mutate as ops are applied:
    //   1. deletes and mount-demounts - all removals, against the original tree
    //      (parentMap still describes the original parents at this point)
    //   2. adds and mount-inserts - all insertions, in their original relative order;
    //      generation emits siblings in array order and parents before children, so
    //      per-parent insertions arrive in increasing sortOrder and land exactly
    //   3. modifies and reorders - generated against the post-insertion state
    const removals = [];
    const insertions = [];
    const rest = [];
    forEach(arrChange.changes, change => {
        if (change.op === 'delete') {
            removals.push(change);
        } else if (change.op === 'mount') {
            removals.push(change);
            insertions.push(change);
        } else if (change.op === 'add') {
            insertions.push(change);
        } else {
            rest.push(change);
        }
    });

    forEach(removals, change => {
        if (change.op === 'delete') {
            idArrayPatch.delete(itemMap, arr, change, rootPath, schemaIndex, fieldSchema, parentMap);
        } else if (itemMap.has(change.id)) {
            idArrayPatch.demount(arr, change.id, parentMap);
        }
    });

    forEach(insertions, change => {
        if (change.op === 'add') {
            idArrayPatch.add(itemMap, arr, change, rootPath, schemaIndex, fieldSchema);
        } else {
            idArrayPatch.insertMounted(itemMap, arr, change, fieldSchema);
        }
    });

    forEach(rest, change => {
        if (change.op === 'modify') {
            idArrayPatch.modify(itemMap, arr, change, rootPath, schemaIndex, fieldSchema);
        } else if (change.op === 'reorder') {
            idArrayPatch.reorder(itemMap, arr, change, rootPath, schemaIndex, fieldSchema);
        }
    });
}
const idArrayPatch = {
    modify(itemMap, array, change, rootPath, schemaIndex, fieldSchema) {
        const item = itemMap.get(change.id);
        if (item) {
            forEach(change.changes, modChange => {
                applyChange(item, modChange, rootPath, schemaIndex);
            });
        }
    },

    reorder(itemMap, array, change, rootPath, schemaIndex, fieldSchema) {
        const parrentArray = idArrayPatch.findParentItem(itemMap, array, change.parentId, fieldSchema);
        if (!Array.isArray(parrentArray)) {
            return;
        }

        const foundIdx = idArrayPatch.findItemIndexInParrent(parrentArray, change.id);
        if (foundIdx >= 0) {
            const item = parrentArray[foundIdx];
            parrentArray.splice(foundIdx, 1);

            parrentArray.splice(Math.min(change.sortOrder, parrentArray.length), 0, item);
        }
    },

    delete(itemMap, array, change, rootPath, schemaIndex, fieldSchema, parentMap) {
        idArrayPatch.demount(array, change.id, parentMap);
        itemMap.delete(change.id);
    },

    demount(array, itemId, parentMap) {
        const parentItem = parentMap.get(itemId);
        if (parentItem) {
            array = parentItem.childItems;
        }

        for (let i = 0; i < array.length; i++) {
            if (array[i].id === itemId) {
                array.splice(i, 1);
                return;
            }
        }
    },

    insertMounted(itemMap, array, change, fieldSchema) {
        // The removal half of a mount runs in the removals phase (demount), so by
        // now the item is detached and only needs to be inserted at its target position.
        const item = itemMap.get(change.id);
        if (!item) {
            return;
        }

        const parrentArray = idArrayPatch.findParentItem(itemMap, array, change.parentId, fieldSchema);
        if (!Array.isArray(parrentArray)) {
            return;
        }
        parrentArray.splice(Math.min(change.sortOrder, parrentArray.length), 0, item);
    },

    add(itemMap, array, change, rootPath, schemaIndex, fieldSchema) {
         // Prevent adding items with duplicate IDs
        if (itemMap.has(change.id)) {
            return;
        }

        let parrentArray = array;

        if (change.parentId) {
            parrentArray = idArrayPatch.findParentItem(itemMap, array, change.parentId, fieldSchema);
        }
        if (!Array.isArray(parrentArray)) {
            return;
        }
        const item = utils.clone(change.value);
        if (fieldSchema && fieldSchema.childrenField && item.hasOwnProperty(fieldSchema.childrenField)) {
            item[fieldSchema.childrenField] = [];
        }
        itemMap.set(change.id, item);
        parrentArray.splice(Math.min(change.sortOrder, parrentArray.length), 0, item);
    },

    findParentItem(itemMap, array, parentId, fieldSchema) {
        if (parentId) {
            if (fieldSchema && fieldSchema.childrenField && itemMap.has(parentId)) {
                const parent = itemMap.get(parentId);
                if (!parent[fieldSchema.childrenField]) {
                    parent[fieldSchema.childrenField] = [];
                }
                return parent[fieldSchema.childrenField];
            }
            return null;
        }
        return array;
    },

    findItemIndexInParrent(parrentArray, id) {
        let foundIdx = -1;
        for (let i = 0; i < parrentArray.length && foundIdx < 0; i++) {
            if (parrentArray[i].id === id) {
                foundIdx = i;
            }
        }
        return foundIdx;
    }
}

export function generatePatchStatistic(patch) {
    const stats = {
        document: {
            fieldChanges: 0,
            fields: []
        },
        items: {
            added: {
                count: 0,
                items: [],
            },
            deleted: {
                count: 0,
                items: [],
            },
            modified: {
                count: 0,
                items: []
            }
        }
    };

    const modifiedItems = new Map();

    const registeredItemFields = new Set();

    const registerItemChange = (id, op, change, rootPath) => {
        if (!rootPath) {
            rootPath = [];
        }

        if (op === 'modified') {
            if (change.changes && change.changes.length > 0) {
                forEach(change.changes, subChange => {
                    let path = rootPath;
                    if (subChange.path) {
                        path = path.concat(subChange.path);
                    } else if (subChange.id) {
                        path = path.concat(subChange.id);
                    }
                    registerItemChange(id, op, subChange, path);
                })
            } else {
                const fieldPath = rootPath.join('.');
                const fieldLookupKey = `${id}.${fieldPath}`;
                if (!registeredItemFields.has(fieldLookupKey)) {
                    registeredItemFields.add(fieldLookupKey);
                    if (!modifiedItems.has(id)) {
                        const itemEntry = {
                            id,
                            fields: []
                        };
                        modifiedItems.set(id, itemEntry);
                        stats.items.modified.items.push(itemEntry);
                    }
                    if (fieldPath) {
                        // in case it is a sort order change - it does not make sense to register it as a field
                        modifiedItems.get(id).fields.push(fieldPath);
                    }
                    stats.items[op].count += 1;
                }
            }

            modifiedItems.get(id);
        } else {
            stats.items[op].count += 1;
            stats.items[op].items.push(id);
        }
    };

    forEach(patch.changes, change => {
        if (change.path[0] === 'items') {
            forEach(change.changes, itemChange => {
                switch (itemChange.op) {
                    case 'add':
                        registerItemChange(itemChange.id, 'added');
                        break;
                    case 'delete':
                        registerItemChange(itemChange.id, 'deleted');
                        break;
                    default:
                        registerItemChange(itemChange.id, 'modified', itemChange)
                        break;
                }
            });
        } else {
            stats.document.fieldChanges += 1;
            stats.document.fields.push(change.path.join('.'));
        }
    });

    return stats;
}


export function generatePatchIndex(patchStats) {
    const index = {
        addedItems: new Set(),
        deletedItems: new Set(),
        modifiedItems: new Set(),
        modifiedFields: new Set()
    };

    forEach(patchStats.items.added.items, itemId => index.addedItems.add(itemId));
    forEach(patchStats.items.deleted.items, itemId => index.deletedItems.add(itemId));
    forEach(patchStats.document.fields, field => index.modifiedFields.add(field));
    forEach(patchStats.items.modified.items, itemEntry => {
        index.modifiedItems.add(itemEntry.id);
        forEach(itemEntry.fields, field => {
            index.modifiedFields.add(`items.${itemEntry.id}.${field}`);
        });
    });

    return index;
}


/**
 *
 * @param {String} origin
 * @param {StringPatch} patch
 * @returns {String} modified string that is a result of applying specified string patch to the origin string
 */
export function applyStringPatch(origin, patch) {
    if (origin === null || typeof origin === 'undefined') {
        origin = '';
    } else if (typeof origin !== 'string') {
        origin = String(origin);
    }
    if (Array.isArray(patch.replace) && patch.replace.length > 0) {
        const intermediate = applyStringReplacementsAndDeletions(origin, patch);
        return applySequencePatch(intermediate, {add: patch.add}, false);
    }
    return applySequencePatch(origin, patch, false);
}

function applyStringReplacementsAndDeletions(origin, patch) {
    // Original-indexed replacements and deletions are applied in one pass to avoid index drift.
    const replacements = new Map();
    patch.replace.forEach(([idx, value]) => {
        if (idx >= 0 && idx < origin.length) {
            replacements.set(idx, value);
        }
    });
    const deletions = Array.isArray(patch.delete) ? patch.delete : [];
    let result = '';
    let i = 0;
    let j = 0;
    while (i < origin.length) {
        if (j < deletions.length && deletions[j][0] === i) {
            i += deletions[j][1];
            j++;
            continue;
        }
        result += replacements.has(i) ? replacements.get(i) : origin[i];
        i++;
    }
    return result;
}

function applySequencePatch(origin, patch, isArray) {
    let originClone = origin;
    let result = origin;
    if (isArray) {
        originClone = utils.clone(origin);
        result = originClone;
    }

    if (patch.replace && Array.isArray(patch.replace)) {
        patch.replace.forEach(([idx, value]) => {
            if (idx >= 0 && idx < result.length) {
                if (isArray) {
                    originClone[idx] = utils.clone(value);
                } else {
                    originClone = originClone.substring(0, idx) + value + originClone.substring(idx+1);
                }
            }
        });
    }

    if (patch.delete && patch.delete.length > 0) {
        const buffer = [];
        let i = 0;
        let j = 0;
        while(i < result.length && j < patch.delete.length) {
            if (patch.delete[j][0] === i) {
                i += patch.delete[j][1]-1;
                j++;
                if (j >= patch.delete.length) {
                    break;
                }
            } else {
                buffer.push(result[i]);
            }
            i++;
        }
        if (isArray) {
            result = buffer;
        } else {
            result = buffer.join('');
        }
        if (i < originClone.length) {
            if (isArray) {
                result = result.concat(originClone.slice(i+1))
            } else {
                result += originClone.substring(i+1);
            }
        }
    }

    if (patch.add && Array.isArray(patch.add)) {
        patch.add.forEach(addition => {
            const i = addition[0];
            const value = addition[1];
            if (isArray) {
                const clonedValue = utils.clone(value);
                result = result.slice(0, i).concat(clonedValue).concat(result.slice(i));
            } else {
                result = result.substring(0, i) + value + result.substring(i);
            }
        });
    }

    return result;
}

export function applyArrayPatch(origin, patch) {
    return applySequencePatch(origin, patch, true)
}
