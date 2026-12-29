import expect from 'expect';
import { forEach } from '../../src/ui/collections';
import { getSchemioDocSchema } from '../../src/ui/scheme/SchemioDocSchema';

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
