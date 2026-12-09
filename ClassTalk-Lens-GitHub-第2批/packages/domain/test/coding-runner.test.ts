import { describe, expect, it } from "vitest";

import type { DiscourseRelation, UtteranceUnit } from "../src";
import { runBuiltInCoding } from "../src";

const now = "2026-11-16T14:00:00.000Z";

function unit(
  id: string,
  speaker: UtteranceUnit["speaker"],
  role: NonNullable<UtteranceUnit["finalStructuralRole"]>,
  text: string,
  number: number,
): UtteranceUnit {
  return {
    id,
    projectId: "p1",
    sourceTurnId: `turn-${number}`,
    utteranceId: `U${String(number).padStart(3, "0")}`,
    sourceTurnNumber: number,
    sourceSegmentNumber: 1,
    speaker,
    text,
    active: true,
    aiStructuralRole: role,
    finalStructuralRole: role,
    reviewStatus: "human_confirmed",
    createdAt: now,
    updatedAt: now,
  };
}

describe("built-in coding runner", () => {
  it("codes Bloom, SOLO and feedback while using relation context", () => {
    const units = [
      unit("q", "teacher", "question", "请比较这两种方法有什么不同？", 1),
      unit("r", "student", "response", "首先速度不同，其次使用场景不同。", 2),
      unit("f", "teacher", "feedback", "很好，不过这里还不准确，应该再考虑成本。", 3),
    ];
    const relations: DiscourseRelation[] = [
      {
        id: "rel-1", projectId: "p1", sourceUtteranceUnitId: "r",
        targetUtteranceUnitId: "q", relationType: "responds_to", active: true,
        aiSuggested: true, reviewStatus: "human_confirmed", runId: null,
        createdAt: now, updatedAt: now,
      },
      {
        id: "rel-2", projectId: "p1", sourceUtteranceUnitId: "f",
        targetUtteranceUnitId: "r", relationType: "feedback_on", active: true,
        aiSuggested: true, reviewStatus: "human_confirmed", runId: null,
        createdAt: now, updatedAt: now,
      },
    ];

    const result = runBuiltInCoding(units, relations);

    expect(result.suggestions.map((item) => item.labelCode)).toEqual([
      "understand",
      "multistructural",
      "corrective",
    ]);
    expect(result.suggestions[1]?.contextText).toContain("比较");
    expect(result.stats.eligibleUnitCount).toBe(3);
  });

  it("maps an open follow-up question to a required main category", () => {
    const result = runBuiltInCoding([
      unit("q", "teacher", "question", "还有别的吗？", 1),
    ], []);

    expect(result.suggestions[0]?.applicability).toBe("applicable");
    expect(result.suggestions[0]?.labelCode).toBe("understand");
    expect(result.suggestions[0]?.rationale).toContain("说明子分类");
  });

  it("blocks coding until P03 roles are complete", () => {
    const unfinished = { ...unit("q", "teacher", "question", "为什么？", 1), finalStructuralRole: null };
    expect(() => runBuiltInCoding([unfinished], [])).toThrow("请先完成 P03");
  });
});
