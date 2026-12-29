import expect from 'expect';
import { generateObjectPatch, applyObjectPatch } from '../../../src/ui/scheme/patching/ObjectPatch';
import { generateSchemePatch, applySchemePatch } from '../../../src/ui/scheme/patching/SchemePatch';
import { SchemaExplorer } from '../../../src/ui/scheme/patching/SchemaExplorer';

const roundTrip = (origin, modified) => {
    const patch = generateSchemePatch(origin, modified);
    return applySchemePatch(origin, patch);
};

describe('ObjectPatch.generateObjectPatch', () => {
    it('should generate patch for "args" object from slider template', () => {
        const schema = {type: 'object', patching: ['modify'], fields: {
            '*': {type: 'any', patching: ['replace', 'delete']},
            templateArgs: {type: 'object', patching: ['modify', 'delete'], fields: {
                '*': {type: 'any', patching: ['replace', 'delete']}
            }}
        }};

        const origin = {
            highPos: { x: 13.5, y: 13.5 },
            isVertical: true,
            lowPos: { x: 13.5, y: 220.5 },
            maxVal: 100,
            templateArgs: {
                background: { color: "rgba(216, 222, 227, 1)", type: "solid" },
                initVal: 30,
                knobFill: {
                    color: "rgba(93, 169, 247, 1)",
                    gradient: {
                        colors: [
                            { c: "rgba(93, 169, 247, 1)", p: 0 },
                            { c: "rgba(59, 135, 212, 1)", p: 100 }
                        ],
                        direction: 0,
                        type: "linear"
                    },
                    type: "gradient"
                },
                knobStrokeColor: "rgba(86, 149, 218, 1)",
                knobStrokeSize: 3,
                maxVal: 100,
                minVal: 0,
                strokeColor: "#B7C1C7",
                strokeSize: 1
            },
            templateRef: "/assets/templates/ui/slider.json",
            templated: true,
            templatedId: "root",
            value: 50
        };

        const modified = {
            isVertical: true,
            lowPos: { x: 13.5, y: 120.5 },
            highPos: { x: 13.5, y: 13.5 },
            minVal: 0,
            value: 39,
            templatedId: "root",
            templated: true,
            templateRef: "/assets/templates/ui/slider.json",
            templateArgs: {
                maxVal: 100,
                minVal: 0,
                initVal: 39,
                background: { color: "rgba(0, 0, 227, 1)", type: "solid" },
                strokeColor: "#B7C1C7",
                strokeSize: 1,
                knobFill: {
                    color: "rgba(93, 169, 247, 1)",
                    gradient: {
                        colors: [
                            { c: "rgba(93, 169, 247, 1)", p: 0 },
                            { c: "rgba(59, 135, 212, 1)", p: 100 }
                        ],
                        direction: 0,
                        type: "linear"
                    },
                    type: "gradient"
                },
                knobStrokeColor: "rgba(86, 149, 218, 1)",
                knobStrokeSize: 3
            }
        };

        const patch = generateObjectPatch(origin, modified, new SchemaExplorer(schema, []));

        expect(patch).toStrictEqual([
            { op: 'delete', path: [ 'maxVal' ] },
            {
                path: [ 'templateArgs', 'background' ],
                op: 'replace',
                value: { color: 'rgba(0, 0, 227, 1)', type: 'solid' }
            },
            { path: [ 'templateArgs', 'initVal' ], op: 'replace', value: 39 },
            { path: [ 'lowPos' ], op: 'replace', value: { x: 13.5, y: 120.5 } },
            { path: [ 'value' ], op: 'replace', value: 39 },
            { path: [ 'minVal' ], op: 'replace', value: 0 }
        ]);
    });

    it('does not conflate numeric-key objects and arrays', () => {
        const explorer = new SchemaExplorer({
            type: 'object',
            patching: ['modify'],
            fields: { value: { type: 'any', patching: ['replace'] } }
        }, []);
        const changes = generateObjectPatch({ value: { 0: 'a' } }, { value: ['a'] }, explorer);
        expect(changes).toStrictEqual([ { path: ['value'], op: 'replace', value: ['a'] } ]);
    });
});

describe('ObjectPatch.generateObjectPatch with auto patching', () => {
    const autoSchema = {
        type: 'object',
        patching: ['modify'],
        fields: {
            '*': {type: 'any', patching: ['auto']}
        }
    };

    it('should use patch-text for string vs string', () => {
        const origin = {
            name: 'Hello world',
            description: 'Some text'
        };
        const modified = {
            name: 'Hello there',
            description: 'Some text'
        };

        const patch = generateObjectPatch(origin, modified, new SchemaExplorer(autoSchema, []));

        expect(patch).toStrictEqual([{
            path: ['name'],
            op: 'patch-text',
            patch: {delete: [[6, 5]], add: [[6, 'there']]}
        }]);
    });

    it('should use replace for string vs number', () => {
        const origin = {
            value: '123'
        };
        const modified = {
            value: 123
        };

        const patch = generateObjectPatch(origin, modified, new SchemaExplorer(autoSchema, []));

        expect(patch).toStrictEqual([{
            path: ['value'],
            op: 'replace',
            value: 123
        }]);
    });

    it('should use replace for number vs string', () => {
        const origin = {
            value: 456
        };
        const modified = {
            value: '456'
        };

        const patch = generateObjectPatch(origin, modified, new SchemaExplorer(autoSchema, []));

        expect(patch).toStrictEqual([{
            path: ['value'],
            op: 'replace',
            value: '456'
        }]);
    });

    it('should use modify for nested objects', () => {
        const origin = {
            config: {
                width: 100,
                height: 200
            }
        };
        const modified = {
            config: {
                width: 150,
                height: 200
            }
        };

        const patch = generateObjectPatch(origin, modified, new SchemaExplorer(autoSchema, []));

        expect(patch).toStrictEqual([{
            path: ['config'],
            op: 'modify',
            changes: [{
                path: ['width'],
                op: 'replace',
                value: 150
            }]
        }]);
    });

    it('should use patch-array for arrays', () => {
        const origin = {
            items: [1, 2, 3]
        };
        const modified = {
            items: [1, 4, 3]
        };

        const patch = generateObjectPatch(origin, modified, new SchemaExplorer(autoSchema, []));

        expect(patch).toStrictEqual([{
            path: ['items'],
            op: 'patch-array',
            patch: {
                replace: [[1, 4]]
            }
        }]);
    });

    it('should use replace for boolean changes', () => {
        const origin = {
            enabled: false
        };
        const modified = {
            enabled: true
        };

        const patch = generateObjectPatch(origin, modified, new SchemaExplorer(autoSchema, []));

        expect(patch).toStrictEqual([{
            path: ['enabled'],
            op: 'replace',
            value: true
        }]);
    });

    it('should use delete for removed fields', () => {
        const origin = {
            name: 'test',
            value: 123
        };
        const modified = {
            name: 'test'
        };

        const patch = generateObjectPatch(origin, modified, new SchemaExplorer(autoSchema, []));

        expect(patch).toStrictEqual([{
            path: ['value'],
            op: 'delete'
        }]);
    });

    it('should use replace for added fields', () => {
        const origin = {
            name: 'test'
        };
        const modified = {
            name: 'test',
            value: 123
        };

        const patch = generateObjectPatch(origin, modified, new SchemaExplorer(autoSchema, []));

        expect(patch).toStrictEqual([{
            path: ['value'],
            op: 'replace',
            value: 123
        }]);
    });

    it('should handle null vs value', () => {
        const origin = {
            value: null
        };
        const modified = {
            value: 'some string'
        };

        const patch = generateObjectPatch(origin, modified, new SchemaExplorer(autoSchema, []));

        expect(patch).toStrictEqual([{
            path: ['value'],
            op: 'replace',
            value: 'some string'
        }]);
    });

    it('should handle value vs null', () => {
        const origin = {
            value: 'some string'
        };
        const modified = {
            value: null
        };

        const patch = generateObjectPatch(origin, modified, new SchemaExplorer(autoSchema, []));

        expect(patch).toStrictEqual([{
            path: ['value'],
            op: 'replace',
            value: null
        }]);
    });

    it('should handle deeply nested objects with patch-text for strings', () => {
        const origin = {
            level1: {
                level2: {
                    text: 'Hello world'
                }
            }
        };
        const modified = {
            level1: {
                level2: {
                    text: 'Hello there'
                }
            }
        };

        const patch = generateObjectPatch(origin, modified, new SchemaExplorer(autoSchema, []));

        expect(patch).toStrictEqual([{
            path: ['level1'],
            op: 'modify',
            changes: [{
                path: ['level2'],
                op: 'modify',
                changes: [{
                    path: ['text'],
                    op: 'patch-text',
                    patch: {delete: [[6, 5]], add: [[6, 'there']]}
                }]
            }]
        }]);
    });

    it('should handle mixed types in nested objects', () => {
        const origin = {
            config: {
                name: 'Old name',
                count: 10,
                enabled: false
            }
        };
        const modified = {
            config: {
                name: 'New name',
                count: 20,
                enabled: true
            }
        };

        const patch = generateObjectPatch(origin, modified, new SchemaExplorer(autoSchema, []));

        expect(patch).toStrictEqual([{
            path: ['config'],
            op: 'modify',
            changes: [
                {
                    path: ['name'],
                    op: 'patch-text',
                    patch: {delete: [[0, 3]], add: [[0, 'New']]}
                },
                {
                    path: ['count'],
                    op: 'replace',
                    value: 20
                },
                {
                    path: ['enabled'],
                    op: 'replace',
                    value: true
                }
            ]
        }]);
    });

    it('should not generate patch for unchanged values', () => {
        const origin = {
            name: 'test',
            value: 123
        };
        const modified = {
            name: 'test',
            value: 123
        };

        const patch = generateObjectPatch(origin, modified, new SchemaExplorer(autoSchema, []));

        expect(patch).toStrictEqual([]);
    });
});

describe('ObjectPatch auto-patched type changes (round-trip)', () => {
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

describe('ObjectPatch null values in auto and any/replace fields', () => {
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
