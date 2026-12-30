import expect from 'expect';
import {
    arrayLCS, generateStringPatch, stringLCS, leastMutationsForArray,
    generateArrayPatch, applyStringPatch, applyArrayPatch
} from '../../../src/ui/scheme/patching/LCSPatch';
import { generateSchemePatch, applySchemePatch } from '../../../src/ui/scheme/patching/SchemePatch';

/**
 * @param {String} text
 * @returns {Array}
 */
function textToArray(text) {
    const arr = [];
    for (let i = 0; i < text.length; i++) {
        arr.push(text.charAt(i));
    }
    return arr;
}

const roundTripArray = (origin, modified) => {
    const patch = generateArrayPatch(origin, modified);
    return applyArrayPatch(origin, patch);
};

const roundTrip = (origin, modified) => {
    const patch = generateSchemePatch(origin, modified);
    return applySchemePatch(origin, patch);
};

describe('LCSPatch.stringLCS', () => {
    it('should generate longest common subsequence for strings', () => {
        const lcs = stringLCS('Hello world!', 'Hi world ?');
        expect(lcs).toEqual(' world');
    });
});

describe('LCSPatch.arrayLCS', () => {
    it('should generate longest common subsequence for arrays', () => {
        const lcs = arrayLCS(
            ['should','generate','longest','common','subsequence','for','arrays'],
            ['it','should','generate','common','subsequence','string', 'arrays'],
            (a,b) => a === b
        );
        expect(lcs).toEqual(['should','generate','common','subsequence','arrays']);
    });
});

describe('LCSPatch.generateStringPatch', () => {
    it('should generate patch for string', () => {
        const patch = generateStringPatch('Hello world!', 'Hi my world ?');
        expect(patch).toStrictEqual({
            delete: [[0, 5], [11, 1]],
            add: [[0, 'Hi'], [3, 'my '], [11, ' ?']],
        });
    });
});

describe('LCSPatch.applyStringPatch', () => {
    it('should apply deletions to a string', () => {
        const modified = applyStringPatch('Hello world!', {
            delete: [[1, 4]],
            add: []
        });
        expect(modified).toEqual('H world!');
    });

    it('should apply deletions to a string 2', () => {
        const modified = applyStringPatch('Hello world!', {
            delete: [[1, 4], [11, 1]],
            add: []
        });
        expect(modified).toEqual('H world');
    });

    it('should not apply deletions to a string when index is out of range', () => {
        const modified = applyStringPatch('Hello world!', {
            delete: [[100, 4]],
            add: []
        });
        expect(modified).toEqual('Hello world!');
    });

    it('should apply additions to a string', () => {
        const modified = applyStringPatch('H world', {
            delete: [],
            add: [[1, 'i'], [3, 'my '], [11, ' ?']],
        });
        expect(modified).toEqual('Hi my world ?');
    });

    it('should apply additions to a string 2', () => {
        const modified = applyStringPatch('Hello world', {
            delete: [],
            add: [[0, 'ab'], [200, 'cd']],
        });
        expect(modified).toEqual('abHello worldcd');
    });

    it('should apply string patch to a string', () => {
        const modified = applyStringPatch('Hello world!', {
            delete: [[1, 4], [11, 1]],
            add: [[1, 'i'], [3, 'my '], [11, ' ?']],
        });
        expect(modified).toEqual('Hi my world ?');
    });

    it('honors replace ops', () => {
        // replace index 0 ('a' -> 'X'), then delete index 2 ('c') => 'Xb'
        const result = applyStringPatch('abc', { replace: [[0, 'X']], delete: [[2, 1]], add: [] });
        expect(result).toBe('Xb');
    });

    it('keeps delete indices tied to the original string', () => {
        const result = applyStringPatch('abc', {
            replace: [[0, 'XY']],
            delete: [[2, 1]],
            add: []
        });
        expect(result).toBe('XYb');
    });

    it('handles multiple replacements without index drift', () => {
        const result = applyStringPatch('abcd', {
            replace: [[0, 'X'], [2, 'YZ']],
            delete: [[1, 1]],
            add: []
        });
        expect(result).toBe('XYZd');
    });

    it('honors replacements when there are no deletions', () => {
        const result = applyStringPatch('abc', {
            replace: [[1, 'Q']],
            add: [[2, '!']]
        });
        expect(result).toBe('aQ!c');
    });

    it('applies additions after multi-character replacements', () => {
        const result = applyStringPatch('abc', {
            replace: [[0, 'XY']],
            delete: [[2, 1]],
            add: [[1, 'Q']]
        });
        expect(result).toBe('XQYb');
    });

    it('ignores a non-array replace value', () => {
        const result = applyStringPatch('abc', { replace: { length: 1 }, add: [] });
        expect(result).toBe('abc');
    });

    it('treats a null origin as an empty string', () => {
        const patch = { delete: [], add: [[0, 'abc']], replace: [] };
        expect(applyStringPatch(null, patch)).toBe('abc');
        expect(applyStringPatch(undefined, patch)).toBe('abc');
    });
});

describe('LCSPatch.generateArrayPatch', () => {
    it('should generate patch for arrays', () => {
        const patch = generateArrayPatch(
            [{x:0, y:0}, {x:1, y:3}, {x:2, y:3},  {x:0, y:2}, {x:6, y:9}, {x:-1, y:0.0002}, {x:20, y:0}],
            [{x:2, y:3}, {x:10, y:6}, {x:0, y:2}, {x:7, y:1}, {x:11, y:11}, {x:-3, y:-3}, {x:-4, y:-4}, {x: 20, y:0}, {x:-5, y:-5}]
        );

        expect(patch).toStrictEqual({
            delete: [ [0, 2] ],
            replace: [ [4, {x:7, y:1}], [5, {x:11, y:11}] ],
            add: [ [1, [{x:10, y:6}]], [5, [{x:-3, y:-3}, {x:-4, y:-4}]], [8, [{x:-5, y:-5}]] ]
        });
    })
});

describe('LCSPatch.applyArrayPatch', () => {
    it('should patch array', () => {
        const origin = [{x:0, y:0}, {x:1, y:3}, {x:2, y:3},  {x:0, y:2}, {x:6, y:9}, {x:-1, y:0.0002}, {x:20, y:0}];
        const expected = [{x:2, y:3}, {x:10, y:6}, {x:0, y:2}, {x:7, y:1}, {x:11, y:11}, {x:-3, y:-3}, {x:-4, y:-4}, {x: 20, y:0}, {x:-5, y:-5}];
        const patch = {
            delete: [ [0, 2] ],
            replace: [ [4, {x:7, y:1}], [5, {x:11, y:11}] ],
            add: [ [1, [{x:10, y:6}]], [5, [{x:-3, y:-3}, {x:-4, y:-4}]], [8, [{x:-5, y:-5}]] ]
        };

        const real = applyArrayPatch(origin, patch);
        expect(real).toStrictEqual(expected);
    })

    it('clones replacements and additions', () => {
        const replacement = { nested: { value: 1 } };
        const addition = { nested: { value: 2 } };
        const applied = applyArrayPatch([{ old: true }], {
            replace: [[0, replacement]],
            add: [[1, [addition]]]
        });
        applied[0].nested.value = 10;
        applied[1].nested.value = 20;
        expect(replacement.nested.value).toBe(1);
        expect(addition.nested.value).toBe(2);
    });
});

describe('LCSPatch.leastMutationsForArray', () => {
    it('generate most optimal array mutations for string arrays', () => {
        const originText = 'Hello  world';
        const modifiedText = 'Hi woorld!';
        const mutations = leastMutationsForArray(textToArray(originText), textToArray(modifiedText), (a, b) => a === b);
        expect(mutations).toStrictEqual([
            [1, 0], [2, 0], [3, 0], [4, 0],  [5, 1, 'i'], [9, 2, 'o'], [12, 2, '!']
        ]);
    });
});

describe('LCSPatch array equality distinguishes value kinds', () => {
    it('round-trips an array element changing empty array->empty object', () => {
        expect(roundTripArray([[]], [{}])).toStrictEqual([{}]);
    });

    it('round-trips an array element changing empty object->empty array', () => {
        expect(roundTripArray([{}], [[]])).toStrictEqual([[]]);
    });

    it('round-trips an array element changing null->empty object', () => {
        expect(roundTripArray([null], [{}])).toStrictEqual([{}]);
    });

    it('round-trips an array element changing empty object->null', () => {
        expect(roundTripArray([{}], [null])).toStrictEqual([null]);
    });

    it('round-trips container type changes inside an auto-patched array', () => {
        const origin   = { name: 'x', items: [ { id: 'i1', args: { k: [[], true, [2]] } } ] };
        const modified = { name: 'x', items: [ { id: 'i1', args: { k: [{}, 'a', '0'] } } ] };
        expect(roundTrip(origin, modified)).toStrictEqual(modified);
    });
});
