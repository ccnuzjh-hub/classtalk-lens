import { describe, expect, it } from "vitest";

import {
  BUILT_IN_CODEBOOKS,
  BUILT_IN_SCHEME_BUNDLES,
  codeAssignmentSchema,
  getBuiltInLabelName,
  isAllowedBuiltInCode,
  validateAssignmentAgainstScheme,
  validateSchemeForPublish,
} from "../src/index";

const timestamp = "2026-11-16T08:00:00.000Z";

describe("built-in codebooks", () => {
  it("exposes exactly 6 Bloom, 5 SOLO and 3 feedback output labels", () => {
    expect(
      BUILT_IN_CODEBOOKS.teacher_question_bloom.labels.map((label) => label.name),
    ).toEqual([
      "知识型提问",
      "理解型提问",
      "应用型提问",
      "分析型提问",
      "评价型提问",
      "创造型提问",
    ]);
    expect(BUILT_IN_CODEBOOKS.student_response_solo.labels).toHaveLength(5);
    expect(BUILT_IN_CODEBOOKS.teacher_feedback_type.labels).toHaveLength(3);
  });

  it("keeps subcategories as guidance instead of valid output labels", () => {
    expect(isAllowedBuiltInCode("teacher_question_bloom", "remember")).toBe(true);
    expect(isAllowedBuiltInCode("teacher_question_bloom", "再认")).toBe(false);
    expect(isAllowedBuiltInCode("student_response_solo", "因果整合型")).toBe(
      false,
    );
    expect(getBuiltInLabelName("teacher_feedback_type", "guiding")).toBe(
      "启发型反馈",
    );
  });

  it("accepts a main label and rejects a label from another dimension", () => {
    const feedbackScheme = BUILT_IN_SCHEME_BUNDLES.find(
      (bundle) => bundle.scheme.id === "builtin_teacher_feedback_type",
    )!;
    const base = {
      id: "assignment-1",
      projectId: "project-1",
      schemeId: feedbackScheme.scheme.id,
      schemeVersion: feedbackScheme.scheme.version,
      dimensionId: feedbackScheme.dimensions[0]!.id,
      codingObjectType: "utterance" as const,
      codingObjectId: "unit-1",
      aiApplicability: "applicable" as const,
      aiLabelCodes: ["guiding"],
      aiRationale: "主要功能是引导学生继续整合。",
      finalApplicability: null,
      finalLabelCodes: [],
      reviewStatus: "unreviewed" as const,
      runId: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    expect(codeAssignmentSchema.safeParse(base).success).toBe(true);
    const wrongLabel = codeAssignmentSchema.parse({
      ...base,
      aiLabelCodes: ["remember"],
    });
    expect(
      validateAssignmentAgainstScheme(wrongLabel, feedbackScheme).map(
        (issue) => issue.code,
      ),
    ).toContain("assignment_label_missing");
  });

  it("stores uncertain and not-applicable as states, not labels", () => {
    const parsed = codeAssignmentSchema.safeParse({
      id: "assignment-2",
      projectId: "project-1",
      schemeId: "custom_scheme",
      schemeVersion: "custom_scheme@1.0.0",
      dimensionId: "custom_scheme:dimension",
      codingObjectType: "utterance",
      codingObjectId: "unit-2",
      aiApplicability: "uncertain",
      aiLabelCodes: [],
      aiRationale: "缺少对应教师提问，无法判断有效信息点。",
      finalApplicability: null,
      finalLabelCodes: [],
      reviewStatus: "needs_review",
      runId: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    });

    expect(parsed.success).toBe(true);
  });

  it("registers every built-in manual as a publishable generic scheme", () => {
    for (const bundle of BUILT_IN_SCHEME_BUNDLES) {
      expect(validateSchemeForPublish(bundle)).toEqual([]);
      expect(bundle.dimensions[0]?.missingValuePolicy.allowUncertain).toBe(true);
    }
  });
});
