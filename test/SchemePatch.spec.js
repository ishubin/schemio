import { generatePatchStatistic } from '../src/ui/scheme/patching/PatchStatistic';
import expect from 'expect';
import { forEach } from '../src/ui/collections';
import { patchTestData } from './data/patch/patch-test-data';
import fs from 'fs-extra';
import { getSchemioDocSchema } from '../src/ui/scheme/SchemioDocSchema';
import { generateSchemePatch, applySchemePatch } from '../src/ui/scheme/patching/SchemePatch';
import { arrayLCS, generateStringPatch, stringLCS, leastMutationsForArray, generateArrayPatch, applyStringPatch, applyArrayPatch } from '../src/ui/scheme/patching/LCSPatch';
import { generateMapPatch, applyMapPatch } from '../src/ui/scheme/patching/MapPatch';
import { generateObjectPatch, applyObjectPatch } from '../src/ui/scheme/patching/ObjectPatch';
import { SchemaExplorer } from '../src/ui/scheme/patching/SchemaExplorer';

/**
 * Helper for tests that need to call generateMapPatch directly.
 * The new signature requires a SchemaExplorer and a recursive object patch generator.
 */
function createObjectPatchGenerator() {
    return (origin, modified, explorer) => generateObjectPatch(origin, modified, explorer);
}


describe('SchemePatch.generateSchemePatch', () => {
    forEach(patchTestData, testData => {
        it(`should recognize ${testData.name}`, () => {
            const patch = generateSchemePatch(testData.origin, testData.modified);
            expect(patch).toStrictEqual(testData.patch);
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

})


describe('SchemePatch.generatePatchStatistic', () => {
    forEach(patchTestData, testData => {
        it(`should generate statistic for patch "${testData.name}"`, () => {
            const stat = generatePatchStatistic(testData.patch);
            expect(stat).toStrictEqual(testData.stats);
        });
    });
});

describe('SchemePatch.stringLCS', () => {
    it('should generate longest common subsequence for strings', () => {
        const lcs = stringLCS('Hello world!', 'Hi world ?');
        expect(lcs).toEqual(' world');
    });
});

describe('SchemePatch.arrayLCS', () => {
    it('should generate longest common subsequence for arrays', () => {
        const lcs = arrayLCS(
            ['should','generate','longest','common','subsequence','for','arrays'],
            ['it','should','generate','common','subsequence','string', 'arrays'],
            (a,b) => a === b
        );
        expect(lcs).toEqual(['should','generate','common','subsequence','arrays']);
    });
});

describe('SchemePatch.generateStringPatch', () => {
    it('should generate patch for string', () => {
        const patch = generateStringPatch('Hello world!', 'Hi my world ?');
        expect(patch).toStrictEqual({
            delete: [[0, 5], [11, 1]],
            add: [[0, 'Hi'], [3, 'my '], [11, ' ?']],
        });
    });
});

describe('SchemePatch.applyStringPatch', () => {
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
});


describe('SchemaPatch.generateArrayPatch', () => {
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

describe('SchemaPatch.applyArrayPatch', () => {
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
});



describe('SchemaPatch.generateMapPatch', () => {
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
        const patch = generateMapPatch(origin, modified, new SchemaExplorer(schema, []), createObjectPatchGenerator());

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


});


describe('generateObjectPatch', () => {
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
});


describe('SchemaPatch.applyMapPatch', () => {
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

        const mapExplorer = new SchemaExplorer({
            type: 'map',
            patching: ['patch-map'],
            fields: {
                '*': {type: 'any', patching: ['auto', 'delete']}
            }
        });
        const realModified = applyMapPatch(origin, patch, mapExplorer, applyObjectPatch);
        expect(realModified).toStrictEqual(expectedModified);
    });
});


describe('SchemioPatch.leastMutationsForArray', () => {
    it('generate most optimal array mutations for string arrays', () => {
        const originText = 'Hello  world';
        const modifiedText = 'Hi woorld!';
        const mutations = leastMutationsForArray(textToArray(originText), textToArray(modifiedText), (a, b) => a === b);
        expect(mutations).toStrictEqual([
            [1, 0], [2, 0], [3, 0], [4, 0],  [5, 1, 'i'], [9, 2, 'o'], [12, 2, '!']
        ]);
    });
});


describe('SchemioDocSchema', () => {
    it('should not have mismatching field schema for identical fields in different shapes', () => {
        const shapePropsConditions = getSchemioDocSchema().fields.items.fields.shapeProps.conditions;

        const fields = new Map();

        shapePropsConditions.forEach(condition => {
            if (!condition.on || condition.on === '*') {
                return;
            }
            forEach(condition.fields, (fieldSchema, fieldName) => {
                if (!fields.has(fieldName)) {
                    fields.set(fieldName, {
                        on: [condition.on],
                        schema: fieldSchema
                    });
                    return;
                }

                const entry = fields.get(fieldName);

                try {
                    expect(fieldSchema).toStrictEqual(entry.schema);
                }
                catch(err) {
                    throw new Error(`Mismatch in "${condition.on}" shape for "${fieldName}" field (${entry.on[0]})`, err);
                }
                entry.on.push(condition.on);
            });
        });
    });
});

/**
 *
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

describe('SchemePatch.generateObjectPatch with auto patching', () => {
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