import { z } from "zod";

import {
  CODING_APPLICABILITIES,
  CODING_CARDINALITIES,
  CODING_OBJECT_TYPES,
  CODING_UNIT_TYPES,
  PROJECT_STATUSES,
  RELATION_TYPES,
  REVIEW_STATUSES,
  RUN_STATUSES,
  RUN_TYPES,
  SCHEME_EXAMPLE_TYPES,
  SCHEME_ORIGINS,
  SCHEME_STATUSES,
  SOURCE_FORMATS,
  SPEAKER_ROLES,
  STRUCTURE_RULE_ENGINE_TYPES,
  STRUCTURE_RULE_STATUSES,
  STRUCTURAL_ROLES,
} from "./constants";

const nonEmptyId = z.string().trim().min(1);
const nonEmptyText = z.string().trim().min(1);
const stableCode = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_]*$/, "稳定代码必须使用小写字母、数字和下划线。");
const isoTimestamp = z.string().datetime({ offset: true });

export const speakerRoleSchema = z.enum(SPEAKER_ROLES);
export const structuralRoleSchema = z.enum(STRUCTURAL_ROLES);
export const relationTypeSchema = z.enum(RELATION_TYPES);
export const codingApplicabilitySchema = z.enum(CODING_APPLICABILITIES);
export const codingCardinalitySchema = z.enum(CODING_CARDINALITIES);
export const codingUnitTypeSchema = z.enum(CODING_UNIT_TYPES);
export const codingObjectTypeSchema = z.enum(CODING_OBJECT_TYPES);
export const schemeOriginSchema = z.enum(SCHEME_ORIGINS);
export const schemeStatusSchema = z.enum(SCHEME_STATUSES);
export const schemeExampleTypeSchema = z.enum(SCHEME_EXAMPLE_TYPES);
export const reviewStatusSchema = z.enum(REVIEW_STATUSES);
export const projectStatusSchema = z.enum(PROJECT_STATUSES);
export const runTypeSchema = z.enum(RUN_TYPES);
export const runStatusSchema = z.enum(RUN_STATUSES);
export const sourceFormatSchema = z.enum(SOURCE_FORMATS);
export const stableCodeSchema = stableCode;
export const structureRuleStatusSchema = z.enum(STRUCTURE_RULE_STATUSES);
export const structureRuleEngineTypeSchema = z.enum(STRUCTURE_RULE_ENGINE_TYPES);

export const projectSchema = z.object({
  id: nonEmptyId,
  name: nonEmptyText,
  sourceFormat: sourceFormatSchema,
  rawText: z.string(),
  status: projectStatusSchema,
  createdAt: isoTimestamp,
  updatedAt: isoTimestamp,
});

export const structureRuleVersionSchema = z.object({
  id: nonEmptyId,
  name: nonEmptyText,
  version: nonEmptyText,
  status: structureRuleStatusSchema,
  engineType: structureRuleEngineTypeSchema,
  engineKey: nonEmptyId,
  configurationJson: z.string(),
  baseVersionId: nonEmptyId.nullable(),
  description: nonEmptyText,
  createdAt: isoTimestamp,
  publishedAt: isoTimestamp.nullable(),
});

export const projectStructureSettingsSchema = z.object({
  projectId: nonEmptyId,
  selectedRuleVersionId: nonEmptyId,
  updatedAt: isoTimestamp,
});

export const sourceTurnSchema = z.object({
  id: nonEmptyId,
  projectId: nonEmptyId,
  sourceTurnNumber: z.number().int().positive(),
  sourceLineNumber: z.number().int().positive(),
  speaker: speakerRoleSchema,
  speakerDisplay: nonEmptyText,
  originalText: z.string().min(1),
  createdAt: isoTimestamp,
});

export const utteranceUnitSchema = z.object({
  id: nonEmptyId,
  projectId: nonEmptyId,
  sourceTurnId: nonEmptyId,
  utteranceId: z.string().regex(/^U\d{3,}[A-Z]?$/),
  sourceTurnNumber: z.number().int().positive(),
  sourceSegmentNumber: z.number().int().positive(),
  speaker: speakerRoleSchema,
  text: z.string().min(1),
  active: z.boolean(),
  aiStructuralRole: structuralRoleSchema.nullable(),
  finalStructuralRole: structuralRoleSchema.nullable(),
  reviewStatus: reviewStatusSchema,
  createdAt: isoTimestamp,
  updatedAt: isoTimestamp,
});

export const discourseRelationSchema = z.object({
  id: nonEmptyId,
  projectId: nonEmptyId,
  sourceUtteranceUnitId: nonEmptyId,
  targetUtteranceUnitId: nonEmptyId,
  relationType: relationTypeSchema,
  active: z.boolean(),
  aiSuggested: z.boolean(),
  reviewStatus: reviewStatusSchema,
  runId: nonEmptyId.nullable(),
  createdAt: isoTimestamp,
  updatedAt: isoTimestamp,
});

export const codingSchemeSchema = z.object({
  id: nonEmptyId,
  name: nonEmptyText,
  version: nonEmptyText,
  origin: schemeOriginSchema,
  owner: nonEmptyText,
  purpose: nonEmptyText,
  status: schemeStatusSchema,
  baseVersionId: nonEmptyId.nullable(),
  createdAt: isoTimestamp,
  updatedAt: isoTimestamp,
});

export const requiredRelationSchema = z.object({
  type: relationTypeSchema,
  direction: z.enum(["outgoing", "incoming"]),
});

export const applicabilityRuleSchema = z.object({
  speakerRoles: z.array(speakerRoleSchema).min(1),
  structuralRoles: z.array(structuralRoleSchema).min(1),
  requiredRelation: requiredRelationSchema.nullable(),
  description: nonEmptyText,
  exclusionDescription: nonEmptyText,
});

export const missingValuePolicySchema = z.object({
  allowOther: z.boolean(),
  otherRequiresNote: z.boolean(),
  allowUncertain: z.boolean(),
  uncertainMeaning: nonEmptyText,
  allowNotApplicable: z.boolean(),
  notApplicableMeaning: nonEmptyText,
});

export const schemeDimensionSchema = z.object({
  id: nonEmptyId,
  schemeId: nonEmptyId,
  code: stableCode,
  name: nonEmptyText,
  researchMeaning: nonEmptyText,
  codingUnit: codingUnitTypeSchema,
  applicability: applicabilityRuleSchema,
  cardinality: codingCardinalitySchema,
  missingValuePolicy: missingValuePolicySchema,
  order: z.number().int().nonnegative(),
});

export const labelDefinitionSchema = z.object({
  id: nonEmptyId,
  dimensionId: nonEmptyId,
  code: stableCode,
  displayName: nonEmptyText,
  order: z.number().int().nonnegative(),
  operationalDefinition: nonEmptyText,
  inclusionCriteria: nonEmptyText,
  exclusionCriteria: nonEmptyText,
  boundaryRule: nonEmptyText,
  guidanceJson: z.string(),
});

export const schemeExampleSchema = z.object({
  id: nonEmptyId,
  dimensionId: nonEmptyId,
  type: schemeExampleTypeSchema,
  text: z.string().min(1),
  context: z.string().nullable(),
  applicability: codingApplicabilitySchema,
  labelCodes: z.array(stableCode),
  rationale: nonEmptyText,
  source: nonEmptyText,
  approved: z.boolean(),
});

export const codingSchemeBundleSchema = z.object({
  scheme: codingSchemeSchema,
  dimensions: z.array(schemeDimensionSchema).min(1),
  labels: z.array(labelDefinitionSchema).min(1),
  examples: z.array(schemeExampleSchema),
});

export const codeAssignmentSchema = z
  .object({
    id: nonEmptyId,
    projectId: nonEmptyId,
    schemeId: nonEmptyId,
    schemeVersion: nonEmptyText,
    dimensionId: nonEmptyId,
    codingObjectType: codingObjectTypeSchema,
    codingObjectId: nonEmptyId,
    aiApplicability: codingApplicabilitySchema.nullable(),
    aiLabelCodes: z.array(stableCode),
    aiRationale: z.string().nullable(),
    finalApplicability: codingApplicabilitySchema.nullable(),
    finalLabelCodes: z.array(stableCode),
    reviewStatus: reviewStatusSchema,
    runId: nonEmptyId.nullable(),
    createdAt: isoTimestamp,
    updatedAt: isoTimestamp,
  })
  .superRefine((assignment, context) => {
    const phases = [
      {
        path: "aiLabelCodes",
        applicability: assignment.aiApplicability,
        labelCodes: assignment.aiLabelCodes,
      },
      {
        path: "finalLabelCodes",
        applicability: assignment.finalApplicability,
        labelCodes: assignment.finalLabelCodes,
      },
    ] as const;

    for (const phase of phases) {
      if (phase.applicability === "applicable" && phase.labelCodes.length === 0) {
        context.addIssue({
          code: "custom",
          path: [phase.path],
          message: "适用时必须至少选择一个标签。",
        });
      }
      if (phase.applicability !== "applicable" && phase.labelCodes.length > 0) {
        context.addIssue({
          code: "custom",
          path: [phase.path],
          message: "未编码、不适用或不确定时不得填写分类标签。",
        });
      }
      if (new Set(phase.labelCodes).size !== phase.labelCodes.length) {
        context.addIssue({
          code: "custom",
          path: [phase.path],
          message: "同一编码阶段不能重复选择同一标签。",
        });
      }
    }
  });

export const runRecordSchema = z.object({
  id: nonEmptyId,
  projectId: nonEmptyId,
  runType: runTypeSchema,
  status: runStatusSchema,
  modelProvider: z.string().nullable(),
  modelName: z.string().nullable(),
  configurationJson: z.string(),
  inputVersion: nonEmptyId,
  rawOutput: z.string().nullable(),
  errorMessage: z.string().nullable(),
  startedAt: isoTimestamp.nullable(),
  completedAt: isoTimestamp.nullable(),
  createdAt: isoTimestamp,
});

export const auditEventSchema = z.object({
  id: nonEmptyId,
  projectId: nonEmptyId,
  entityType: z.enum([
    "project",
    "source_turn",
    "utterance_unit",
    "relation",
    "coding_scheme",
    "scheme_dimension",
    "label_definition",
    "code_assignment",
  ]),
  entityId: nonEmptyId,
  action: z.enum([
    "create",
    "update",
    "delete",
    "split",
    "merge",
    "publish",
    "archive",
    "rollback",
  ]),
  beforeJson: z.string().nullable(),
  afterJson: z.string().nullable(),
  createdAt: isoTimestamp,
});

export type Project = z.infer<typeof projectSchema>;
export type StructureRuleVersion = z.infer<typeof structureRuleVersionSchema>;
export type ProjectStructureSettings = z.infer<typeof projectStructureSettingsSchema>;
export type SourceTurn = z.infer<typeof sourceTurnSchema>;
export type UtteranceUnit = z.infer<typeof utteranceUnitSchema>;
export type DiscourseRelation = z.infer<typeof discourseRelationSchema>;
export type CodingScheme = z.infer<typeof codingSchemeSchema>;
export type SchemeDimension = z.infer<typeof schemeDimensionSchema>;
export type LabelDefinition = z.infer<typeof labelDefinitionSchema>;
export type SchemeExample = z.infer<typeof schemeExampleSchema>;
export type CodingSchemeBundle = z.infer<typeof codingSchemeBundleSchema>;
export type CodeAssignment = z.infer<typeof codeAssignmentSchema>;
export type RunRecord = z.infer<typeof runRecordSchema>;
export type AuditEvent = z.infer<typeof auditEventSchema>;
export type SpeakerRole = z.infer<typeof speakerRoleSchema>;
export type StructuralRole = z.infer<typeof structuralRoleSchema>;
export type RelationType = z.infer<typeof relationTypeSchema>;
export type CodingApplicability = z.infer<typeof codingApplicabilitySchema>;
export type CodingCardinality = z.infer<typeof codingCardinalitySchema>;
export type CodingObjectType = z.infer<typeof codingObjectTypeSchema>;
export type ReviewStatus = z.infer<typeof reviewStatusSchema>;
export type StructureRuleStatus = z.infer<typeof structureRuleStatusSchema>;
export type StructureRuleEngineType = z.infer<typeof structureRuleEngineTypeSchema>;
