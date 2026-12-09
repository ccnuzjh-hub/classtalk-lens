import { describe, expect, it } from "vitest";

import type {
  CodeAssignment,
  DiscourseRelation,
  SourceTurn,
  UtteranceUnit,
} from "../src/schemas";
import { BUILT_IN_SCHEME_BUNDLES } from "../src/codebooks";
import { validateProjectGraph } from "../src/invariants";

const createdAt = "2026-11-15T08:00:00.000Z";
const bloomScheme = BUILT_IN_SCHEME_BUNDLES.find(
  (bundle) => bundle.scheme.id === "builtin_teacher_question_bloom",
)!;
const soloScheme = BUILT_IN_SCHEME_BUNDLES.find(
  (bundle) => bundle.scheme.id === "builtin_student_response_solo",
)!;

const sourceTurns: SourceTurn[] = [
  {
    id: "p1:T043",
    projectId: "p1",
    sourceTurnNumber: 43,
    sourceLineNumber: 43,
    speaker: "student",
    speakerDisplay: "学生",
    originalText: "红色积木的数量。",
    createdAt,
  },
  {
    id: "p1:T044",
    projectId: "p1",
    sourceTurnNumber: 44,
    sourceLineNumber: 44,
    speaker: "teacher",
    speakerDisplay: "教师",
    originalText: "说得不错。两只盘子的水滴数量有什么不同？",
    createdAt,
  },
];

const units: UtteranceUnit[] = [
  {
    id: "p1:U043",
    projectId: "p1",
    sourceTurnId: "p1:T043",
    utteranceId: "U043",
    sourceTurnNumber: 43,
    sourceSegmentNumber: 1,
    speaker: "student",
    text: "红色积木的数量。",
    active: true,
    aiStructuralRole: null,
    finalStructuralRole: "response",
    reviewStatus: "human_confirmed",
    createdAt,
    updatedAt: createdAt,
  },
  {
    id: "p1:U044A",
    projectId: "p1",
    sourceTurnId: "p1:T044",
    utteranceId: "U044A",
    sourceTurnNumber: 44,
    sourceSegmentNumber: 1,
    speaker: "teacher",
    text: "说得不错。",
    active: true,
    aiStructuralRole: null,
    finalStructuralRole: "feedback",
    reviewStatus: "human_confirmed",
    createdAt,
    updatedAt: createdAt,
  },
  {
    id: "p1:U044B",
    projectId: "p1",
    sourceTurnId: "p1:T044",
    utteranceId: "U044B",
    sourceTurnNumber: 44,
    sourceSegmentNumber: 2,
    speaker: "teacher",
    text: "两只盘子的水滴数量有什么不同？",
    active: true,
    aiStructuralRole: null,
    finalStructuralRole: "question",
    reviewStatus: "human_confirmed",
    createdAt,
    updatedAt: createdAt,
  },
];

const relations: DiscourseRelation[] = [
  {
    id: "r1",
    projectId: "p1",
    sourceUtteranceUnitId: "p1:U044A",
    targetUtteranceUnitId: "p1:U043",
    relationType: "feedback_on",
    active: true,
    aiSuggested: false,
    reviewStatus: "human_confirmed",
    runId: null,
    createdAt,
    updatedAt: createdAt,
  },
];

const assignments: CodeAssignment[] = [
  {
    id: "a1",
    projectId: "p1",
    schemeId: bloomScheme.scheme.id,
    schemeVersion: bloomScheme.scheme.version,
    dimensionId: bloomScheme.dimensions[0]!.id,
    codingObjectType: "utterance",
    codingObjectId: "p1:U044B",
    aiApplicability: null,
    aiLabelCodes: [],
    aiRationale: null,
    finalApplicability: "applicable",
    finalLabelCodes: ["understand"],
    reviewStatus: "human_confirmed",
    runId: null,
    createdAt,
    updatedAt: createdAt,
  },
];

describe("validateProjectGraph", () => {
  it("accepts a feedback and question split from one teacher source turn", () => {
    expect(
      validateProjectGraph({
        sourceTurns,
        utteranceUnits: units,
        relations,
        codingSchemes: [bloomScheme],
        codeAssignments: assignments,
      }),
    ).toEqual([]);
  });

  it("rejects an invalid relation role pair", () => {
    const invalidRelation: DiscourseRelation = {
      ...relations[0]!,
      sourceUtteranceUnitId: "p1:U044B",
    };

    const issues = validateProjectGraph({
      sourceTurns,
      utteranceUnits: units,
      relations: [invalidRelation],
      codingSchemes: [bloomScheme],
      codeAssignments: assignments,
    });

    expect(issues.map((issue) => issue.code)).toContain("invalid_relation_roles");
  });

  it("rejects a coding dimension applied to the wrong discourse role", () => {
    const invalidAssignment: CodeAssignment = {
      ...assignments[0]!,
      schemeId: soloScheme.scheme.id,
      schemeVersion: soloScheme.scheme.version,
      dimensionId: soloScheme.dimensions[0]!.id,
      finalApplicability: "applicable",
      finalLabelCodes: ["unistructural"],
    };

    const issues = validateProjectGraph({
      sourceTurns,
      utteranceUnits: units,
      relations,
      codingSchemes: [soloScheme],
      codeAssignments: [invalidAssignment],
    });

    expect(issues.map((issue) => issue.code)).toContain("invalid_code_target");
  });
});
