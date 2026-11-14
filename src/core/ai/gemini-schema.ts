// From Buildpath. Turns a zod schema into the JSON Schema format Gemini's "structured output"
// understands. Gemini only supports a limited set of JSON Schema keywords, and
// a keyword it doesn't know about can make the whole request fail. So we
// convert with zod, then remove everything Gemini doesn't list as supported.
// (Rules like "min length" are dropped here, but we still enforce them
// ourselves by validating the AI's answer with the original zod schema.)
//
// Found by testing against the real API: Gemini rejects the whole request
// ("invalid argument") when a list nested inside another list has size limits
// (minItems/maxItems), such as "5 to 12 steps" inside each milestone. So we
// keep size limits only on top-level lists and drop them deeper down. The
// prompts still ask for the right counts, and zod checks them afterwards.

import { z } from "zod";

type Json = Record<string, unknown>;

// Keywords whose value is copied as-is.
const PLAIN_KEYS = new Set([
  "type",
  "format",
  "title",
  "description",
  "enum",
  "minimum",
  "maximum",
  "required",
  "propertyOrdering",
  "$ref",
]);

// How many levels of schema we've gone down. 0 = the root object,
// 1 = the fields directly on it (e.g. the "milestones" list), and so on.
const MAX_DEPTH_FOR_ITEM_LIMITS = 1;

function clean(node: unknown, depth = 0): unknown {
  if (!node || typeof node !== "object" || Array.isArray(node)) return node;
  const schema = node as Json;
  const out: Json = {};

  for (const [key, value] of Object.entries(schema)) {
    if (PLAIN_KEYS.has(key)) {
      out[key] = value;
    } else if ((key === "minItems" || key === "maxItems") && depth <= MAX_DEPTH_FOR_ITEM_LIMITS) {
      out[key] = value;
    } else if (key === "properties" || key === "$defs") {
      // A map of NAME -> schema. The names are the user's field names
      // (like "title"), so keep them exactly and only clean the values.
      out[key] = Object.fromEntries(
        Object.entries(value as Json).map(([name, sub]) => [name, clean(sub, depth + 1)]),
      );
    } else if (key === "items" || key === "additionalProperties") {
      out[key] = clean(value, depth + 1);
    } else if (key === "anyOf" || key === "oneOf" || key === "prefixItems") {
      // oneOf (zod's discriminated unions) becomes anyOf, which Gemini supports; for unions told apart by a
      // fixed "kind" the two mean the same thing.
      out[key === "oneOf" ? "anyOf" : key] = (value as unknown[]).map((sub) => clean(sub, depth + 1));
    } else if (key === "const") {
      // z.literal("file") → {"const": "file"}. Gemini has no "const", but a one-value enum says the same.
      out.enum = [value];
    }
    // anything else (minLength, exclusiveMinimum, $schema, ...) is dropped
  }
  return out;
}

export function toGeminiSchema(schema: z.ZodType): unknown {
  return clean(z.toJSONSchema(schema));
}
