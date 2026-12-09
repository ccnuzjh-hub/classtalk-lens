import { describe, expect, it } from "vitest";

import {
  codeAssignmentSchema,
  codingSchemeBundleSchema,
  validateAssignmentAgainstScheme,
  validateSchemeForPublish,
  type CodingSchemeBundle,
} from "../src/index";

const timestamp = "2026-11-16T08:00:00.000Z";

const customScheme: CodingSchemeBundle = codingSchemeBundleSchema.parse({
  scheme: {
    id: "custom_participation",
    name: "课堂参与方式",
    version: "custom_participation@1.0.0",
    origin: "custom",
    owner: "researcher",
    purpose: "区分学生参与课堂讨论的主要方式。",
    status: "draft",
    baseVersionId: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  },
  dimensions: [
    {
      id: "custom_participation:participation_mode",
      schemeId: "custom_participation",
      code: "participation_mode",
      name: "参与方式",
      researchMeaning: "学生对课堂任务的主要参与方式。",
      codingUnit: "utterance",
      applicability: {
        speakerRoles: ["student"],
        structuralRoles: ["response"],
        requiredRelation: null,
        description: "适用于学生回答。",
        exclusionDescription: "教师话语与非回答话语不适用。",
      },
      cardinality: "single",
      missingValuePolicy: {
        allowOther: false,
        otherRequiresNote: false,
        allowUncertain: true,
        uncertainMeaning: "文本信息不足。",
        allowNotApplicable: true,
        notApplicableMeaning: "不属于学生回答。",
      },
      order: 1,
    },
  ],
  labels: [
    {
      id: "custom_participation:participation_mode:initiated",
      dimensionId: "custom_participation:participation_mode",
      code: "initiated",
      displayName: "主动发起",
      order: 1,
      operationalDefinition: "学生主动提出与任务相关的观点。",
      inclusionCriteria: "包含未经教师点名而主动提出的观点。",
      exclusionCriteria: "教师点名后的直接回答不纳入。",
      boundaryRule: "与被动回应混淆时，以话语是否由学生主动发起为准。",
      guidanceJson: "{}",
    },
    {
      id: "custom_participation:participation_mode:responsive",
      dimensionId: "custom_participation:participation_mode",
      code: "responsive",
      displayName: "回应参与",
      order: 2,
      operationalDefinition: "学生回应教师或同伴提出的任务。",
      inclusionCriteria: "教师点名或明确邀请后的相关回答。",
      exclusionCriteria: "学生主动转入新议题不纳入。",
      boundaryRule: "存在明确上游提问时优先判断为回应参与。",
      guidanceJson: "{}",
    },
  ],
  examples: [],
});

describe("generic coding framework", () => {
  it("publishes a complete custom single-utterance scheme", () => {
    expect(validateSchemeForPublish(customScheme)).toEqual([]);
  });

  it("blocks relation-level custom dimensions in the P0 baseline", () => {
    const relationScheme: CodingSchemeBundle = {
      ...customScheme,
      dimensions: [
        { ...customScheme.dimensions[0]!, codingUnit: "relation" },
      ],
    };
    expect(
      validateSchemeForPublish(relationScheme).map((issue) => issue.code),
    ).toContain("unsupported_p0_coding_unit");
  });

  it("validates custom label membership and single-label cardinality", () => {
    const assignment = codeAssignmentSchema.parse({
      id: "assignment-custom-1",
      projectId: "project-1",
      schemeId: customScheme.scheme.id,
      schemeVersion: customScheme.scheme.version,
      dimensionId: customScheme.dimensions[0]!.id,
      codingObjectType: "utterance",
      codingObjectId: "unit-1",
      aiApplicability: "applicable",
      aiLabelCodes: ["initiated", "responsive"],
      aiRationale: "测试多标签输入。",
      finalApplicability: null,
      finalLabelCodes: [],
      reviewStatus: "needs_review",
      runId: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    });

    expect(
      validateAssignmentAgainstScheme(assignment, customScheme).map(
        (issue) => issue.code,
      ),
    ).toContain("assignment_cardinality_exceeded");
  });
});
