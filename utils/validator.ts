import { customizeValidator } from "@rjsf/validator-ajv8";
import { Ajv2020FlatOneOf } from "./flatOneOf";

export const validator = customizeValidator({
  AjvClass: Ajv2020FlatOneOf,
  ajvOptionsOverrides: {},
});
