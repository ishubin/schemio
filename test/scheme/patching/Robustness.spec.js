import expect from 'expect';
import utils from '../../../src/ui/utils';
import { generateSchemePatch, applySchemePatch } from '../../../src/ui/scheme/patching/SchemePatch';

const wirePatch = changes => ({
    version: '1',
    protocol: 'schemio/patch',
    changes
});

const roundTrip = (origin, modified) => {
    const patch = generateSchemePatch(origin, modified);
    return applySchemePatch(origin, patch);
};

describe('deletes inside missing objects', () => {
    it('does not recreate a missing intermediate during delete', () => {
        const origin = {};

        utils.deleteObjectProperty(origin, ['a', 'b']);

        expect(origin).toStrictEqual({});
    });

    it('leaves an existing parent intact when the deleted leaf is missing', () => {
        const origin = { a: {} };

        utils.deleteObjectProperty(origin, ['a', 'b']);

        expect(origin).toStrictEqual({ a: {} });
    });

    it('continues with later operations after a missing-parent delete', () => {
        const origin = { name: 'x', items: [ { id: 'i1' } ] };
        const patch = wirePatch([ {
            op: 'patch-id-array',
            path: ['items'],
            changes: [ {
                id: 'i1',
                op: 'modify',
                changes: [
                    { op: 'delete', path: ['args', 'templateArgs'] },
                    { op: 'replace', path: ['name'], value: 'new' }
                ]
            } ]
        } ]);

        expect(applySchemePatch(origin, patch)).toStrictEqual({
            name: 'x',
            items: [ { id: 'i1', name: 'new' } ]
        });
    });
});

describe('generation and application must not crash', () => {
    it('adding a description to a doc that lacks one round-trips', () => {
        const origin   = { name: 'x', items: [] };
        const modified = { name: 'x', description: 'new desc', items: [] };
        expect(roundTrip(origin, modified)).toStrictEqual(modified);
    });

    it('adding an area to an item that lacks one round-trips', () => {
        const origin   = { name: 'x', items: [ { id: 'i1' } ] };
        const modified = { name: 'x', items: [ { id: 'i1', area: { x: 1, y: 2, w: 3, h: 4 } } ] };
        expect(roundTrip(origin, modified)).toStrictEqual(modified);
    });

    it('rejects setting a patch-text field to null without throwing', () => {
        const origin   = { name: 'x', description: 'd', items: [] };
        const modified = { name: 'x', description: null, items: [] };
        const patch = generateSchemePatch(origin, modified);
        expect(patch.changes).toStrictEqual([]);
        expect(applySchemePatch(origin, patch)).toStrictEqual(origin);
    });

    it('round-trips a valid string change from a null origin', () => {
        const origin   = { name: 'x', description: null, items: [] };
        const modified = { name: 'x', description: 'new desc', items: [] };
        expect(roundTrip(origin, modified)).toStrictEqual(modified);
    });

    it('rejects a schema-invalid string -> number change without throwing', () => {
        const origin   = { name: 'x', description: 'abc', items: [] };
        const modified = { name: 'x', description: 123, items: [] };
        const patch = generateSchemePatch(origin, modified);
        expect(patch.changes).toStrictEqual([]);
        expect(applySchemePatch(origin, patch)).toStrictEqual(origin);
    });

    it('heals a number origin when generating a valid string change', () => {
        const origin   = { name: 'x', description: 123, items: [] };
        const modified = { name: 'x', description: 'abc', items: [] };
        expect(roundTrip(origin, modified)).toStrictEqual(modified);
    });

    it('heals a non-string origin when applying a valid patch-text op', () => {
        const origin = { name: 'x', description: 123, items: [] };
        const patch = {
            version: '1',
            protocol: 'schemio/patch',
            changes: [ {
                op: 'patch-text',
                path: ['description'],
                patch: { delete: [], add: [[3, 'abc']] }
            } ]
        };
        expect(applySchemePatch(origin, patch)).toStrictEqual({
            name: 'x', description: '123abc', items: []
        });
    });

    it('heals a null intermediate while applying a replace op', () => {
        const origin = { name: 'x', style: null, items: [] };
        const patch = {
            version: '1',
            protocol: 'schemio/patch',
            changes: [ { op: 'replace', path: ['style', 'backgroundColor'], value: '#fff' } ]
        };
        expect(applySchemePatch(origin, patch)).toStrictEqual({
            name: 'x', style: { backgroundColor: '#fff' }, items: []
        });
    });

    it('heals a null intermediate while applying a patch-text op', () => {
        const origin = { name: 'x', scripts: { main: null }, items: [] };
        const patch = {
            version: '1',
            protocol: 'schemio/patch',
            changes: [ {
                op: 'patch-text',
                path: ['scripts', 'main', 'source'],
                patch: { delete: [], add: [[0, 'a']] }
            } ]
        };
        expect(applySchemePatch(origin, patch)).toStrictEqual({
            name: 'x', scripts: { main: { source: 'a' } }, items: []
        });
    });

    it('adds a patch-set field when the origin is missing', () => {
        const origin = { name: 'x', items: [] };
        const modified = { name: 'x', tags: ['a', 'b'], items: [] };
        expect(roundTrip(origin, modified)).toStrictEqual(modified);
    });

    it('adds a patch-map field when the origin is missing', () => {
        const origin = { name: 'x', items: [ { id: 'i1' } ] };
        const modified = { name: 'x', items: [ { id: 'i1', textSlots: { slot1: { text: 'hello' } } } ] };
        expect(roundTrip(origin, modified)).toStrictEqual(modified);
    });

    it('adds templateArgs through modify patching', () => {
        const origin = { name: 'x', items: [ { id: 'i1', args: {} } ] };
        const modified = { name: 'x', items: [ { id: 'i1', args: { templateArgs: { maxVal: 100 } } } ] };
        expect(roundTrip(origin, modified)).toStrictEqual(modified);
    });

    it('heals a null text origin to an empty string', () => {
        const origin = { name: 'x', description: null, items: [] };
        const modified = { name: 'x', description: '', items: [] };
        expect(roundTrip(origin, modified)).toStrictEqual(modified);
    });

    it('heals a null modify origin to an empty object', () => {
        const origin = { name: 'x', items: [ { id: 'i1', area: null } ] };
        const modified = { name: 'x', items: [ { id: 'i1', area: {} } ] };
        expect(roundTrip(origin, modified)).toStrictEqual(modified);
    });

    it('heals a null set origin to an empty array', () => {
        const origin = { name: 'x', tags: null, items: [] };
        const modified = { name: 'x', tags: [], items: [] };
        expect(roundTrip(origin, modified)).toStrictEqual(modified);
    });

    it('heals a null map origin to an empty object', () => {
        const origin = { name: 'x', items: [ { id: 'i1', textSlots: null } ] };
        const modified = { name: 'x', items: [ { id: 'i1', textSlots: {} } ] };
        expect(roundTrip(origin, modified)).toStrictEqual(modified);
    });

    it('heals a null array target when applying patch-array', () => {
        const link = { title: 'doc', url: 'https://example.com', type: 'link' };
        const patchOrigin = { name: 'x', items: [ { id: 'i1', links: [] } ] };
        const modified = { name: 'x', items: [ { id: 'i1', links: [link] } ] };
        const patch = generateSchemePatch(patchOrigin, modified);
        const inconsistentOrigin = { name: 'x', items: [ { id: 'i1', links: null } ] };
        expect(applySchemePatch(inconsistentOrigin, patch)).toStrictEqual(modified);
    });

    it('heals a null set target when applying patch-set', () => {
        const patchOrigin = { name: 'x', tags: [], items: [] };
        const modified = { name: 'x', tags: ['a'], items: [] };
        const patch = generateSchemePatch(patchOrigin, modified);
        const inconsistentOrigin = { name: 'x', tags: null, items: [] };
        expect(applySchemePatch(inconsistentOrigin, patch)).toStrictEqual(modified);
    });

    it('heals a null map target when applying patch-map', () => {
        const patchOrigin = { name: 'x', items: [ { id: 'i1', textSlots: {} } ] };
        const modified = { name: 'x', items: [ { id: 'i1', textSlots: { slot1: { text: 'hello' } } } ] };
        const patch = generateSchemePatch(patchOrigin, modified);
        const inconsistentOrigin = { name: 'x', items: [ { id: 'i1', textSlots: null } ] };
        expect(applySchemePatch(inconsistentOrigin, patch)).toStrictEqual(modified);
    });

    it('rejects invalid modified container values without throwing', () => {
        const cases = [
            [
                { name: 'x', tags: ['a'], items: [] },
                { name: 'x', tags: 'invalid', items: [] }
            ],
            [
                { name: 'x', items: [ { id: 'i1', area: { x: 1 } } ] },
                { name: 'x', items: [ { id: 'i1', area: [] } ] }
            ],
            [
                { name: 'x', items: [ { id: 'i1', textSlots: { slot1: { text: 'hello' } } } ] },
                { name: 'x', items: [ { id: 'i1', textSlots: [] } ] }
            ]
        ];
        cases.forEach(([origin, modified]) => {
            expect(generateSchemePatch(origin, modified).changes).toStrictEqual([]);
        });
    });

    it('heals an invalid intermediate while applying replace', () => {
        const patch = {
            version: '1',
            protocol: 'schemio/patch',
            changes: [ { op: 'replace', path: ['style', 'backgroundColor'], value: '#fff' } ]
        };
        ['invalid', 5, []].forEach(style => {
            const origin = { name: 'x', style: style, items: [] };
            expect(applySchemePatch(origin, patch)).toStrictEqual({
                name: 'x', style: { backgroundColor: '#fff' }, items: []
            });
        });
    });

    it('rejects a null conditional object without throwing', () => {
        const origin = {
            name: 'x',
            items: [ { id: 'i1', shape: 'rect', shapeProps: { strokeColor: 'red' } } ]
        };
        const modified = {
            name: 'x',
            items: [ { id: 'i1', shape: 'rect', shapeProps: null } ]
        };
        expect(generateSchemePatch(origin, modified).changes).toStrictEqual([]);
    });

    it('does not heal the root for an empty patch', () => {
        const patch = { version: '1', protocol: 'schemio/patch', changes: [] };
        expect(applySchemePatch(null, patch)).toBe(null);
    });
});

describe('validation gaps', () => {
    it('utils.equals is null-safe', () => {
        expect(utils.equals({ a: 1 }, null)).toBe(false);
        expect(utils.equals(null, { a: 1 })).toBe(false);
        expect(utils.equals(null, null)).toBe(true);
    });

    it('utils.clone preserves undefined', () => {
        expect(utils.clone(undefined)).toBe(undefined);
    });

    it('ignored fields get no delete ops', () => {
        const origin   = { name: 'x', items: [ { id: 'i1', name: 'n', meta: { collapsed: true } } ] };
        const modified = { name: 'x', items: [ { id: 'i1', name: 'n' } ] };
        const patch = generateSchemePatch(origin, modified);
        // 'meta' is declared { type: 'ignored' } — consistent with ignored fields being
        // excluded from add ops, they must also be excluded from delete ops.
        // Note: round-trip equality is NOT expected here (ignored fields are not patched).
        expect(JSON.stringify(patch.changes).includes('"meta"')).toBe(false);
    });

    it('applied documents do not share object references with the patch', () => {
        const origin = { name: 'x', items: [] };
        const patch = {
            version: '1',
            protocol: 'schemio/patch',
            changes: [ { op: 'replace', path: ['scripts'], value: { main: { source: 'x' } } } ]
        };
        const applied = applySchemePatch(origin, patch);
        applied.scripts.main.source = 'MUTATED';
        expect(patch.changes[0].value.main.source).toBe('x');
    });

    it('utils.equals distinguishes arrays, objects, and missing undefined keys', () => {
        expect(utils.equals({ 0: 'a' }, ['a'])).toBe(false);
        expect(utils.equals(['a'], { 0: 'a' })).toBe(false);
        expect(utils.equals({ a: undefined }, {})).toBe(false);
        expect(utils.equals({ a: undefined }, { a: undefined })).toBe(true);
    });
});
