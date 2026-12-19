import { describe, expect, it } from "vitest";
import en from "./locales/en.json";
import id from "./locales/id.json";

function keys(obj: object, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === "object" && v !== null ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

describe("translations", () => {
  it("Indonesian and English define the same keys", () => {
    expect(keys(en).sort()).toEqual(keys(id).sort());
  });
});
