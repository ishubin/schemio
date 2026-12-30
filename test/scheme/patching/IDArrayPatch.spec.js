import expect from 'expect';
import { generateSchemePatch, applySchemePatch, applySchemePatchWithSchema } from '../../../src/ui/scheme/patching/SchemePatch';
import { generateObjectPatch } from '../../../src/ui/scheme/patching/ObjectPatch';
import { SchemaExplorer } from '../../../src/ui/scheme/patching/SchemaExplorer';

const ids = (arr) => arr.map(id => ({ id }));

const roundTrip = (origin, modified) => {
    const patch = generateSchemePatch(origin, modified);
    return applySchemePatch(origin, patch);
};

const wirePatch = changes => ({
    version: '1',
    protocol: 'schemio/patch',
    changes
});

const patchItems = changes => wirePatch([ {
    op: 'patch-id-array',
    path: ['items'],
    changes
} ]);

const modifyItem = (id, changes) => patchItems([ {
    id,
    op: 'modify',
    changes
} ]);

describe('IDArrayPatch reorder operations', () => {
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

describe('IDArrayPatch mount/add sortOrder', () => {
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

describe('IDArrayPatch item deletion', () => {
    it('should optimize recursive items deletion', () => {
        // when user deletes parent item with multiple child items
        // the resulting patch changes should order deletion of items by deleting the lowest child first
        const origin = {
            name: 'some doc',
            description: 'some text',
            items: [{
                id: 'q1',
                childItems: [{
                    id: 'q1_1',
                    childItems: [{
                        id: 'q1_1_1'
                    }, {
                        id: 'q1_1_2'
                    }]
                }, {
                    id: 'q1_2'
                }]
            }, {
                id: 'q2'
            }]
        };

        const modified = {
            name: 'some doc',
            description: 'some text',
            items: [{
                id: 'q2'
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
                    id: 'q1_1', op: 'delete',
                }, {
                    id: 'q1_1_1', op: 'delete',
                }, {
                    id: 'q1_1_2', op: 'delete',
                }, {
                    id: 'q1_2', op: 'delete',
                }, {
                    id: 'q1', op: 'delete',
                }]
            }]
        });
    });
});

describe('IDArrayPatch item addition', () => {
    it('should flatten nested new items', () => {
        const origin = {
            name: 'some doc',
            description: 'some text',
            items: [{
                id: 'q1'
            }]
        };

        const modified = {
            name: 'some doc',
            description: 'some text',
            items: [{
                id: 'q1',
            }, {
                id: 'q2',
                childItems: [{
                    id: 'q2_1',
                    childItems: [{
                        id: 'q2_1_1'
                    }, {
                        id: 'q2_1_2'
                    }]
                }, {
                    id: 'q2_2'
                }]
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
                    id: 'q2', op: 'add', sortOrder: 1, parentId: null, value: {id: 'q2'},
                }, {
                    id: 'q2_1', op: 'add', sortOrder: 0, parentId: 'q2', value: {id: 'q2_1'}
                }, {
                    id: 'q2_1_1', op: 'add', sortOrder: 0, parentId: 'q2_1', value: {id: 'q2_1_1'}
                }, {
                    id: 'q2_1_2', op: 'add', sortOrder: 1, parentId: 'q2_1', value: {id: 'q2_1_2'}
                }, {
                    id: 'q2_2', op: 'add', sortOrder: 1, parentId: 'q2', value: {id: 'q2_2'}
                }]
            }]
        });
    });

    it('should not put "ignored" fields when adding new items', () => {
        const origin = {
            name: 'origin',
            items: []
        };

        const modified = {
            name: 'origin',
            items: [{
                id: 'qwe',
                name: 'qwe',
                meta: {parentId: null, collapsed: true},
                shape: 'rect',
                shapeProps: {
                    strokeColor: 'rgba(0,0,0,1.0)'
                },
                childItems: [{
                    id: 'asd',
                    name: 'asd',
                    meta: {
                        someDummyProperty: 'blah'
                    }
                }]
            }]
        };

        const patch = generateSchemePatch(origin, modified);

        expect(patch).toStrictEqual({
            version: "1",
            protocol: "schemio/patch",
            changes: [ {
                path: [
                    "items"
                ],
                op: "patch-id-array",
                changes: [ {
                    id: "qwe",
                    op: "add",
                    value: {
                        id: "qwe",
                        name: "qwe",
                        shape: "rect",
                        shapeProps: {
                            strokeColor: "rgba(0,0,0,1.0)"
                        }
                    },
                    parentId: null,
                    sortOrder: 0
                }, {
                    id: "asd",
                    op: "add",
                    value: {
                        id: "asd",
                        name: "asd"
                    },
                    parentId: "qwe",
                    sortOrder: 0
                }]
            }]
        });
    });

    it('should not add item with conflicting id', () => {
        const origin = {
            name: 'test doc',
            items: [{
                id: 'existing-item',
                name: 'existing'
            }]
        };

        const patch = {
            version: '1',
            protocol: 'schemio/patch',
            changes: [{
                path: ['items'],
                op: 'patch-id-array',
                changes: [{
                    id: 'existing-item',
                    op: 'add',
                    value: {
                        id: 'existing-item',
                        name: 'new item with same id'
                    },
                    parentId: null,
                    sortOrder: 0
                }]
            }]
        };

        const modifiedObject = applySchemePatch(origin, patch);
        expect(modifiedObject).toStrictEqual(origin);
    });

    it('should not add item with conflicting id even if the original item is a child of another item', () => {
        const origin = {
            name: 'test doc',
            items: [{
                id: 'root-item',
                name: 'root item',
                childItems: [{
                    id: 'existing-item',
                    name: 'existing-item'
                }]
            }]
        };

        const patch = {
            version: '1',
            protocol: 'schemio/patch',
            changes: [{
                path: ['items'],
                op: 'patch-id-array',
                changes: [{
                    id: 'existing-item',
                    op: 'add',
                    value: {
                        id: 'existing-item',
                        name: 'new item with same id'
                    },
                    parentId: null,
                    sortOrder: 0
                }]
            }]
        };

        const modifiedObject = applySchemePatch(origin, patch);
        expect(modifiedObject).toStrictEqual(origin);
    });
});

describe('IDArrayPatch structural childrenField', () => {
    it('always skips a direct wire delete of structural childItems', () => {
        const origin = {
            name: 'x',
            items: [ {
                id: 'p',
                childItems: [ { id: 'c' } ]
            } ]
        };
        const patch = modifyItem('p', [
            { op: 'delete', path: ['childItems'] }
        ]);

        expect(applySchemePatch(origin, patch)).toStrictEqual(origin);
    });

    it('removes childItems after an item delete leaves it empty', () => {
        const origin = {
            name: 'x',
            items: [ {
                id: 'p',
                childItems: [ { id: 'c' } ]
            } ]
        };
        const patch = patchItems([ { id: 'c', op: 'delete' } ]);

        expect(applySchemePatch(origin, patch)).toStrictEqual({
            name: 'x',
            items: [ { id: 'p' } ]
        });
    });

    it('preserves childItems when an item delete leaves it non-empty', () => {
        const origin = {
            name: 'x',
            items: [ {
                id: 'p',
                childItems: [ { id: 'c1' }, { id: 'c2' } ]
            } ]
        };
        const patch = patchItems([ { id: 'c1', op: 'delete' } ]);

        expect(applySchemePatch(origin, patch)).toStrictEqual({
            name: 'x',
            items: [ {
                id: 'p',
                childItems: [ { id: 'c2' } ]
            } ]
        });
    });

    it('remounts a last child after cleaning the source structural key', () => {
        const origin = {
            name: 'x',
            items: [
                { id: 'p', childItems: [ { id: 'c' } ] },
                { id: 'q' }
            ]
        };
        const patch = patchItems([ {
            id: 'c',
            op: 'mount',
            parentId: 'q',
            sortOrder: 0
        } ]);

        expect(applySchemePatch(origin, patch)).toStrictEqual({
            name: 'x',
            items: [
                { id: 'p' },
                { id: 'q', childItems: [ { id: 'c' } ] }
            ]
        });
    });

    it('does not emit a direct wire delete for structural childItems', () => {
        const origin   = { name: 'x', items: [ { id: 'i1', childItems: [] } ] };
        const modified = { name: 'x', items: [ { id: 'i1' } ] };

        const patch = generateSchemePatch(origin, modified);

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

    it('structural childrenField removal does not generate a wire delete', () => {
        const origin   = { name: 'x', items: [ { id: 'i1', childItems: [] } ] };
        const modified = { name: 'x', items: [ { id: 'i1' } ] };
        const patch = generateSchemePatch(origin, modified);
        // childrenField is structural — never appears in the patch.
        // It is only affected by add/delete/mount ops on items.
        expect(JSON.stringify(patch.changes).includes('childItems')).toBe(false);
    });

    describe('custom schemas', () => {
        const rootSchema = fields => ({
            type: 'object',
            patching: ['modify'],
            fields
        });

        it('skips structural childItems even with explicit delete permission', () => {
            const schema = rootSchema({
                items: {
                    type: 'array',
                    of: 'object',
                    patching: ['patch-id-array'],
                    childrenField: 'childItems',
                    fields: {
                        id: { type: 'string' },
                        childItems: { type: 'array', patching: ['delete'] }
                    }
                }
            });
            const origin = {
                items: [ {
                    id: 'p',
                    childItems: [ { id: 'c' } ]
                } ]
            };
            const patch = modifyItem('p', [
                { op: 'delete', path: ['childItems'] }
            ]);

            expect(applySchemePatchWithSchema(origin, patch, schema)).toStrictEqual(origin);
        });

        it('uses the schema childrenField name during internal cleanup', () => {
            const schema = rootSchema({
                items: {
                    type: 'array',
                    of: 'object',
                    patching: ['patch-id-array'],
                    childrenField: 'nodes',
                    fields: {
                        id: { type: 'string' }
                    }
                }
            });
            const origin = {
                items: [ {
                    id: 'p',
                    nodes: [ { id: 'c' } ]
                } ]
            };
            const patch = patchItems([ { id: 'c', op: 'delete' } ]);

            expect(applySchemePatchWithSchema(origin, patch, schema)).toStrictEqual({
                items: [ { id: 'p' } ]
            });
        });

        it('preserves auto ancestry through id-array item application', () => {
            const schema = rootSchema({
                items: {
                    type: 'array',
                    of: 'object',
                    patching: ['patch-id-array', 'auto'],
                    childrenField: 'childItems',
                    fields: {
                        id: { type: 'string' },
                        name: { type: 'string', patching: ['patch-text'] }
                    }
                }
            });
            const origin = { items: [ { id: 'i1', name: 'n' } ] };
            const patch = modifyItem('i1', [
                { op: 'delete', path: ['name'] }
            ]);

            expect(applySchemePatchWithSchema(origin, patch, schema)).toStrictEqual({
                items: [ { id: 'i1' } ]
            });
        });

        it('preserves auto ancestry through id-array item generation', () => {
            const schema = {
                type: 'object',
                patching: ['modify'],
                fields: {
                    items: {
                        type: 'array',
                        of: 'object',
                        patching: ['patch-id-array', 'auto'],
                        childrenField: 'childItems',
                        fields: {
                            id: { type: 'string' },
                            name: { type: 'string', patching: ['patch-text'] }
                        }
                    }
                }
            };

            expect(generateObjectPatch(
                { items: [ { id: 'i1', name: 'n' } ] },
                { items: [ { id: 'i1' } ] },
                new SchemaExplorer(schema, [])
            )).toStrictEqual([ {
                path: ['items'],
                op: 'patch-id-array',
                changes: [ {
                    id: 'i1',
                    op: 'modify',
                    changes: [ { path: ['name'], op: 'delete' } ]
                } ]
            } ]);
        });
    });
});

describe('IDArrayPatch origin healing', () => {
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

    it('heals a null id-array origin to an empty array', () => {
        const origin = { name: 'x', items: null };
        const modified = { name: 'x', items: [] };
        expect(roundTrip(origin, modified)).toStrictEqual(modified);
    });
});
