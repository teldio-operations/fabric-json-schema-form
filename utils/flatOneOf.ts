import Ajv2020, {
  _,
  Name,
  type AnySchema,
  type CodeKeywordDefinition,
  type KeywordCxt,
  type Options,
} from "ajv/dist/2020";
import type { SchemaCxt } from "ajv/dist/compile";
import { alwaysValidSchema } from "ajv/dist/compile/util";

// Replaces ajv's `oneOf` keyword. Stock ajv nests the code for each choice
// inside the `else` of the previous one, so a `oneOf` with about 1,000 choices
// freezes the browser or throws "Maximum call stack size exceeded". This keeps
// the generated code flat and gives the same results and errors.
// Port of https://github.com/ajv-validator/ajv/pull/2644 for
// https://github.com/ajv-validator/ajv/issues/2641. Remove it when ajv releases
// that fix.
const flatOneOf: CodeKeywordDefinition = {
  keyword: "oneOf",
  schemaType: "array",
  trackErrors: true,
  before: "allOf",
  error: {
    message: "must match exactly one schema in oneOf",
    params: ({ params }) => _`{passingSchemas: ${params.passing}}`,
  },
  code(cxt: KeywordCxt) {
    const { gen, schema, parentSchema, it } = cxt;
    if (!Array.isArray(schema)) throw new Error("ajv implementation error");
    if (it.opts.discriminator && parentSchema.discriminator) return;
    const valid = gen.let("valid", false);
    const passing = gen.let("passing", null);
    const schValid = gen.name("_valid");
    cxt.setParams({ passing });

    const validateChoice = (sch: AnySchema, i: number) => {
      let schCxt: SchemaCxt | undefined;
      if (alwaysValidSchema(it, sch)) {
        gen.var(schValid, true);
      } else {
        schCxt = cxt.subschema(
          { keyword: "oneOf", schemaProp: i, compositeRule: true },
          schValid,
        );
      }
      gen.if(schValid, () =>
        gen.if(
          _`${passing} === null`,
          () => {
            gen.assign(valid, true).assign(passing, i);
            if (schCxt) cxt.mergeEvaluated(schCxt, Name);
          },
          () =>
            gen.if(valid, () =>
              gen.assign(valid, false).assign(passing, _`[${passing}, ${i}]`),
            ),
        ),
      );
    };

    gen.block(() =>
      schema.forEach((sch: AnySchema, i: number) => {
        if (i > 1) {
          gen.if(_`${valid} || ${passing} === null`, () =>
            validateChoice(sch, i),
          );
        } else {
          validateChoice(sch, i);
        }
      }),
    );

    cxt.result(
      valid,
      () => cxt.reset(),
      () => cxt.error(true),
    );
  },
};

export class Ajv2020FlatOneOf extends Ajv2020 {
  constructor(opts?: Options) {
    super(opts);
    this.removeKeyword("oneOf");
    this.addKeyword(flatOneOf);
  }
}
