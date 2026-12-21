import { customizeValidator } from "@rjsf/validator-ajv8";
import Ajv2020 from "ajv/dist/2020";
import { validateChoicesAsEnums } from "./validationSchema";

export const validator = validateChoicesAsEnums(
  customizeValidator({
    AjvClass: Ajv2020,
    ajvOptionsOverrides: {},
  }),
);
