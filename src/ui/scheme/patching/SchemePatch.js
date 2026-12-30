import { getSchemioDocSchema } from "../SchemioDocSchema";
import { generateObjectPatch, applyObjectPatch } from "./ObjectPatch";
import { SchemaExplorer } from "./SchemaExplorer";


export function generateSchemePatch(originScheme, modifiedScheme) {
    const explorer = new SchemaExplorer(getSchemioDocSchema());
    const changes = generateObjectPatch(originScheme, modifiedScheme, explorer);

    return {
        version: '1',
        protocol: 'schemio/patch',
        changes,
    };
}

export function applySchemePatch(origin, patch) {
    const explorer = new SchemaExplorer(getSchemioDocSchema());
    return applyObjectPatch(origin, patch.changes, explorer);
}

export function applySchemePatchWithSchema(origin, patch, schema) {
    const explorer = new SchemaExplorer(schema);
    return applyObjectPatch(origin, patch.changes, explorer);
}