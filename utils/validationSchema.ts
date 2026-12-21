import type { RJSFSchema, ValidatorType } from "@rjsf/utils";

const dataKeywords = new Set(["const", "enum", "default", "examples"]);
const choiceKeys = new Set(["const", "title", "description", "type"]);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isStringChoice = (choice: unknown): choice is { const: string } =>
  isObject(choice) &&
  Object.keys(choice).every((key) => choiceKeys.has(key)) &&
  typeof choice.const === "string" &&
  (choice.type === undefined || choice.type === "string") &&
  (choice.title === undefined || typeof choice.title === "string") &&
  (choice.description === undefined || typeof choice.description === "string");

const valuesListedOnce = (choices: { const: string }[]) => {
  const counts = new Map<string, number>();
  for (const choice of choices) {
    counts.set(choice.const, (counts.get(choice.const) ?? 0) + 1);
  }
  return [...counts].filter(([, count]) => count === 1).map(([value]) => value);
};

const choicesAsEnum = (schema: Record<string, unknown>) => {
  const { oneOf, ...rest } = schema;
  if (
    !Array.isArray(oneOf) ||
    oneOf.length === 0 ||
    "enum" in schema ||
    !oneOf.every(isStringChoice)
  ) {
    return schema;
  }
  const values = valuesListedOnce(oneOf);
  return values.length === 0 ? schema : { ...rest, enum: values };
};

const pointsIntoOneOf = (ref: unknown) => {
  if (typeof ref !== "string") return true;
  try {
    return decodeURIComponent(ref).includes("oneOf");
  } catch {
    return true;
  }
};

const refsIntoOneOf = new WeakMap<object, boolean>();

const refersIntoOneOf = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.some(refersIntoOneOf);
  if (!isObject(value)) return false;
  let refers = refsIntoOneOf.get(value);
  if (refers === undefined) {
    refers = Object.entries(value).some(([key, child]) =>
      key === "$ref" || key === "$dynamicRef"
        ? pointsIntoOneOf(child)
        : refersIntoOneOf(child),
    );
    refsIntoOneOf.set(value, refers);
  }
  return refers;
};

const flattened = new WeakMap<object, unknown>();

const flattenChoices = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    const items = value.map(flattenChoices);
    return items.every((item, index) => item === value[index]) ? value : items;
  }
  if (!isObject(value)) return value;
  let result = flattened.get(value);
  if (result === undefined) {
    const entries = Object.entries(value).map(
      ([key, child]): [string, unknown] => [
        key,
        dataKeywords.has(key) ? child : flattenChoices(child),
      ],
    );
    const changed = entries.some(([key, child]) => child !== value[key]);
    result = choicesAsEnum(changed ? Object.fromEntries(entries) : value);
    flattened.set(value, result);
  }
  return result;
};

const toValidationSchema = <S extends RJSFSchema>(schema: S): S =>
  refersIntoOneOf(schema) ? schema : (flattenChoices(schema) as S);

export const validateChoicesAsEnums = <V extends ValidatorType>(
  validator: V,
): V => {
  const isValid = validator.isValid.bind(validator);
  const rawValidation = validator.rawValidation.bind(validator);
  validator.isValid = (schema, formData, rootSchema) =>
    refersIntoOneOf(schema) || refersIntoOneOf(rootSchema)
      ? isValid(schema, formData, rootSchema)
      : isValid(
          toValidationSchema(schema),
          formData,
          toValidationSchema(rootSchema),
        );
  validator.rawValidation = (schema, formData) =>
    rawValidation(toValidationSchema(schema), formData);
  return validator;
};
