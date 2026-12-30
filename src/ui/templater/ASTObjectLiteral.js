import { ASTNode } from "./nodes";
import { Scope } from "./scope";

/**
 * @typedef {Object} ObjectLiteralField
 * @property {String} name
 * @property {ASTNode} value
 */

export class ASTObjectLiteral extends ASTNode {
    /**
     * @param {Array<ObjectLiteralField>} fields
     */
    constructor(fields) {
        super('object-literal');
        this.fields = fields;
    }

    /**
     * @param {Scope} scope
     */
    evalNode(scope) {
        const obj = {};
        this.fields.forEach(field => {
            obj[field.name] = field.value.evalNode(scope);
        });
        return obj;
    }

    print() {
        const fieldsText = this.fields.map(f => `${f.name}: ${f.value.print()}`).join(', ');
        return `{${fieldsText}}`;
    }
}
