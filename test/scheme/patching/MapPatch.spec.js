import expect from 'expect';
import utils from '../../../src/ui/utils';
import { generateMapPatch, applyMapPatch } from '../../../src/ui/scheme/patching/MapPatch';
import { generateObjectPatch, applyObjectPatch } from '../../../src/ui/scheme/patching/ObjectPatch';
import { generateSchemePatch, applySchemePatch, applySchemePatchWithSchema } from '../../../src/ui/scheme/patching/SchemePatch';
import { SchemaExplorer } from '../../../src/ui/scheme/patching/SchemaExplorer';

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

const wirePatch = changes => ({
    version: '1',
    protocol: 'schemio/patch',
    changes
});

const roundTrip = (origin, modified) => {
    const patch = generateSchemePatch(origin, modified);
    return applySchemePatch(origin, patch);
};

describe('MapPatch.generateMapPatch', () => {
    it('should generate patch for maps', () => {
        const schema = {patching: ['patch-map'], fields: {
            functionId: {type: 'string', patching: ['replace']},
            args: {type: 'object', patching: ['modify'], fields: {'*': {patching: ['replace', 'delete']}}}
        }};

        const origin = {
            "qwe": {
                functionId: 'show',
                args: {
                    animated: true,
                    duration: 1.2
                }
            },
            "zxc": {
                functionId: 'somefunc',
                args: {
                    animated: false,
                    oldProperty: 'qwe'
                }
            }
        };
        const modified = {
            "asd": {
                functionId: 'somefunc',
                args: {
                    someValue: 'blah'
                }
            },
            "zxc": {
                functionId: 'hide',
                args: {
                    animated: true,
                    duration: 0.4
                }
            }
        };
        const patch = generateMapPatch(origin, modified, new SchemaExplorer(schema, []), objectPatchGenerator);

        expect(patch).toStrictEqual([{
            id: 'qwe',
            op: 'delete'
        }, {
            id: 'zxc',
            op: 'modify',
            changes: [{
                path: ['functionId'],
                op: 'replace',
                value: 'hide'
            }, {
                path: ['args', 'oldProperty'],
                op: 'delete',
            }, {
                path: ['args', 'animated'],
                op: 'replace',
                value: true
            }, {
                path: ['args', 'duration'],
                op: 'replace',
                value: 0.4
            }]
        }, {
            id: 'asd',
            op: 'add',
            value: {
                functionId: 'somefunc',
                args: {
                    someValue: 'blah'
                }
            }
        }]);
    });

    describe('replace/add/auto branches', () => {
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

        it('replace branch distinguishes empty object->empty array', () => {
            const changes = generateMapPatch({ k: {} }, { k: [] }, replaceExplorer, objectPatchGenerator);
            expect(changes).toStrictEqual([ { id: 'k', op: 'replace', value: [] } ]);
        });

        it('replace branch distinguishes numeric-key object->array with equal entries', () => {
            const changes = generateMapPatch({ k: { 0: 'a', 1: 'b' } }, { k: ['a', 'b'] }, replaceExplorer, objectPatchGenerator);
            expect(changes).toStrictEqual([ { id: 'k', op: 'replace', value: ['a', 'b'] } ]);
        });

        it('equal null map values generate no ops in replace and auto branches', () => {
            expect(generateMapPatch({ k: null }, { k: null }, replaceExplorer, objectPatchGenerator)).toStrictEqual([]);
            expect(generateMapPatch({ k: null }, { k: null }, autoExplorer, objectPatchGenerator)).toStrictEqual([]);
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
    });

    describe('schema-gated deletes inside map-entry modifications', () => {
        it('gates normal field deletes inside map-entry modifications', () => {
            const schema = {
                patching: ['patch-map'],
                fields: {
                    k: { type: 'string', patching: ['replace'] }
                }
            };

            expect(generateMapPatch({ e: { k: 'v' } }, { e: {} }, new SchemaExplorer(schema, []), objectPatchGenerator)).toStrictEqual([]);
        });

        it('allows permitted field deletes inside map-entry modifications', () => {
            const schema = {
                patching: ['patch-map'],
                fields: {
                    k: { type: 'string', patching: ['replace', 'delete'] }
                }
            };

            expect(generateMapPatch({ e: { k: 'v' } }, { e: {} }, new SchemaExplorer(schema, []), objectPatchGenerator)).toStrictEqual([ {
                id: 'e',
                op: 'modify',
                changes: [ { path: ['k'], op: 'delete' } ]
            } ]);
        });
    });

    describe('replace value validation', () => {
        it('validates values in the map replace-first branch', () => {
            const schema = {
                patching: ['patch-map'],
                fields: {
                    k: { type: 'string', patching: ['replace'] }
                }
            };

            expect(generateMapPatch({ k: 'old' }, { k: 123 }, new SchemaExplorer(schema, []), objectPatchGenerator)).toStrictEqual([]);
        });

        it('validates values in the map whole-value fallback', () => {
            const schema = {
                patching: ['patch-map'],
                fields: {
                    k: {
                        type: 'object',
                        patching: ['modify', 'replace'],
                        fields: {
                            a: { type: 'number', patching: ['replace'] }
                        }
                    }
                }
            };

            const changes = generateMapPatch({ k: { a: 1 } }, { k: null }, new SchemaExplorer(schema, []), objectPatchGenerator);

            expect(changes.some(change => change.op === 'replace')).toBe(false);
        });
    });
});

describe('MapPatch.applyMapPatch', () => {
    it('should apply patch for maps', () => {
        const origin = {
            "qwe": {
                functionId: 'show',
                args: {
                    animated: true,
                    duration: 1.2
                }
            },
            "zxc": {
                functionId: 'somefunc',
                args: {
                    animated: false,
                    oldProperty: 'qwe'
                }
            }
        };
        const expectedModified = {
            "asd": {
                functionId: 'somefunc',
                args: {
                    someValue: 'blah'
                }
            },
            "zxc": {
                functionId: 'hide',
                args: {
                    animated: true,
                    duration: 0.4,
                }
            }
        };
        const patch = [{
            id: 'qwe',
            op: 'delete'
        }, {
            id: 'zxc',
            op: 'modify',
            changes: [{
                path: ['functionId'],
                op: 'replace',
                value: 'hide'
            }, {
                path: ['args', 'animated'],
                op: 'replace',
                value: true
            }, {
                path: ['args', 'oldProperty'],
                op: 'delete',
            }, {
                path: ['args', 'duration'],
                op: 'replace',
                value: 0.4
            }]
        }, {
            id: 'asd',
            op: 'add',
            value: {
                functionId: 'somefunc',
                args: {
                    someValue: 'blah'
                }
            }
        }];

        const realModified = applyMapPatch(origin, patch, anyMapExplorer, applyObjectPatch);
        expect(realModified).toStrictEqual(expectedModified);
    });

    it('clones added and replaced values', () => {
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

    describe('schema-gated deletes inside map-entry modifications (application)', () => {
        const rootSchema = fields => ({
            type: 'object',
            patching: ['modify'],
            fields
        });

        it('skips an unsupported field delete inside a map-entry modification', () => {
            const schema = rootSchema({
                props: {
                    type: 'map',
                    patching: ['patch-map'],
                    fields: {
                        k: { type: 'string', patching: ['replace'] }
                    }
                }
            });
            const origin = { props: { e: { k: 'v' } } };
            const patch = wirePatch([ {
                op: 'patch-map',
                path: ['props'],
                changes: [ {
                    id: 'e',
                    op: 'modify',
                    changes: [ { op: 'delete', path: ['k'] } ]
                } ]
            } ]);

            expect(applySchemePatchWithSchema(origin, patch, schema)).toStrictEqual(origin);
        });

        it('allows a permitted field delete inside a map-entry modification', () => {
            const schema = rootSchema({
                props: {
                    type: 'map',
                    patching: ['patch-map'],
                    fields: {
                        k: { type: 'string', patching: ['replace', 'delete'] }
                    }
                }
            });
            const origin = { props: { e: { k: 'v' } } };
            const patch = wirePatch([ {
                op: 'patch-map',
                path: ['props'],
                changes: [ {
                    id: 'e',
                    op: 'modify',
                    changes: [ { op: 'delete', path: ['k'] } ]
                } ]
            } ]);

            expect(applySchemePatchWithSchema(origin, patch, schema)).toStrictEqual({
                props: { e: {} }
            });
        });

        it('restarts auto ancestry at map-entry boundaries', () => {
            const schema = rootSchema({
                props: {
                    type: 'map',
                    patching: ['patch-map', 'auto'],
                    fields: {
                        k: { type: 'string', patching: ['patch-text'] }
                    }
                }
            });
            const origin = { props: { e: { k: 'v' } } };
            const patch = wirePatch([ {
                op: 'patch-map',
                path: ['props'],
                changes: [ {
                    id: 'e',
                    op: 'modify',
                    changes: [ { op: 'delete', path: ['k'] } ]
                } ]
            } ]);

            expect(applySchemePatchWithSchema(origin, patch, schema)).toStrictEqual(origin);
        });
    });
});
