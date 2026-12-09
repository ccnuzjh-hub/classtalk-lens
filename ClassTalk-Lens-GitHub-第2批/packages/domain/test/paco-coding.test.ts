import { describe, expect, it } from "vitest";
import { BUILT_IN_SCHEME_BUNDLES, convertPacoPredictions, preparePacoCoding, type UtteranceUnit } from "../src";

const now = "2026-11-25T00:00:00.000Z";
const question: UtteranceUnit = {
  id: "u1", projectId: "p", sourceTurnId: "t1", utteranceId: "U001",
  sourceTurnNumber: 1, sourceSegmentNumber: 1, speaker: "teacher",
  text: "请说出水的化学式。", active: true, aiStructuralRole: "question",
  finalStructuralRole: "question", reviewStatus: "human_confirmed",
  createdAt: now, updatedAt: now,
};

describe("PACO batch coding adapter", () => {
  const framework = BUILT_IN_SCHEME_BUNDLES.find((item) => item.scheme.id === "builtin_teacher_question_bloom")!;

  it("prepares only eligible confirmed units and maps n/a to uncertain", () => {
    const groups = preparePacoCoding([framework], [question], []);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.items.map((item) => item.id)).toEqual(["u1"]);
    expect(groups[0]?.labels).toContain("remember");
    const result = convertPacoPredictions(groups, [{
      groupId: groups[0]!.groupId,
      predictions: [{ id: "u1", labels: ["n/a"], explanation: "证据不足" }],
    }], "test-model");
    expect(result.suggestions[0]).toMatchObject({
      codingObjectId: "u1", applicability: "uncertain", labelCode: null,
    });
  });

  it("rejects unknown, duplicate and missing outputs", () => {
    const groups = preparePacoCoding([framework], [question], []);
    expect(() => convertPacoPredictions(groups, [{ groupId: groups[0]!.groupId, predictions: [] }], "test")).toThrow("数量不匹配");
    expect(() => convertPacoPredictions(groups, [{ groupId: groups[0]!.groupId, predictions: [{ id: "u1", labels: ["made_up"] }] }], "test")).toThrow("未知标签");
  });

  it("requires P03 structural confirmation", () => {
    expect(() => preparePacoCoding([framework], [{ ...question, finalStructuralRole: null }], [])).toThrow("P03");
  });
});
