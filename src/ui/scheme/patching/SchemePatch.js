import { getSchemioDocSchema } from "../SchemioDocSchema";
import { generateObjectPatch } from "./ObjectPatch";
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