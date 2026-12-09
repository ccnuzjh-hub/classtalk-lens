import { describe, expect, it } from "vitest";

import {
  BUILT_IN_SCHEME_BUNDLES,
  buildCodingPrompt,
  parseCodingModelOutput,
  runExternalCoding,
  type UtteranceUnit,
} from "../src";

const now = "2026-11-17T01:00:00.000Z";

describe("coding model adapter contract", () => {
  it("builds a versioned prompt and rejects disallowed model output", () => {
    const bundle = BUILT_IN_SCHEME_BUNDLES.find(
      (candidate) => candidate.scheme.id === "builtin_teacher_question_bloom",
    )!;
    const dimension = bundle.dimensions[0]!;
    const unit: UtteranceUnit = {
      id: "unit-1", projectId: "project", sourceTurnId: "turn-1",
      utteranceId: "U001", sourceTurnNumber: 1, sourceSegmentNumber: 1,
      speaker: "teacher", text: "请比较两种方法有什么不同？", active: true,
      aiStructuralRole: "question", finalStructuralRole: "question",
      reviewStatus: "human_confirmed", createdAt: now, updatedAt: now,
    };
    const prompt = buildCodingPrompt({ bundle, dimension, unit, contextText: null });
    expect(prompt.version).toBe("coding_prompt_v2");
    expect(prompt.outputContract.applicability).toEqual(["applicable", "not_applicable", "uncertain"]);
    expect(prompt.outputContract.labelCodes).toContain("analyze");
    expect(prompt.user).toContain('"boundary"');
    const enriched = buildCodingPrompt({ bundle, dimension, unit, contextText: null,
      knowledge: [{ documentTitle: "教学资料", ordinal: 2, content: "比较两种方法的条件与结果。" }] });
    expect(enriched.user).toContain('"retrievedKnowledge"');
    expect(enriched.user).toContain("教学资料");

    expect(parseCodingModelOutput(JSON.stringify({
      applicability: "applicable",
      label_code: "analyze",
      rationale: "要求比较并分析差异。",
    }), prompt)).toEqual({
      applicability: "applicable",
      labelCode: "analyze",
      rationale: "要求比较并分析差异。",
    });
    expect(parseCodingModelOutput(JSON.stringify({
      applicability: "uncertain", label_code: null, rationale: "不确定",
    }), prompt)).toMatchObject({ applicability: "uncertain", labelCode: null });
    expect(() => parseCodingModelOutput(JSON.stringify({
      applicability: "applicable", label_code: "unknown", rationale: "猜测",
    }), prompt)).toThrow("未定义标签");
  });

  it("runs a provider-neutral external coding completion through strict validation", async () => {
    const bundle = BUILT_IN_SCHEME_BUNDLES.find(
      (candidate) => candidate.scheme.id === "builtin_teacher_question_bloom",
    )!;
    const unit: UtteranceUnit = {
      id: "unit-1", projectId: "project", sourceTurnId: "turn-1",
      utteranceId: "U001", sourceTurnNumber: 1, sourceSegmentNumber: 1,
      speaker: "teacher", text: "请比较两种方法有什么不同？", active: true,
      aiStructuralRole: "question", finalStructuralRole: "question",
      reviewStatus: "human_confirmed", createdAt: now, updatedAt: now,
    };
    let seenKnowledge = false;
    const result = await runExternalCoding({
      units: [unit],
      relations: [],
      frameworks: [bundle],
      engineName: "test-model",
      retrieveKnowledge: () => [{ documentTitle: "课堂参考", ordinal: 1, content: "比较需要指出异同。" }],
    }, async (prompt) => {
      seenKnowledge = prompt.user.includes("课堂参考");
      return JSON.stringify({
      applicability: "applicable",
      label_code: "analyze",
      rationale: "要求比较两个对象并分析差异。",
      });
    });
    expect(seenKnowledge).toBe(true);
    expect(result.engineVersion).toBe("external_chat:test-model:coding_prompt_v2");
    expect(result.stats.applicableCount).toBe(1);
    expect(result.suggestions[0]).toMatchObject({
      codingObjectId: "unit-1",
      labelCode: "analyze",
    });
  });
});
