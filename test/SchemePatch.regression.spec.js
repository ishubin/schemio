import { fieldTypeMatchesSchema } from '../src/ui/scheme/SchemioDocSchema';
import expect from 'expect';
import utils from '../src/ui/utils';
import { generateSchemePatch, applySchemePatch } from '../src/ui/scheme/patching/SchemePatch';
import { generateArrayPatch, applyArrayPatch, applyStringPatch } from '../src/ui/scheme/patching/LCSPatch';
import { generateMapPatch, applyMapPatch } from '../src/ui/scheme/patching/MapPatch';
import { generateObjectPatch, applyObjectPatch } from '../src/ui/scheme/patching/ObjectPatch';
import { SchemaExplorer } from '../src/ui/scheme/patching/SchemaExplorer';

// Recursive object patch generator passed to generateMapPatch
const objectPatchGenerator = (o, m, e) => generateObjectPatch(o, m, e);

// Permissive schema explorer for direct applyMapPatch tests
const anyMapExplorer = new SchemaExplorer({
    type: 'map',
    patching: ['patch-map'],
    fields: {
        '*': {type: 'any', patching: ['auto', 'delete']}
    }
});


const ids = (arr) => arr.map(id => ({ id }));

const roundTrip = (origin, modified) => {
    const patch = generateSchemePatch(origin, modified);
    return applySchemePatch(origin, patch);
};

const roundTripArray = (origin, modified) => {
    const patch = generateArrayPatch(origin, modified);
    return applyArrayPatch(origin, patch);
};

describe('SchemePatch regressions', () => {

    describe('§2.1 reorder operations do not converge', () => {
        it('round-trips a pure reorder of 6 items', () => {
            const origin   = { name: 'x', items: ids(['a', 'b', 'c', 'd', 'e', 'f']) };
            const modified = { name: 'x', items: ids(['b', 'e', 'f', 'a', 'c', 'd']) };
            expect(roundTrip(origin, modified)).toStrictEqual(modified);
        });

        it('round-trips a pure reorder of 7 items', () => {
            const origin   = { name: 'x', items: ids(['a', 'b', 'c', 'd', 'e', 'f', 'g']) };
            const modified = { name: 'x', items: ids(['a', 'c', 'f', 'g', 'b', 'd', 'e']) };
            expect(roundTrip(origin, modified)).toStrictEqual(modified);
        });

        it('complete reshuffle of 7 items (1)', () => {
            const origin   = { name: 'x', items: ids(['a', 'b', 'c', 'd', 'e', 'f', 'g']) };
            const modified = { name: 'x', items: ids(['b', 'c', 'a', 'e', 'f', 'd', 'g']) };
            expect(roundTrip(origin, modified)).toStrictEqual(modified);
        });

        it('complete reshuffle of 7 items (2)', () => {
            const origin   = { name: 'x', items: ids(['a', 'b', 'c', 'd', 'e', 'f', 'g']) };
            const modified = { name: 'x', items: ids(['b', 'f', 'a', 'e', 'g', 'c', 'd']) };
            expect(roundTrip(origin, modified)).toStrictEqual(modified);
        });

        it('round-trips a reorder combined with an add and deletes', () => {
            const origin   = { name: 'x', items: ids(['g', 'c', 'b', 'e', 'f', 'h', 'd']) };
            const modified = { name: 'x', items: ids(['b', 'f', 'a', 'e', 'g', 'c']) };
            expect(roundTrip(origin, modified)).toStrictEqual(modified);
        });
    });

    describe('§2.2 mount/add sortOrder applied against mutating arrays', () => {
        it('round-trips mounts into and out of the same parent', () => {
            const origin = { name: 'x', items: [
                { id: 'd' },
                { id: 'b', childItems: [ { id: 'a' }, { id: 'f', childItems: [ { id: 'g' } ] } ] },
                { id: 'e' },
                { id: 'c' }
            ]};
            const modified = { name: 'x', items: [
                { id: 'a' }, { id: 'b' }, { id: 'g' }, { id: 'f' },
                { id: 'c', childItems: [ { id: 'd' }, { id: 'e' } ] }
            ]};
            expect(roundTrip(origin, modified)).toStrictEqual(modified);
        });

        it('round-trips an add combined with mounts and reorders', () => {
            const origin = { name: 'x', items: [
                { id: 'f' }, { id: 'c' }, { id: 'b' },
                { id: 'd', childItems: [ { id: 'e' } ] },
                { id: 'g' }
            ]};
            const modified = { name: 'x', items: [
                { id: 'd' }, { id: 'e' }, { id: 'g' }, { id: 'c' },
                { id: 'a', childItems: [ { id: 'f' } ] }
            ]};
            expect(roundTrip(origin, modified)).toStrictEqual(modified);
        });
    });

    describe('§2.3 field removal follows schema and conditional context', () => {
        it('preserves a doc field without delete permission', () => {
            const origin   = { name: 'x', description: 'd', items: [] };
            const modified = { name: 'x', items: [] };
            const applied = roundTrip(origin, modified);
            expect(applied.hasOwnProperty('description')).toBe(true);
            expect(applied).toStrictEqual(origin);
        });

        it('preserves an item field without delete permission', () => {
            const origin   = { name: 'x', items: [ { id: 'i1', name: 'n1' } ] };
            const modified = { name: 'x', items: [ { id: 'i1' } ] };
            const applied = roundTrip(origin, modified);
            expect(applied.items[0].hasOwnProperty('name')).toBe(true);
            expect(applied).toStrictEqual(origin);
        });

        it('emits conditional deletes when switching from an unresolved origin schema', () => {
            // 'shadow' is not a known effect (deprecated/removed from schema).
            // Switching to 'glow' must clean up stale args so the server
            // does not end up with mixed old+new properties.
            const origin = { name: 'x', items: [
                { id: 'i1', effects: [ { id: 'e1', effect: 'shadow', args: { blur: 5 } } ] }
            ]};
            const modified = { name: 'x', items: [
                { id: 'i1', effects: [ { id: 'e1', effect: 'glow', args: { color: '#fff' } } ] }
            ]};
            const patch = generateSchemePatch(origin, modified);
            const applied = applySchemePatch(origin, patch);
            expect(applied).toStrictEqual(modified);
        });
    });

    describe('§2.4 schema contract and silent drops', () => {
        it('unschema\'d field changes generate no ops (schema is the contract)', () => {
            const origin   = { name: 'x', categoryId: 'cat1', items: [] };
            const modified = { name: 'x', categoryId: 'cat2', items: [] };
            const patch = generateSchemePatch(origin, modified);
            expect(JSON.stringify(patch.changes).includes('categoryId')).toBe(false);
        });

        it('setting a modify-patched object to null is rejected', () => {
            const origin   = { name: 'x', style: { backgroundColor: '#fff' }, items: [] };
            const modified = { name: 'x', style: null, items: [] };
            const patch = generateSchemePatch(origin, modified);
            const applied = applySchemePatch(origin, patch);
            expect(JSON.stringify(patch.changes).includes('style')).toBe(false);
            expect(applied.style).toStrictEqual({ backgroundColor: '#fff' });
        });

        it('setting a replace-patched field to null is rejected', () => {
            const origin   = { name: 'x', style: { backgroundColor: '#fff' }, items: [] };
            const modified = { name: 'x', style: { backgroundColor: null }, items: [] };
            const patch = generateSchemePatch(origin, modified);
            const applied = applySchemePatch(origin, patch);
            expect(applied.style.backgroundColor).toBe('#fff');
        });

        it('round-trips primitive value changes in autoLayout.rules', () => {
            const origin   = { name: 'x', items: [ { id: 'i1', autoLayout: { on: true, rules: { a: 1, b: 'x' } } } ] };
            const modified = { name: 'x', items: [ { id: 'i1', autoLayout: { on: true, rules: { a: 2, b: 'x' } } } ] };
            expect(roundTrip(origin, modified)).toStrictEqual(modified);
        });

        it('round-trips primitive value changes in class args maps', () => {
            const origin   = { name: 'x', items: [ { id: 'i1', classes: [ { id: 'c1', args: { k: 1 } } ] } ] };
            const modified = { name: 'x', items: [ { id: 'i1', classes: [ { id: 'c1', args: { k: 2 } } ] } ] };
            expect(roundTrip(origin, modified)).toStrictEqual(modified);
        });
    });

    describe('§2.4b null values in auto and any/replace fields (contract)', () => {
        it('auto-patched field set to null round-trips', () => {
            const origin   = { name: 'x', items: [ { id: 'i1', args: { k: 'v' } } ] };
            const modified = { name: 'x', items: [ { id: 'i1', args: { k: null } } ] };
            expect(roundTrip(origin, modified)).toStrictEqual(modified);
        });

        it('any-type replace field set to null round-trips', () => {
            const origin   = { name: 'x', items: [ { id: 'i1', functions: [ { id: 'f1', args: [ { id: 'a1', name: 'arg', type: 'string', value: 'v' } ] } ] } ] };
            const modified = { name: 'x', items: [ { id: 'i1', functions: [ { id: 'f1', args: [ { id: 'a1', name: 'arg', type: 'string', value: null } ] } ] } ] };
            expect(roundTrip(origin, modified)).toStrictEqual(modified);
        });
    });

    describe('§2.4c auto-patched type changes', () => {
        it('auto-patched field changing object->array replaces the whole value', () => {
            const origin   = { name: 'x', items: [ { id: 'i1', args: { k: { v: 0 } } } ] };
            const modified = { name: 'x', items: [ { id: 'i1', args: { k: [0, 8] } } ] };
            expect(roundTrip(origin, modified)).toStrictEqual(modified);
        });

        it('auto-patched nested field inside a map value changing object->array', () => {
            const origin = { name: 'x', items: [
                { id: 'i1', classes: [
                    { id: 'c1', args: { k0: { nested: { v: 0 } } } }
                ] }
            ]};
            const modified = { name: 'x', items: [
                { id: 'i1', classes: [
                    { id: 'c1', args: { k0: { nested: [0, 8] } } }
                ] }
            ]};
            expect(roundTrip(origin, modified)).toStrictEqual(modified);
        });

        it('auto-patched field changing empty object->empty array replaces the whole value', () => {
            const origin   = { name: 'x', items: [ { id: 'i1', args: { k: {} } } ] };
            const modified = { name: 'x', items: [ { id: 'i1', args: { k: [] } } ] };
            expect(roundTrip(origin, modified)).toStrictEqual(modified);
        });

        it('auto-patched field changing numeric-key object->array with equal entries replaces the whole value', () => {
            const origin   = { name: 'x', items: [ { id: 'i1', args: { k: { 0: 'a', 1: 'b' } } } ] };
            const modified = { name: 'x', items: [ { id: 'i1', args: { k: ['a', 'b'] } } ] };
            expect(roundTrip(origin, modified)).toStrictEqual(modified);
        });

        it('auto-patched field changing empty array->empty object replaces the whole value', () => {
            const origin   = { name: 'x', items: [ { id: 'i1', args: { k: [] } } ] };
            const modified = { name: 'x', items: [ { id: 'i1', args: { k: {} } } ] };
            expect(roundTrip(origin, modified)).toStrictEqual(modified);
        });
    });

    describe('§2.4d generateMapPatch replace/add/auto branches', () => {
        const replaceExplorer = new SchemaExplorer(
            { patching: ['patch-map'], fields: { k: { type: 'any', patching: ['replace'] } } },
            []
        );
        const autoExplorer = new SchemaExplorer(
            { patching: ['patch-map'], fields: { k: { type: 'any', patching: ['auto'] } } },
            []
        );

        it('replace branch emits null assignments on any-type map values', () => {
            const changes = generateMapPatch({ k: 'v' }, { k: null }, replaceExplorer, objectPatchGenerator);
            expect(changes).toStrictEqual([ { id: 'k', op: 'replace', value: null } ]);
        });

        it('replace branch patches object->null without crashing', () => {
            let changes = null;
            expect(() => { changes = generateMapPatch({ k: { a: 1 } }, { k: null }, replaceExplorer, objectPatchGenerator); }).not.toThrow();
            expect(changes).toStrictEqual([ { id: 'k', op: 'replace', value: null } ]);
        });

        it('replace branch clones values instead of sharing references with the modified doc', () => {
            const modified = { k: { a: 2 } };
            const changes = generateMapPatch({ k: { a: 1 } }, modified, replaceExplorer, objectPatchGenerator);
            expect(changes.length).toBe(1);
            expect(changes[0].value).not.toBe(modified.k);
            expect(changes[0].value).toStrictEqual({ a: 2 });
        });

        it('add branch round-trips null values on new auto map keys', () => {
            const origin   = { name: 'x', items: [ { id: 'i1', autoLayout: { on: true, rules: {} } } ] };
            const modified = { name: 'x', items: [ { id: 'i1', autoLayout: { on: true, rules: { a: null } } } ] };
            expect(roundTrip(origin, modified)).toStrictEqual(modified);
        });

        it('auto branch round-trips null assignments on existing map keys', () => {
            const origin   = { name: 'x', items: [ { id: 'i1', autoLayout: { on: true, rules: { a: 'v' } } } ] };
            const modified = { name: 'x', items: [ { id: 'i1', autoLayout: { on: true, rules: { a: null } } } ] };
            expect(roundTrip(origin, modified)).toStrictEqual(modified);
        });

        it('replace branch distinguishes empty object->empty array', () => {
            const changes = generateMapPatch({ k: {} }, { k: [] }, replaceExplorer, objectPatchGenerator);
            expect(changes).toStrictEqual([ { id: 'k', op: 'replace', value: [] } ]);
        });

        it('replace branch distinguishes numeric-key object->array with equal entries', () => {
            const changes = generateMapPatch({ k: { 0: 'a', 1: 'b' } }, { k: ['a', 'b'] }, replaceExplorer, objectPatchGenerator);
            expect(changes).toStrictEqual([ { id: 'k', op: 'replace', value: ['a', 'b'] } ]);
        });

        it('auto branch round-trips object->null on existing map keys', () => {
            const origin   = { name: 'x', items: [ { id: 'i1', autoLayout: { on: true, rules: { a: { v: 1 } } } } ] };
            const modified = { name: 'x', items: [ { id: 'i1', autoLayout: { on: true, rules: { a: null } } } ] };
            expect(roundTrip(origin, modified)).toStrictEqual(modified);
        });

        it('auto branch round-trips null->object on existing map keys', () => {
            const origin   = { name: 'x', items: [ { id: 'i1', autoLayout: { on: true, rules: { a: null } } } ] };
            const modified = { name: 'x', items: [ { id: 'i1', autoLayout: { on: true, rules: { a: { v: 1 } } } } ] };
            expect(roundTrip(origin, modified)).toStrictEqual(modified);
        });

        it('equal null map values generate no ops in replace and auto branches', () => {
            expect(generateMapPatch({ k: null }, { k: null }, replaceExplorer, objectPatchGenerator)).toStrictEqual([]);
            expect(generateMapPatch({ k: null }, { k: null }, autoExplorer, objectPatchGenerator)).toStrictEqual([]);
        });
    });

    describe('§5.1b unschema\'d fields are not patched', () => {
        it('unschema\'d field removal generates no delete op', () => {
            const origin   = { name: 'x', oldField: 42, items: [] };
            const modified = { name: 'x', items: [] };
            const patch = generateSchemePatch(origin, modified);
            const applied = applySchemePatch(origin, patch);
            expect(JSON.stringify(patch.changes).includes('oldField')).toBe(false);
            expect(applied.oldField).toBe(42);
        });

        it('unschema\'d item field removal generates no delete op', () => {
            const origin   = { name: 'x', items: [ { id: 'i1', oldField: 42 } ] };
            const modified = { name: 'x', items: [ { id: 'i1' } ] };
            const patch = generateSchemePatch(origin, modified);
            const applied = applySchemePatch(origin, patch);
            expect(JSON.stringify(patch.changes).includes('oldField')).toBe(false);
            expect(applied.items[0].oldField).toBe(42);
        });

        it('wildcard-covered field removal still generates a delete op', () => {
            const origin   = { name: 'x', items: [ { id: 'i1', args: { maxVal: 100 } } ] };
            const modified = { name: 'x', items: [ { id: 'i1', args: {} } ] };
            const patch = generateSchemePatch(origin, modified);
            expect(JSON.stringify(patch.changes).includes('maxVal')).toBe(true);
            expect(applySchemePatch(origin, patch)).toStrictEqual(modified);
        });

        it('named conditional field removal still generates a delete op', () => {
            const origin   = { name: 'x', items: [ { id: 'i1', shape: 'rect', shapeProps: { fill: { color: 'red' } } } ] };
            const modified = { name: 'x', items: [ { id: 'i1', shape: 'rect' } ] };
            const patch = generateSchemePatch(origin, modified);
            expect(JSON.stringify(patch.changes).includes('shapeProps')).toBe(true);
            expect(applySchemePatch(origin, patch)).toStrictEqual(modified);
        });

        it('structural childrenField removal does not generate a wire delete', () => {
            const origin   = { name: 'x', items: [ { id: 'i1', childItems: [] } ] };
            const modified = { name: 'x', items: [ { id: 'i1' } ] };
            const patch = generateSchemePatch(origin, modified);
            // childrenField is structural — never appears in the patch.
            // It is only affected by add/delete/mount ops on items.
            expect(JSON.stringify(patch.changes).includes('childItems')).toBe(false);
        });

        it('normalizes empty childItems after demounting all children', () => {
            const origin = { name: 'x', items: [
                { id: 'i1', childItems: [ { id: 'c1' } ] }
            ]};
            const modified = { name: 'x', items: [
                { id: 'i1' },
                { id: 'c1' }
            ]};
            const patch = generateSchemePatch(origin, modified);
            const applied = applySchemePatch(origin, patch);
            // No wire delete for childItems in the patch
            expect(JSON.stringify(patch.changes).includes('childItems')).toBe(false);
            // But after demounting c1, i1's empty childItems is cleaned up
            expect(applied).toStrictEqual(modified);
        });
    });

    describe('§3 generation and application must not crash', () => {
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

        it('applyStringPatch treats a null origin as an empty string', () => {
            const patch = { delete: [], add: [[0, 'abc']], replace: [] };
            expect(applyStringPatch(null, patch)).toBe('abc');
            expect(applyStringPatch(undefined, patch)).toBe('abc');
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

        it('keeps id-array semantics when the origin items field is missing', () => {
            const origin = { name: 'x' };
            const modified = {
                name: 'x',
                items: [ {
                    id: 'p',
                    meta: { collapsed: true },
                    childItems: [ { id: 'c' } ]
                } ]
            };
            const patch = generateSchemePatch(origin, modified);
            expect(patch.changes.length).toBe(1);
            expect(patch.changes[0].op).toBe('patch-id-array');
            const applied = applySchemePatch(origin, patch);
            expect(applied.items[0].hasOwnProperty('meta')).toBe(false);
            expect(applied.items[0].childItems.length).toBe(1);
            expect(applied.items[0].childItems[0].id).toBe('c');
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

        it('heals a null id-array origin to an empty array', () => {
            const origin = { name: 'x', items: null };
            const modified = { name: 'x', items: [] };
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

        it('heals a null map value when applying a nested modify', () => {
            const applied = applyMapPatch({ slot1: null }, [ {
                id: 'slot1',
                op: 'modify',
                changes: [ { op: 'replace', path: ['text'], value: 'healed' } ]
            } ], anyMapExplorer, applyObjectPatch);
            expect(applied).toStrictEqual({ slot1: { text: 'healed' } });
            const emptyModify = applyMapPatch({ slot1: null }, [ {
                id: 'slot1', op: 'modify', changes: []
            } ], anyMapExplorer, applyObjectPatch);
            expect(emptyModify).toStrictEqual({ slot1: {} });
        });

        it('does not heal the root for an empty patch', () => {
            const patch = { version: '1', protocol: 'schemio/patch', changes: [] };
            expect(applySchemePatch(null, patch)).toBe(null);
        });
    });

    describe('§4 validation gaps and robustness', () => {
        describe('§4.9 array equality distinguishes value kinds', () => {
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
                changes: [ { op: 'replace', path: ['style'], value: { backgroundColor: '#fff' } } ]
            };
            const applied = applySchemePatch(origin, patch);
            applied.style.backgroundColor = '#MUTATED';
            expect(patch.changes[0].value.backgroundColor).toBe('#fff');
        });

        it('applyStringPatch honors replace ops', () => {
            // replace index 0 ('a' -> 'X'), then delete index 2 ('c') => 'Xb'
            const result = applyStringPatch('abc', { replace: [[0, 'X']], delete: [[2, 1]], add: [] });
            expect(result).toBe('Xb');
        });

        it('fieldTypeMatchesSchema rejects null and arrays for concrete types', () => {
            expect(fieldTypeMatchesSchema(null, { type: 'object' })).toBe(false);
            expect(fieldTypeMatchesSchema([1, 2], { type: 'map' })).toBe(false);
            expect(fieldTypeMatchesSchema(null, { type: 'any' })).toBe(true);
        });

        it('utils.equals distinguishes arrays, objects, and missing undefined keys', () => {
            expect(utils.equals({ 0: 'a' }, ['a'])).toBe(false);
            expect(utils.equals(['a'], { 0: 'a' })).toBe(false);
            expect(utils.equals({ a: undefined }, {})).toBe(false);
            expect(utils.equals({ a: undefined }, { a: undefined })).toBe(true);
        });

        it('fieldTypeMatchesSchema rejects null and arrays for concrete containers', () => {
            expect(fieldTypeMatchesSchema(null, { type: 'map' })).toBe(false);
            expect(fieldTypeMatchesSchema([], { type: 'object' })).toBe(false);
            expect(fieldTypeMatchesSchema([null], { type: 'array', of: 'object' })).toBe(false);
            expect(fieldTypeMatchesSchema(null, { type: 'any' })).toBe(true);
            expect(fieldTypeMatchesSchema([], { type: 'any' })).toBe(true);
            expect(fieldTypeMatchesSchema(null, {})).toBe(true);
            expect(fieldTypeMatchesSchema({}, { type: 'object' })).toBe(true);
            expect(fieldTypeMatchesSchema({}, { type: 'map' })).toBe(true);
            expect(fieldTypeMatchesSchema([], { type: 'array' })).toBe(true);
        });

        it('generateObjectPatch does not conflate numeric-key objects and arrays', () => {
            const explorer = new SchemaExplorer({
                type: 'object',
                patching: ['modify'],
                fields: { value: { type: 'any', patching: ['replace'] } }
            }, []);
            const changes = generateObjectPatch({ value: { 0: 'a' } }, { value: ['a'] }, explorer);
            expect(changes).toStrictEqual([ { path: ['value'], op: 'replace', value: ['a'] } ]);
        });

        it('applyMapPatch clones added and replaced values', () => {
            const added = { nested: { value: 1 } };
            const replaced = { nested: { value: 2 } };
            const applied = applyMapPatch({ replace: { old: true } }, [
                { id: 'add', op: 'add', value: added },
                { id: 'replace', op: 'replace', value: replaced }
            ], anyMapExplorer, applyObjectPatch);
            applied.add.nested.value = 10;
            applied.replace.nested.value = 20;
            expect(added.nested.value).toBe(1);
            expect(replaced.nested.value).toBe(2);
        });

        it('applyArrayPatch clones replacements and additions', () => {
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

        it('applyStringPatch keeps delete indices tied to the original string', () => {
            const result = applyStringPatch('abc', {
                replace: [[0, 'XY']],
                delete: [[2, 1]],
                add: []
            });
            expect(result).toBe('XYb');
        });

        it('applyStringPatch handles multiple replacements without index drift', () => {
            const result = applyStringPatch('abcd', {
                replace: [[0, 'X'], [2, 'YZ']],
                delete: [[1, 1]],
                add: []
            });
            expect(result).toBe('XYZd');
        });

        it('applyStringPatch honors replacements when there are no deletions', () => {
            const result = applyStringPatch('abc', {
                replace: [[1, 'Q']],
                add: [[2, '!']]
            });
            expect(result).toBe('aQ!c');
        });

        it('applyStringPatch applies additions after multi-character replacements', () => {
            const result = applyStringPatch('abc', {
                replace: [[0, 'XY']],
                delete: [[2, 1]],
                add: [[1, 'Q']]
            });
            expect(result).toBe('XQYb');
        });

        it('applyStringPatch ignores a non-array replace value', () => {
            const result = applyStringPatch('abc', { replace: { length: 1 }, add: [] });
            expect(result).toBe('abc');
        });
    });
});
