import { describe, expect, it } from "vitest";
import { rubricMax, rubricProblems } from "./rubric";
import { TEMPLATE_IDS, templateRubric } from "./templates";

describe("rubric templates", () => {
  it("are usable rubrics in both languages, each copy with new ids", () => {
    for (const lang of ["id", "en"])
      for (const id of TEMPLATE_IDS) {
        const r = templateRubric(id, lang);
        expect(rubricProblems(r)).toEqual([]);
        expect(r.criteria).toHaveLength(4);
        expect(rubricMax(r)).toBe(16);
        expect(r.criteria[0]?.levels[0]?.minScore).toBe(4);
        expect(templateRubric(id, lang).id).not.toBe(r.id);
      }
  });
});
