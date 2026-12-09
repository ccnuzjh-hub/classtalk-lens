import { describe, expect, it } from "vitest";

import {
  codingSchemeBundleSchema,
  runDynamicCoding,
  type DiscourseRelation,
  type UtteranceUnit,
} from "../src";

const now = "2026-11-17T00:00:00.000Z";

const bundle = codingSchemeBundleSchema.parse({
  scheme: { id: "custom_response_mode", name: "回答方式", version: "response_mode@1.0.0", origin: "custom", owner: "研究者", purpose: "区分回应方式。", status: "published", baseVersionId: null, createdAt: now, updatedAt: now },
  dimensions: [{ id: "custom_response_mode:response_mode", schemeId: "custom_response_mode", code: "response_mode", name: "回答方式", researchMeaning: "学生如何回应教师问题。", codingUnit: "utterance", applicability: { speakerRoles: ["student"], structuralRoles: ["response"], requiredRelation: { type: "responds_to", direction: "outgoing" }, description: "适用于带回答关系的学生回答。", exclusionDescription: "其他话语不适用。" }, cardinality: "single", missingValuePolicy: { allowOther: false, otherRequiresNote: false, allowUncertain: false, uncertainMeaning: "不使用不确定。", allowNotApplicable: true, notApplicableMeaning: "不满足适用条件。" }, order: 1 }],
  labels: [
    { id: "custom_response_mode:response_mode:direct", dimensionId: "custom_response_mode:response_mode", code: "direct", displayName: "直接回应", order: 1, operationalDefinition: "直接回答教师提出的问题。", inclusionCriteria: "回答内容与上游问题直接相关。", exclusionCriteria: "主动开启新话题不纳入。", boundaryRule: "以是否直接回应问题为准。", guidanceJson: "{}" },
    { id: "custom_response_mode:response_mode:initiative", dimensionId: "custom_response_mode:response_mode", code: "initiative", displayName: "主动拓展", order: 2, operationalDefinition: "在回应之外主动提出新的相关观点。", inclusionCriteria: "包含超出问题要求的新观点。", exclusionCriteria: "只回答问题本身不纳入。", boundaryRule: "必须出现新增观点。", guidanceJson: "{}" },
  ],
  examples: [{ id: "response_example_1", dimensionId: "custom_response_mode:response_mode", type: "few_shot", text: "因为有了记号，才能数清纸风车转了几圈。", context: "为什么要在纸风车上画一个点？", applicability: "applicable", labelCodes: ["direct"], rationale: "直接回答原因。", source: "合成测试用例", approved: true }],
});

function unit(id: string, utteranceId: string, speaker: "teacher" | "student", role: "question" | "response", text: string, turn: number): UtteranceUnit {
  return { id, projectId: "project", sourceTurnId: `turn-${turn}`, utteranceId, sourceTurnNumber: turn, sourceSegmentNumber: 1, speaker, text, active: true, aiStructuralRole: role, finalStructuralRole: role, reviewStatus: "human_confirmed", createdAt: now, updatedAt: now };
}

describe("dynamic custom coding runner", () => {
  it("applies framework conditions, suggests from evidence, and never forces weak labels", () => {
    const units = [
      unit("q1", "U001", "teacher", "question", "为什么要在纸风车上画一个点？", 1),
      unit("a1", "U002", "student", "response", "因为有了记号，才能数清纸风车转了几圈。", 2),
      unit("a2", "U003", "student", "response", "我想坐这里。", 3),
    ];
    const relations: DiscourseRelation[] = [
      { id: "r1", projectId: "project", sourceUtteranceUnitId: "a1", targetUtteranceUnitId: "q1", relationType: "responds_to", active: true, aiSuggested: false, reviewStatus: "human_confirmed", runId: null, createdAt: now, updatedAt: now },
      { id: "r2", projectId: "project", sourceUtteranceUnitId: "a2", targetUtteranceUnitId: "q1", relationType: "responds_to", active: true, aiSuggested: false, reviewStatus: "human_confirmed", runId: null, createdAt: now, updatedAt: now },
    ];

    const result = runDynamicCoding([bundle], units, relations);
    expect(result.suggestions).toHaveLength(2);
    expect(result.suggestions[0]).toMatchObject({
      codingObjectId: "a1",
      applicability: "applicable",
      labelCode: "direct",
    });
    expect(result.suggestions[1]).toMatchObject({
      codingObjectId: "a2",
      applicability: null,
      labelCode: null,
    });
    expect(result.suggestions.some((suggestion) => suggestion.applicability === "uncertain"))
      .toBe(false);
    expect(result.stats).toMatchObject({
      selectedSchemeCount: 1,
      eligibleUnitCount: 2,
      suggestedLabelCount: 1,
      humanOnlyCount: 1,
    });
  });
});
