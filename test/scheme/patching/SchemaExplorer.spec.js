import expect from 'expect';
import { fieldTypeMatchesSchema } from '../../../src/ui/scheme/SchemioDocSchema';

describe('SchemaExplorer.fieldTypeMatchesSchema', () => {
    it('rejects null and arrays for concrete types', () => {
        expect(fieldTypeMatchesSchema(null, { type: 'object' })).toBe(false);
        expect(fieldTypeMatchesSchema([1, 2], { type: 'map' })).toBe(false);
        expect(fieldTypeMatchesSchema(null, { type: 'any' })).toBe(true);
    });

    it('rejects null and arrays for concrete containers', () => {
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
});
