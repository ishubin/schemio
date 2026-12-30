import expect from 'expect';
import { forEach } from '../../../src/ui/collections';
import { patchTestData } from '../../data/patch/patch-test-data';
import fs from 'fs-extra';
import { generateSchemePatch, applySchemePatch } from '../../../src/ui/scheme/patching/SchemePatch';

const roundTrip = (origin, modified) => {
    const patch = generateSchemePatch(origin, modified);
    return applySchemePatch(origin, patch);
};

describe('SchemePatch.generateSchemePatch', () => {
    forEach(patchTestData, testData => {
        it(`should recognize ${testData.name}`, () => {
            const patch = generateSchemePatch(testData.origin, testData.modified);
            expect(patch).toStrictEqual(testData.patch);
        });
    });

    it('should generate patch for frame_player shape', () => {
        const origin = JSON.parse(fs.readFileSync('test/data/patch/frame-player.origin.json'));
        const modified = JSON.parse(fs.readFileSync('test/data/patch/frame-player.modified.json'));
        const patch = generateSchemePatch(origin, modified);

        expect(patch).toStrictEqual( {
            version: "1",
            protocol: "schemio/patch",
            changes: [ {
                path: [ "items" ],
                op: "patch-id-array",
                changes: [ {
                    id: "TNrdJ9bqq",
                    op: "modify",
                    changes: [ {
                        path: [ "shapeProps", "animations" ],
                        op: "patch-id-array",
                        changes: [ {
                            id: "vewtw4",
                            op: "modify",
                            changes: [ {
                                path: [ "frames" ],
                                op: "patch-array",
                                patch: {
                                    replace: [ [ 1, { frame: 3, value: 0, kind: "linear" } ] ]
                                }
                            } ]
                        } ]
                    } ]
                } ]
            } ]
        });
    });

    it('it should ignore field changes for values that don\'t match type in schema', () => {
        const origin = {
            name: 'doc name',
            description: 'doc description',
            items: [{
                id: 'qwe',
                name: 'item qwe',
                shape: 'connector',
                shapeProps: {
                    strokeColor: 'rgba(255, 255, 255, 0.5)',
                    strokeSize: 12,
                    points: []
                },
            }, {
                id: 'zxc',
                shape: 'connector',
                shapeProps: {
                    points: []
                }
            }]
        };

        const modified = {
            name: 'doc name',
            description: 'doc description',
            items: [{
                id: 'qwe',
                name: 'item qwe modified',
                shape: 'connector',
                shapeProps: {
                    strokeColor: 45,
                    strokeSize: '14',
                    points: ['invalid point']
                }
            }, {
                id: 'zxc',
                shape: 'connector',
                shapeProps: {
                    points: [{id: 'p1', x: 1, y: 5}]
                }
            }]
        };

        const patch = generateSchemePatch(origin, modified);

        expect(patch).toStrictEqual({
            version: '1',
            protocol: 'schemio/patch',
            changes: [{
                path: ['items'],
                op: 'patch-id-array',
                changes: [{
                    id: 'qwe', op: 'modify',
                    changes: [{ path: ['name'], op: 'patch-text', patch: {delete: [], add: [[8, ' modified']]} }]
                }, {
                    id: 'zxc', op: 'modify',
                    changes: [{
                        path: ['shapeProps', 'points'],
                        op: 'patch-id-array',
                        changes: [{
                            id: 'p1', op: 'add',
                            value: {id: 'p1', x: 1, y: 5},
                            parentId: null,
                            sortOrder: 0
                        }]
                    }]
                }]
            }]
        });
    });

    it('it should generate patch even when all the ancestor fields are missing', () => {
        const origin = {
            name: 'doc name',
            description: 'doc description',
            items: [],
            scripts: {
                main: {
                    source: '',
                }
            }
        };

        const modified = {
            name: 'doc name',
            description: 'doc description',
            items: [],
            scripts: {
                main: {
                    source: ''
                },
                editor: {
                    source: 'log(1)'
                }
            }
        };

        const expectedPatch = {
            version: "1",
            protocol: "schemio/patch",
            changes: [ {
                op: "replace",
                path: [ "scripts", "editor" ],
                value: {
                    source: "log(1)"
                }
            } ]
        };

        const patch = generateSchemePatch(origin, modified);
        expect(patch).toStrictEqual(expectedPatch);
    });
});

describe('SchemePatch.applySchemePatch', () => {
    forEach(patchTestData, testData => {
        it(`should apply patch with ${testData.name}`, () => {
            const modifiedObject = applySchemePatch(testData.origin, testData.patch);
            expect(modifiedObject).toStrictEqual(testData.modified);
        });
    });

    it('it should add all the ancestor fields if they are missing', () => {
        const origin = {
            name: 'doc name',
            description: 'doc description',
            items: [],
            scripts: {
                main: {
                    source: '',
                }
            }
        };

        const expectedModified = {
            name: 'doc name',
            description: 'doc description',
            items: [],
            scripts: {
                main: {
                    source: ''
                },
                editor: {
                    source: 'log(1)'
                }
            }
        };

        const patch = {
            version: "1",
            protocol: "schemio/patch",
            changes: [ {
                op: "replace",
                path: [ "scripts", "editor" ],
                value: {
                    source: "log(1)"
                }
            } ]
        };

        const modified = applySchemePatch(origin, patch);

        expect(modified).toStrictEqual(expectedModified);
    });
});

describe('SchemePatch schema contract and silent drops', () => {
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
