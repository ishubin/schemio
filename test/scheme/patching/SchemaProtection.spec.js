import expect from 'expect';
import utils from '../../../src/ui/utils';
import { generateSchemePatch, applySchemePatch, applySchemePatchWithSchema } from '../../../src/ui/scheme/patching/SchemePatch';
import { generateObjectPatch } from '../../../src/ui/scheme/patching/ObjectPatch';
import { SchemaExplorer } from '../../../src/ui/scheme/patching/SchemaExplorer';

const wirePatch = changes => ({
    version: '1',
    protocol: 'schemio/patch',
    changes
});

const roundTrip = (origin, modified) => {
    const patch = generateSchemePatch(origin, modified);
    return applySchemePatch(origin, patch);
};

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

describe('field removal follows schema and conditional context', () => {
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

describe('unschema\'d fields are not patched', () => {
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
});

describe('schema-gated deletes — application', () => {
    it('skips an unsupported doc-field delete and applies later changes', () => {
        const origin = { name: 'x', description: 'd', items: [] };
        const patch = wirePatch([
            { op: 'delete', path: ['description'] },
            { op: 'replace', path: ['name'], value: 'y' }
        ]);

        expect(applySchemePatch(origin, patch)).toStrictEqual({
            name: 'y',
            description: 'd',
            items: []
        });
    });

    it('skips an unsupported item-field delete', () => {
        const origin = { name: 'x', items: [ { id: 'i1', name: 'n' } ] };
        const patch = modifyItem('i1', [
            { op: 'delete', path: ['name'] }
        ]);

        expect(applySchemePatch(origin, patch)).toStrictEqual(origin);
    });

    it('skips a delete whose field schema cannot be resolved', () => {
        const origin = { name: 'x', rogue: 'keep', items: [] };
        const patch = wirePatch([
            { op: 'delete', path: ['rogue'] }
        ]);

        expect(applySchemePatch(origin, patch)).toStrictEqual(origin);
    });

    it('still applies a delete with explicit schema permission', () => {
        const origin = {
            name: 'x',
            items: [ {
                id: 'i1',
                args: { templateArgs: { maxVal: 100 } }
            } ]
        };
        const patch = modifyItem('i1', [
            { op: 'delete', path: ['args', 'templateArgs'] }
        ]);

        expect(applySchemePatch(origin, patch)).toStrictEqual({
            name: 'x',
            items: [ { id: 'i1', args: {} } ]
        });
    });

    describe('custom schemas', () => {
        const rootSchema = fields => ({
            type: 'object',
            patching: ['modify'],
            fields
        });

        it('skips an unsupported nested delete and applies later changes', () => {
            const schema = rootSchema({
                name: { type: 'string', patching: ['replace'] },
                style: {
                    type: 'object',
                    patching: ['modify'],
                    fields: {
                        backgroundColor: { type: 'string', patching: ['replace'] }
                    }
                }
            });
            const origin = { name: 'old', style: { backgroundColor: 'old' } };
            const patch = wirePatch([
                { op: 'delete', path: ['style', 'backgroundColor'] },
                { op: 'replace', path: ['name'], value: 'new' }
            ]);

            expect(applySchemePatchWithSchema(origin, patch, schema)).toStrictEqual({
                name: 'new',
                style: { backgroundColor: 'old' }
            });
        });

        it('allows a named child delete through auto ancestry', () => {
            const schema = rootSchema({
                details: {
                    type: 'object',
                    patching: ['auto'],
                    fields: {
                        note: { type: 'string', patching: ['patch-text'] }
                    }
                }
            });
            const origin = { details: { note: 'n' } };
            const patch = wirePatch([
                { op: 'delete', path: ['details', 'note'] }
            ]);

            expect(applySchemePatchWithSchema(origin, patch, schema)).toStrictEqual({
                details: {}
            });
        });

        it('allows a dynamic child delete through auto ancestry', () => {
            const schema = rootSchema({
                details: {
                    type: 'object',
                    patching: ['auto'],
                    fields: {
                        note: { type: 'string', patching: ['patch-text'] }
                    }
                }
            });
            const origin = { details: { extra: 'x' } };
            const patch = wirePatch([
                { op: 'delete', path: ['details', 'extra'] }
            ]);

            expect(applySchemePatchWithSchema(origin, patch, schema)).toStrictEqual({
                details: {}
            });
        });

        it('resolves conditional delete permission before a discriminator change', () => {
            const schema = rootSchema({
                shape: { type: 'string', patching: ['replace'] },
                shapeProps: {
                    type: 'conditional',
                    conditionalParentField: 'shape',
                    conditions: [ {
                        on: 'rect',
                        type: 'object',
                        patching: ['modify', 'delete'],
                        fields: {
                            fill: { type: 'string', patching: ['replace', 'delete'] }
                        }
                    }, {
                        on: 'round',
                        type: 'object',
                        patching: ['modify', 'delete'],
                        fields: {
                            fill: { type: 'string', patching: ['replace'] }
                        }
                    } ]
                }
            });
            const origin = { shape: 'rect', shapeProps: { fill: 'red' } };
            const patch = wirePatch([
                { op: 'delete', path: ['shapeProps', 'fill'] },
                { op: 'replace', path: ['shape'], value: 'round' }
            ]);

            expect(applySchemePatchWithSchema(origin, patch, schema)).toStrictEqual({
                shape: 'round',
                shapeProps: {}
            });
        });

        it('resolves conditional delete permission after a discriminator change', () => {
            const schema = rootSchema({
                shape: { type: 'string', patching: ['replace'] },
                shapeProps: {
                    type: 'conditional',
                    conditionalParentField: 'shape',
                    conditions: [ {
                        on: 'rect',
                        type: 'object',
                        patching: ['modify', 'delete'],
                        fields: {
                            fill: { type: 'string', patching: ['replace', 'delete'] }
                        }
                    }, {
                        on: 'round',
                        type: 'object',
                        patching: ['modify', 'delete'],
                        fields: {
                            fill: { type: 'string', patching: ['replace'] }
                        }
                    } ]
                }
            });
            const origin = { shape: 'rect', shapeProps: { fill: 'red' } };
            const patch = wirePatch([
                { op: 'replace', path: ['shape'], value: 'round' },
                { op: 'delete', path: ['shapeProps', 'fill'] }
            ]);

            expect(applySchemePatchWithSchema(origin, patch, schema)).toStrictEqual({
                shape: 'round',
                shapeProps: { fill: 'red' }
            });
        });
    });
});

describe('schema-gated deletes — generation', () => {
    it('does not emit an unsupported doc-field delete', () => {
        const origin = { name: 'x', description: 'd', items: [] };
        const modified = { name: 'x', items: [] };

        expect(generateSchemePatch(origin, modified).changes).toStrictEqual([]);
    });

    it('does not emit an unsupported item-field delete', () => {
        const origin = { name: 'x', items: [ { id: 'i1', name: 'n' } ] };
        const modified = { name: 'x', items: [ { id: 'i1' } ] };

        expect(generateSchemePatch(origin, modified).changes).toStrictEqual([]);
    });

    it('still emits a delete with explicit schema permission', () => {
        const schema = {
            type: 'object',
            patching: ['modify'],
            fields: {
                description: { type: 'string', patching: ['patch-text', 'delete'] }
            }
        };

        expect(generateObjectPatch({ description: 'd' }, {}, new SchemaExplorer(schema, []))).toStrictEqual([
            { path: ['description'], op: 'delete' }
        ]);
    });

    it('still emits nested deletes under auto patching', () => {
        const schema = {
            type: 'object',
            patching: ['modify'],
            fields: {
                details: { type: 'object', patching: ['auto'] }
            }
        };

        expect(generateObjectPatch(
            { details: { note: 'n' } },
            { details: {} },
            new SchemaExplorer(schema, [])
        )).toStrictEqual([ {
            path: ['details'],
            op: 'modify',
            changes: [ { path: ['note'], op: 'delete' } ]
        } ]);
    });

    it('gates wildcard-covered deletes on the wildcard schema', () => {
        const schema = {
            type: 'object',
            patching: ['modify'],
            fields: {
                '*': { type: 'any', patching: ['replace'] }
            }
        };

        expect(generateObjectPatch({ k: 1 }, {}, new SchemaExplorer(schema, []))).toStrictEqual([]);
    });

    it('gates named fields without a patching list', () => {
        const schema = {
            type: 'object',
            patching: ['modify'],
            fields: {
                k: { type: 'string' }
            }
        };

        expect(generateObjectPatch({ k: 'v' }, {}, new SchemaExplorer(schema, []))).toStrictEqual([]);
    });

    it('uses the origin condition to deny a conditional delete', () => {
        const schema = {
            type: 'object',
            patching: ['modify'],
            fields: {
                shape: { type: 'string', patching: ['replace'] },
                shapeProps: {
                    type: 'conditional',
                    conditionalParentField: 'shape',
                    conditions: [ {
                        on: 'rect',
                        type: 'object',
                        patching: ['modify'],
                        fields: {}
                    }, {
                        on: 'round',
                        type: 'object',
                        patching: ['modify', 'delete'],
                        fields: {}
                    } ]
                }
            }
        };

        expect(generateObjectPatch(
            { shape: 'rect', shapeProps: { fill: 'red' } },
            { shape: 'rect' },
            new SchemaExplorer(schema, [])
        )).toStrictEqual([]);
    });

    it('uses the origin condition to allow a conditional delete', () => {
        const schema = {
            type: 'object',
            patching: ['modify'],
            fields: {
                shape: { type: 'string', patching: ['replace'] },
                shapeProps: {
                    type: 'conditional',
                    conditionalParentField: 'shape',
                    conditions: [ {
                        on: 'rect',
                        type: 'object',
                        patching: ['modify'],
                        fields: {}
                    }, {
                        on: 'round',
                        type: 'object',
                        patching: ['modify', 'delete'],
                        fields: {}
                    } ]
                }
            }
        };

        expect(generateObjectPatch(
            { shape: 'round', shapeProps: { fill: 'red' } },
            { shape: 'round' },
            new SchemaExplorer(schema, [])
        )).toStrictEqual([
            { op: 'delete', path: ['shapeProps'] }
        ]);
    });

    it('emits conditional deletes when the origin condition is unresolved', () => {
        // Option B (see internal-docs/PatchingDecisionUnresolvedConditionalDeletes.md):
        // when the origin's discriminator doesn't resolve to any
        // condition (e.g. deprecated shape/effect), deletes are
        // still emitted so stale properties are cleaned up on the
        // server. The application preflight trusts the generator
        // for these unresolvable-conditional deletes.
        const schema = {
            type: 'object',
            patching: ['modify'],
            fields: {
                kind: { type: 'string', patching: ['replace'] },
                props: {
                    type: 'conditional',
                    conditionalParentField: 'kind',
                    conditions: [ {
                        on: 'new',
                        type: 'object',
                        patching: ['modify', 'delete'],
                        fields: {
                            legacy: { type: 'number', patching: ['replace', 'delete'] },
                            fresh: { type: 'number', patching: ['replace', 'delete'] }
                        }
                    } ]
                }
            }
        };

        expect(generateObjectPatch(
            { kind: 'old', props: { legacy: 1 } },
            { kind: 'new', props: { fresh: 2 } },
            new SchemaExplorer(schema, [])
        )).toStrictEqual([
            { path: ['props', 'legacy'], op: 'delete' },
            { path: ['kind'], op: 'replace', value: 'new' },
            { path: ['props', 'fresh'], op: 'replace', value: 2 }
        ]);
    });

    it('emits permitted conditional deletes before the discriminator change', () => {
        const schema = {
            type: 'object',
            patching: ['modify'],
            fields: {
                kind: { type: 'string', patching: ['replace'] },
                props: {
                    type: 'conditional',
                    conditionalParentField: 'kind',
                    conditions: [ {
                        on: 'old',
                        type: 'object',
                        patching: ['modify', 'delete'],
                        fields: {
                            legacy: { type: 'number', patching: ['replace', 'delete'] }
                        }
                    }, {
                        on: 'new',
                        type: 'object',
                        patching: ['modify', 'delete'],
                        fields: {
                            legacy: { type: 'number', patching: ['replace', 'delete'] },
                            fresh: { type: 'number', patching: ['replace', 'delete'] }
                        }
                    } ]
                }
            }
        };
        const origin = { kind: 'old', props: { legacy: 1 } };
        const modified = { kind: 'new', props: { fresh: 2 } };

        const changes = generateObjectPatch(origin, modified, new SchemaExplorer(schema, []));

        expect(changes).toStrictEqual([
            { path: ['props', 'legacy'], op: 'delete' },
            { path: ['kind'], op: 'replace', value: 'new' },
            { path: ['props', 'fresh'], op: 'replace', value: 2 }
        ]);
        expect(applySchemePatchWithSchema(origin, wirePatch(changes), schema)).toStrictEqual(modified);
    });

    it('orders nested conditional deletes before the discriminator change', () => {
        const schema = {
            type: 'object',
            patching: ['modify'],
            fields: {
                config: {
                    type: 'object',
                    patching: ['modify'],
                    fields: {
                        kind: { type: 'string', patching: ['replace'] },
                        props: {
                            type: 'conditional',
                            conditionalParentField: 'kind',
                            conditions: [ {
                                on: 'old',
                                type: 'object',
                                patching: ['modify', 'delete'],
                                fields: {
                                    legacy: { type: 'number', patching: ['replace', 'delete'] }
                                }
                            }, {
                                on: 'new',
                                type: 'object',
                                patching: ['modify', 'delete'],
                                fields: {
                                    legacy: { type: 'number', patching: ['replace'] },
                                    fresh: { type: 'number', patching: ['replace', 'delete'] }
                                }
                            } ]
                        }
                    }
                }
            }
        };
        const origin = { config: { kind: 'old', props: { legacy: 1 } } };
        const modified = { config: { kind: 'new', props: { fresh: 2 } } };

        const changes = generateObjectPatch(origin, modified, new SchemaExplorer(schema, []));

        expect(changes).toStrictEqual([
            { path: ['config', 'props', 'legacy'], op: 'delete' },
            { path: ['config', 'kind'], op: 'replace', value: 'new' },
            { path: ['config', 'props', 'fresh'], op: 'replace', value: 2 }
        ]);
        expect(applySchemePatchWithSchema(origin, wirePatch(changes), schema)).toStrictEqual(modified);
    });
});

describe('unsupported and invalid replaces — application', () => {
    it('skips an unsupported replace and applies later changes', () => {
        const origin = { name: 'old', items: [] };
        const patch = wirePatch([
            {
                op: 'replace',
                path: ['style'],
                value: { backgroundColor: '#fff' }
            },
            { op: 'replace', path: ['name'], value: 'new' }
        ]);

        expect(applySchemePatch(origin, patch)).toStrictEqual({
            name: 'new',
            items: []
        });
    });

    it('skips an invalid nested replace without healing its missing parent', () => {
        const origin = { name: 'old', items: [] };
        const patch = wirePatch([
            { op: 'replace', path: ['style', 'backgroundColor'], value: 123 },
            { op: 'replace', path: ['name'], value: 'new' }
        ]);

        expect(applySchemePatch(origin, patch)).toStrictEqual({
            name: 'new',
            items: []
        });
    });

    it('skips a null replace on a concrete field', () => {
        const origin = { name: 'x', items: [] };
        const patch = wirePatch([
            { op: 'replace', path: ['name'], value: null }
        ]);

        expect(applySchemePatch(origin, patch)).toStrictEqual(origin);
    });

    it('still writes a null replace on an auto-patched field', () => {
        const origin = {
            name: 'x',
            items: [ { id: 'i1', args: { k: 'v' } } ]
        };
        const patch = wirePatch([ {
            op: 'patch-id-array',
            path: ['items'],
            changes: [ {
                id: 'i1',
                op: 'modify',
                changes: [
                    { op: 'replace', path: ['args', 'k'], value: null }
                ]
            } ]
        } ]);

        expect(applySchemePatch(origin, patch)).toStrictEqual({
            name: 'x',
            items: [ { id: 'i1', args: { k: null } } ]
        });
    });

    it('still writes a null replace on an any-type replace field', () => {
        const origin = {
            name: 'x',
            items: [ {
                id: 'i1',
                functions: [ {
                    id: 'f1',
                    args: [ {
                        id: 'a1',
                        name: 'arg',
                        type: 'string',
                        value: 'v'
                    } ]
                } ]
            } ]
        };
        const modified = utils.clone(origin);
        modified.items[0].functions[0].args[0].value = null;
        const patch = generateSchemePatch(origin, modified);

        expect(applySchemePatch(origin, patch)).toStrictEqual(modified);
    });

    it('still heals a null intermediate for a valid nested replace', () => {
        const origin = { name: 'x', style: null, items: [] };
        const patch = wirePatch([
            { op: 'replace', path: ['style', 'backgroundColor'], value: '#fff' }
        ]);

        expect(applySchemePatch(origin, patch)).toStrictEqual({
            name: 'x',
            style: { backgroundColor: '#fff' },
            items: []
        });
    });
});

describe('unsupported and invalid replaces — generation', () => {
    it('does not emit a null replace for a concrete field', () => {
        const schema = {
            type: 'object',
            patching: ['modify'],
            fields: {
                value: { type: 'string', patching: ['replace'] }
            }
        };

        expect(generateObjectPatch(
            { value: 'x' },
            { value: null },
            new SchemaExplorer(schema, [])
        )).toStrictEqual([]);
    });
});
