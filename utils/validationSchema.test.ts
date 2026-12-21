import { describe, expect, test } from "bun:test";
import { getDefaultFormState, type RJSFSchema } from "@rjsf/utils";
import { customizeValidator } from "@rjsf/validator-ajv8";
import Ajv2020 from "ajv/dist/2020";
import { validateChoicesAsEnums } from "./validationSchema";
import { validator } from "./validator";

const unchanged = customizeValidator({ AjvClass: Ajv2020 });

const readerValue = (i: number) =>
  JSON.stringify({
    name: `East Building Door ${i} Reader`,
    panelId: 1 + Math.floor(i / 16),
    readerId: i % 16,
  });
const listed = readerValue(52);
const twice = readerValue(7);
const readers = (count: number) => [
  { type: "string", const: "" },
  ...Array.from({ length: count }, (_, i) => ({
    type: "string",
    const: readerValue(i),
    title: `East Building Door ${i} Reader`,
  })),
  { type: "string", const: twice, title: "Listed twice" },
];
const action = (properties: object, more: object = {}) =>
  ({
    type: "object",
    additionalProperties: false,
    properties,
    ...more,
  }) as RJSFSchema;
const reader = (more: object = {}) => ({
  type: "string",
  title: "Reader",
  control: "combobox",
  oneOf: readers(1034),
  ...more,
});

const cameraId = (i: number) => `4xKq${(1000000 + i * 7919).toString(36)}Zt9`;
const cameras = Array.from({ length: 1034 }, (_, i) => ({
  type: "string",
  const: cameraId(i),
  title: `Camera ${i}`,
}));
const fileList = Array.from(
  { length: 1034 },
  (_, i) => `files/report-${i}.csv`,
);

const onguard = action({ reader: reader() });
const unity = action({
  device_id: {
    type: "string",
    control: "combobox",
    oneOf: [{ type: "string", const: "" }, ...cameras],
  },
  camera_ids: {
    type: "array",
    uniqueItems: true,
    minItems: 1,
    items: { type: "string", oneOf: cameras },
  },
});
const alta = action(
  {
    channel_id: {
      type: "string",
      control: "combobox",
      oneOf: cameras,
      default: cameraId(0),
    },
  },
  { required: ["channel_id"] },
);
const fileManager = action(
  { path: { type: "string", control: "combobox", enum: fileList } },
  { required: ["path"] },
);
const small = (
  more: object = {},
  choices: object[] = [{ const: "a", title: "A" }, { const: "b" }],
) =>
  action(
    { reader: { type: "string", oneOf: choices, ...more } },
    { required: ["reader"] },
  );

const cases: [string, RJSFSchema, unknown[]][] = [
  [
    "OnGuard readers",
    onguard,
    [
      {},
      { reader: listed },
      { reader: "" },
      { reader: "stale" },
      { reader: twice },
      { reader: 4 },
      { reader: null },
      { other: 1 },
    ],
  ],
  [
    "Unity cameras",
    unity,
    [
      { device_id: cameraId(5) },
      { device_id: "zz" },
      { camera_ids: [cameraId(1)] },
      { camera_ids: [cameraId(1), cameraId(1)] },
      { camera_ids: ["zz"] },
      { camera_ids: [] },
    ],
  ],
  [
    "Alta channels",
    alta,
    [{}, { channel_id: cameraId(3) }, { channel_id: "" }, { channel_id: "zz" }],
  ],
  [
    "File Manager enum",
    fileManager,
    [{ path: fileList[5] }, { path: "x" }, {}],
  ],
  [
    "surrounding constraints",
    small({ maxLength: 1, pattern: "^a" }),
    [{ reader: "a" }, { reader: "b" }, { reader: "c" }],
  ],
  [
    "every value listed twice",
    small({}, [{ const: "a" }, { const: "a" }]),
    [{ reader: "a" }, { reader: "b" }],
  ],
  ["existing enum", small({ enum: ["b"] }), [{ reader: "a" }, { reader: "b" }]],
  [
    "choice with its own constraint",
    small({}, [{ const: "a" }, { const: "b", maxLength: 0 }]),
    [{ reader: "a" }, { reader: "b" }],
  ],
  [
    "number choices",
    small({}, [{ const: 1 }, { const: 2 }]),
    [{ reader: 1 }, { reader: "1" }],
  ],
  [
    "invalid choice title",
    small({}, [{ const: "a", title: 5 }, { const: "b" }]),
    [{ reader: "a" }],
  ],
  ["empty oneOf", small({}, []), [{ reader: "a" }]],
  [
    "nested in $defs",
    {
      type: "object",
      $defs: { r: reader() },
      properties: { reader: { $ref: "#/$defs/r" } },
    } as RJSFSchema,
    [{ reader: listed }, { reader: twice }, { reader: "zz" }],
  ],
  [
    "$ref into a choice",
    {
      type: "object",
      properties: {
        reader: reader(),
        copy: { $ref: "#/properties/reader/oneOf/1" },
      },
    } as RJSFSchema,
    [{ copy: readerValue(0) }, { copy: "zz" }],
  ],
];

const nestingDepth = (code: string) => {
  let depth = 0;
  let max = 0;
  let quote = "";
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
    } else if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "{") max = Math.max(max, ++depth);
    else if (c === "}") depth--;
  }
  return max;
};

const freeze = (value: unknown) => {
  if (typeof value !== "object" || value === null) return;
  Object.values(value).forEach(freeze);
  Object.freeze(value);
};

describe("validator", () => {
  test.each(cases)("%s matches the original verdicts", (_, schema, values) => {
    for (const formData of values) {
      expect(validator.isValid(schema, formData, schema)).toBe(
        unchanged.isValid(schema, formData, schema),
      );
      expect(!validator.rawValidation(schema, formData).errors?.length).toBe(
        !unchanged.rawValidation(schema, formData).errors?.length,
      );
      expect(validator.rawValidation(schema, formData).validationError).toEqual(
        unchanged.rawValidation(schema, formData).validationError,
      );
    }
  });

  test.each([
    ["copy", "#/properties/reader/oneOf/1"],
    ["default", "#/properties/reader/oneOf/1"],
    ["enum", "#/properties/reader/oneOf/1"],
    ["copy", "#/properties/reader/%6FneOf/1"],
  ])("keeps original validation for %s referring to %s", (name, ref) => {
    const schema = {
      type: "object",
      properties: {
        reader: { type: "string", oneOf: [{ const: "a" }, { const: "b" }] },
        [name]: { $ref: ref },
      },
    } as RJSFSchema;
    for (const formData of [{ [name]: "b" }, { [name]: "zz" }]) {
      expect(validator.isValid(schema, formData, schema)).toBe(
        unchanged.isValid(schema, formData, schema),
      );
      expect(validator.rawValidation(schema, formData)).toEqual(
        unchanged.rawValidation(schema, formData),
      );
    }
    expect(validator.isValid(schema, { [name]: "b" }, schema)).toBe(true);
    expect(validator.rawValidation(schema, { [name]: "b" })).toEqual({
      errors: undefined,
      validationError: undefined,
    });
  });

  test("a reader is checked against its form as carry-over does", () => {
    const property = onguard.properties!.reader as RJSFSchema;
    for (const value of [listed, "", "stale", twice]) {
      expect(validator.isValid(property, value, onguard)).toBe(
        unchanged.isValid(property, value, onguard),
      );
    }
  });

  test.each([
    ["new", undefined, { reader: "" }],
    ["cleared", {}, { reader: "" }],
    ["valid", { reader: listed }, { reader: listed }],
    ["stale", { reader: "stale" }, { reader: "stale" }],
    ["listed twice", { reader: twice }, { reader: twice }],
  ])("keeps %s form defaults", (_, formData, expected) => {
    expect(getDefaultFormState(validator, onguard, formData, onguard)).toEqual(
      expected,
    );
    expect(getDefaultFormState(validator, onguard, formData, onguard)).toEqual(
      getDefaultFormState(unchanged, onguard, formData, onguard),
    );
  });

  test("keeps defaults of other modules", () => {
    for (const schema of [unity, alta, fileManager]) {
      expect(getDefaultFormState(validator, schema, {}, schema)).toEqual(
        getDefaultFormState(unchanged, schema, {}, schema),
      );
    }
  });

  test("reports one error for a choice that is not listed", () => {
    const messages = (v: typeof validator) =>
      v
        .validateFormData({ reader: "stale" }, small())
        .errors.map((error) => `${error.name}: ${error.message}`);
    expect(messages(unchanged)).toEqual([
      "const: must be equal to constant",
      "oneOf: must match exactly one schema in oneOf",
    ]);
    expect(messages(validator)).toEqual([
      "enum: must be equal to one of the allowed values",
    ]);
  });

  test("leaves the schema given to the form unchanged", () => {
    const frozen = structuredClone(onguard);
    freeze(frozen);
    expect(validator.isValid(frozen, { reader: listed }, frozen)).toBe(true);
    expect(
      validator.validateFormData({ reader: listed }, frozen).errors,
    ).toEqual([]);
    expect(frozen).toEqual(onguard);
  });

  test("compiles 1,034 readers without nesting a block per choice", () => {
    const deepestCode = (flatten: boolean) => {
      let deepest = 0;
      const process = (code: string) => {
        deepest = Math.max(deepest, nestingDepth(code));
        return code;
      };
      const measured = customizeValidator({
        AjvClass: Ajv2020,
        ajvOptionsOverrides: { code: { process } },
      });
      const used = flatten ? validateChoicesAsEnums(measured) : measured;
      getDefaultFormState(used, onguard, { reader: listed }, onguard);
      used.validateFormData({ reader: listed }, onguard);
      return deepest;
    };
    expect(deepestCode(false)).toBeGreaterThan(1000);
    expect(deepestCode(true)).toBeLessThan(20);
  });
});
