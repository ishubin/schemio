import utils from "../../utils";
import { tokenizeText } from "./tokenize";

/**
 *
 * @param {String} origin
 * @param {String} modified
 * @returns {Object}
 */
export function generateStringPatch(origin, modified) {
    return generateLCSPatch(origin, modified, false);
}

/**
 *
 * @param {String|Array<String>} origin
 * @param {String|Array<String>} modified
 * @param {boolean} isArray
 * @param {Function} equalityOperator - function that compares two elements of array. Used only for arrays
 * @returns {Object}
 */
export function generateLCSPatch(origin, modified, isArray, equalityOperator) {
    if (!equalityOperator) {
        equalityOperator = (a, b) => a === b;
    }
    const lcs =  isArray ? arrayLCS(origin, modified, equalityOperator) : stringLCS(origin, modified);

    const deletions = [];

    let currentOp = null;
    let i = 0, j = 0;
    while(i < origin.length && j < lcs.length) {
        if (!equalityOperator(origin[i], lcs[j])) {
            if (!currentOp) {
                currentOp = [i, 1];
                deletions.push(currentOp);
            } else {
                currentOp[1] += 1;
            }
        } else {
            currentOp = null;
            j++;
        }

        i++;
    }
    if (i < origin.length) {
        deletions.push([i, origin.length - i]);
    }

    const additions = [];
    i = 0;
    j = 0;
    while(i < modified.length && j <  lcs.length) {
        if (!equalityOperator(modified[i], lcs[j])) {
            if (!currentOp) {
                if (isArray) {
                    currentOp = [i, [modified[i]]];
                } else {
                    currentOp = [i, modified[i]];
                }
                additions.push(currentOp);
            } else {
                if (isArray) {
                    currentOp[1].push(modified[i]);
                } else {
                    currentOp[1] += modified[i];
                }
            }
        } else {
            currentOp = null;
            j++;
        }
        i++;
    }
    if (i < modified.length) {
        if (isArray) {
            additions.push([i, modified.slice(i)]);
        } else {
            additions.push([i, modified.substr(i)]);
        }
    }

    return {
        delete: deletions,
        add: additions
    };
}

/**
 *
 * @param {String|Array} s1
 * @param {String|Array} s2
 * @param {Number} n
 * @param {Number} m
 * @param {Map} cache
 * @param {Boolean} isArray - specifies whether it should treat s1, s2 and result as arrays
 * @param {Function} equalityOperator - function that compares the two elements
 * @returns {String|Array}
 */
function _lcs(s1, s2, i, j, cache, isArray, equalityOperator) {
    const cacheKey = `${i}-${j}`;
    if (cache.has(cacheKey)) {
        return cache.get(cacheKey);
    }
    if (i < 0 || j < 0) {
        if (isArray) {
            return [];
        }
        return '';
    } else if (equalityOperator(s1[i], s2[j])) {
        let result = _lcs(s1, s2, i-1, j-1, cache, isArray, equalityOperator);
        if (isArray) {
            result = result.concat([s1[i]]);
        } else {
            result += s1[i];
        }
        cache.set(cacheKey, result);
        return result;
    } else {
        const a = _lcs(s1, s2, i-1, j, cache, isArray, equalityOperator);
        cache.set(`${i-1}-${j}`, a);
        const b = _lcs(s1, s2, i, j-1, cache, isArray, equalityOperator);
        cache.set(`${i}-${j-1}`, b);
        if (a.length > b.length) {
            return a;
        }
        return b;
    }
}

/**
 * Finds longest common tokenized subsequence in two strings.
 * It only keeps complete tokens (words, html tags and html escape symbols) in subsequence
 * If the word only partially matches, it will be ingored.
 * This is needed to make it easier to resolve conflicts when multiple users
 * are making text changes to the same fields.
 * @param {String} s1
 * @param {String} s2
 * @returns {String} Longest common subsequence in two strings
 */
export function stringLCS(s1, s2) {
    const tokens1 = tokenizeText(s1);
    const tokens2 = tokenizeText(s2);
    const tokensLCS = arrayLCS(tokens1, tokens2, (a, b) => a.text === b.text);

    let result = '';
    tokensLCS.forEach(token => {
        result += token.text;
    });
    return result;
}

/**
 * Finds longest common subsequence in two arrays of string
 * @param {Array} s1
 * @param {Array} s2
 * @param {Function} equalityOperator
 * @returns {Array} Longest common subsequence in two string arrays
 */
export function arrayLCS(s1, s2, equalityOperator) {
    return _lcs(s1, s2, s1.length-1, s2.length-1, new Map(), true, equalityOperator);
}

/**
 *
 * @param {Array} originItems
 * @param {Array} modifiedItems
 * @param {Object} patchSchemaEntry
 */
export function generateArrayPatch(originItems, modifiedItems) {
    if (!Array.isArray(originItems) || !Array.isArray(modifiedItems)) {
        return null;
    }

    const mutations = leastMutationsForArray(originItems, modifiedItems, objectEqualityOperator);

    const additions = [];
    const replacements = [];
    const deletions = [];

    let currentDeletion = null;

    let deletionCorrection = 0;
    let additionCorrection = 0;

    mutations.forEach(mutation => {
        let idx = mutation[0];
        const op = mutation[1];
        if (op === MUTATION_DELETE) {
            deletionCorrection++;
            if (!currentDeletion) {
                currentDeletion = [idx, 0];
                deletions.push(currentDeletion);
            }
            if (idx === currentDeletion[0] + currentDeletion[1]) {
                currentDeletion[1]++;
            } else {
                currentDeletion = [idx, 1];
                deletions.push(currentDeletion);
            }
        } else if (op === MUTATION_REPLACE) {
            replacements.push([idx, mutation[2]]);
        } else if (op === MUTATION_ADD) {
            idx = idx - deletionCorrection + additionCorrection;
            additions.push([idx, [mutation[2]]]);
            additionCorrection++;
        }
    });

    const optimizedAdditions = [];
    if (additions.length > 0) {
        let currentAddition = additions[0];
        optimizedAdditions.push(currentAddition);
        for (let i = 1; i < additions.length; i++) {
            if (currentAddition[0] + currentAddition[1].length === additions[i][0]) {
                currentAddition[1] = currentAddition[1].concat(additions[i][1]);
            } else {
                currentAddition = additions[i];
                optimizedAdditions.push(currentAddition);
            }
        }
    }

    const result = {};
    if (deletions.length > 0) {
        result.delete = deletions;
    }
    if (replacements.length > 0) {
        result.replace = replacements;
    }
    if (additions.length > 0) {
        result.add = optimizedAdditions;
    }

    return result;
}

const MUTATION_DELETE = 0;
const MUTATION_REPLACE = 1;
const MUTATION_ADD = 2;

/**
 *
 * @param {Array<String>} origin
 * @param {Array<String>} modified
 * @param {Function} equalityOperator - function that compares the two elements
 * @return {Array<Array>} array of modifications in which every modification is of the [pos, operation, value],
 *  where operation can be 0 (delete), 1 (replace), 2 (add)
 */
export function leastMutationsForArray(origin, modified, equalityOperator) {
    return _lma(origin, modified, 0, 0, new Map(), equalityOperator)
}

function _lma(s1, s2, i, j, cache, equalityOperator) {
    const cacheKey = `${i}-${j}`;
    if (cache.has(cacheKey)) {
        return cache.get(cacheKey);
    }
    if (i >= s1.length) {
        const result = [];
        for (let k = j; k < s2.length; k++) {
            result.push([i + k - j, MUTATION_ADD, s2[k]]);
        }
        cache.set(cacheKey, result);
        return result;

    } else if (j >= s2.length) {
        const result = [];
        for (let k = i; k < s1.length; k++) {
            result.push([k, MUTATION_DELETE]);
        }
        cache.set(cacheKey, result);
        return result;

    } else if (equalityOperator(s1[i], s2[j])) {
        const result = _lma(s1, s2, i+1, j+1, cache, equalityOperator);
        cache.set(cacheKey, result);
        return result;

    } else {
        const results = [
            // deletion
            [[i, MUTATION_DELETE]].concat(_lma(s1, s2, i+1, j, cache, equalityOperator)),
            // replace
            [[i, MUTATION_REPLACE, s2[j]]].concat(_lma(s1, s2, i+1, j+1, cache, equalityOperator)),
            // addition
            [[i, MUTATION_ADD, s2[j]]].concat(_lma(s1, s2, i, j+1, cache, equalityOperator))
        ];

        let finalResult = results[0];
        for (let i = 0; i < results.length; i++) {
            if (finalResult.length > results[i].length) {
                finalResult = results[i];
            }
        }

        cache.set(cacheKey, finalResult);
        return finalResult;
    }
}

/**
 * Deep equality comparison that distinguishes arrays from plain objects
 * and handles null values safely.
 *
 * @param {*} a
 * @param {*} b
 * @returns {boolean}
 */
export function objectEqualityOperator(a, b) {
    const aType = typeof a;
    const bType = typeof b;
    if (aType !== bType) {
        return false;
    }
    if (a === null || b === null) {
        return a === b;
    }

    if (Array.isArray(a) || Array.isArray(b)) {
        if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
            return false;
        }

        for (let i = 0; i < a.length; i++) {
            if (!objectEqualityOperator(a[i], b[i])) {
                return false;
            }
        }
        return true;
    }

    if (aType === 'object') {
        for (let key in a) {
            if (a.hasOwnProperty(key)) {
                if (b.hasOwnProperty(key)) {
                    if (!objectEqualityOperator(a[key], b[key])) {
                        return false;
                    }
                } else {
                    return false;
                }
            }
        }

        for (let key in b) {
            if (b.hasOwnProperty(key) && !a.hasOwnProperty(key)) {
                return false;
            }
        }

        return true;
    }

    return a === b;
}

/**
 * Applies a string patch to an origin string.
 *
 * @param {String} origin
 * @param {StringPatch} patch
 * @returns {String} modified string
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

/**
 * Applies original-indexed replacements and deletions in one pass
 * to avoid index drift.
 *
 * @param {String} origin
 * @param {StringPatch} patch
 * @returns {String}
 */
function applyStringReplacementsAndDeletions(origin, patch) {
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

/**
 * Applies a sequence patch (add/delete/replace) to a string or array.
 *
 * @param {String|Array} origin
 * @param {Object} patch
 * @param {boolean} isArray
 * @returns {String|Array}
 */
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

/**
 * Applies an array patch to an origin array.
 *
 * @param {Array} origin
 * @param {Object} patch
 * @returns {Array} modified array
 */
export function applyArrayPatch(origin, patch) {
    return applySequencePatch(origin, patch, true)
}