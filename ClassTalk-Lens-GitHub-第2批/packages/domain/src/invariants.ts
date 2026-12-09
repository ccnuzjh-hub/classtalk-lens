import type {
  CodeAssignment,
  CodingSchemeBundle,
  DiscourseRelation,
  SourceTurn,
  UtteranceUnit,
} from "./schemas";
import {
  findSchemeDimension,
  validateAssignmentAgainstScheme,
} from "./coding-framework";

export interface DomainIssue {
  code:
    | "duplicate_utterance_id"
    | "missing_source_turn"
    | "segment_sequence_gap"
    | "speaker_mismatch"
    | "text_reconstruction_failed"
    | "missing_relation_source"
    | "missing_relation_target"
    | "cross_project_relation"
    | "invalid_relation_roles"
    | "missing_coding_scheme"
    | "unsupported_coding_object"
    | "invalid_code_target"
    | "missing_required_relation"
    | "invalid_assignment";
  entityId: string;
  message: string;
}

export interface ProjectGraph {
  sourceTurns: SourceTurn[];
  utteranceUnits: UtteranceUnit[];
  relations: DiscourseRelation[];
  codingSchemes: CodingSchemeBundle[];
  codeAssignments: CodeAssignment[];
}

export function validateProjectGraph(graph: ProjectGraph): DomainIssue[] {
  const issues: DomainIssue[] = [];
  const sourceTurns = new Map(graph.sourceTurns.map((turn) => [turn.id, turn]));
  const units = new Map<string, UtteranceUnit>();
  const utteranceIds = new Set<string>();

  for (const unit of graph.utteranceUnits) {
    const projectScopedId = `${unit.projectId}:${unit.utteranceId}`;
    if (utteranceIds.has(projectScopedId)) {
      issues.push({
        code: "duplicate_utterance_id",
        entityId: unit.id,
        message: `项目内话语编号重复：${unit.utteranceId}`,
      });
    }
    utteranceIds.add(projectScopedId);
    units.set(unit.id, unit);

    if (!sourceTurns.has(unit.sourceTurnId)) {
      issues.push({
        code: "missing_source_turn",
        entityId: unit.id,
        message: `话语单元引用了不存在的来源话轮：${unit.sourceTurnId}`,
      });
    }
  }

  for (const sourceTurn of graph.sourceTurns) {
    const segments = graph.utteranceUnits
      .filter((unit) => unit.sourceTurnId === sourceTurn.id)
      .sort((a, b) => a.sourceSegmentNumber - b.sourceSegmentNumber);

    const expectedNumbers = segments.map((_, index) => index + 1);
    if (
      segments.some(
        (segment, index) => segment.sourceSegmentNumber !== expectedNumbers[index],
      )
    ) {
      issues.push({
        code: "segment_sequence_gap",
        entityId: sourceTurn.id,
        message: "来源话轮的切分序号必须从 1 连续递增。",
      });
    }

    if (segments.some((segment) => segment.speaker !== sourceTurn.speaker)) {
      issues.push({
        code: "speaker_mismatch",
        entityId: sourceTurn.id,
        message: "同一来源话轮的切分单元必须保持相同说话人。",
      });
    }

    if (segments.map((segment) => segment.text).join("") !== sourceTurn.originalText) {
      issues.push({
        code: "text_reconstruction_failed",
        entityId: sourceTurn.id,
        message: "切分单元无法按顺序完整还原来源话轮。",
      });
    }
  }

  for (const relation of graph.relations) {
    const source = units.get(relation.sourceUtteranceUnitId);
    const target = units.get(relation.targetUtteranceUnitId);

    if (!source) {
      issues.push({
        code: "missing_relation_source",
        entityId: relation.id,
        message: "关系来源话语单元不存在。",
      });
      continue;
    }
    if (!target) {
      issues.push({
        code: "missing_relation_target",
        entityId: relation.id,
        message: "关系目标话语单元不存在。",
      });
      continue;
    }
    if (source.projectId !== target.projectId || source.projectId !== relation.projectId) {
      issues.push({
        code: "cross_project_relation",
        entityId: relation.id,
        message: "话语关系不能跨项目连接。",
      });
    }

    const rolePair = `${source.finalStructuralRole}->${target.finalStructuralRole}`;
    const valid =
      (relation.relationType === "responds_to" && rolePair === "response->question") ||
      (relation.relationType === "feedback_on" && rolePair === "feedback->response");
    if (!valid) {
      issues.push({
        code: "invalid_relation_roles",
        entityId: relation.id,
        message: `关系 ${relation.relationType} 与节点角色 ${rolePair} 不匹配。`,
      });
    }
  }

  for (const assignment of graph.codeAssignments) {
    const scheme = graph.codingSchemes.find(
      (candidate) =>
        candidate.scheme.id === assignment.schemeId &&
        candidate.scheme.version === assignment.schemeVersion,
    );
    if (!scheme) {
      issues.push({
        code: "missing_coding_scheme",
        entityId: assignment.id,
        message: "编码结果引用的框架版本不存在。",
      });
      continue;
    }

    for (const frameworkIssue of validateAssignmentAgainstScheme(
      assignment,
      scheme,
    )) {
      issues.push({
        code: "invalid_assignment",
        entityId: assignment.id,
        message: frameworkIssue.message,
      });
    }

    if (assignment.codingObjectType !== "utterance") {
      issues.push({
        code: "unsupported_coding_object",
        entityId: assignment.id,
        message: "当前项目图校验只支持话语单元编码；关系和互动片段属于 P1。",
      });
      continue;
    }

    const unit = units.get(assignment.codingObjectId);
    const dimension = findSchemeDimension(scheme, assignment.dimensionId);
    if (!dimension) continue;

    const effectiveApplicability =
      assignment.finalApplicability ?? assignment.aiApplicability;
    if (effectiveApplicability !== "applicable") continue;

    if (
      !unit ||
      !dimension.applicability.speakerRoles.includes(unit.speaker) ||
      unit.finalStructuralRole === null ||
      !dimension.applicability.structuralRoles.includes(unit.finalStructuralRole)
    ) {
      issues.push({
        code: "invalid_code_target",
        entityId: assignment.id,
        message: `编码对象不满足维度“${dimension.name}”的说话人或结构角色适用条件。`,
      });
      continue;
    }

    const relationRule = dimension.applicability.requiredRelation;
    if (relationRule) {
      const hasRequiredRelation = graph.relations.some((relation) => {
        if (relation.relationType !== relationRule.type) return false;
        return relationRule.direction === "outgoing"
          ? relation.sourceUtteranceUnitId === assignment.codingObjectId
          : relation.targetUtteranceUnitId === assignment.codingObjectId;
      });
      if (!hasRequiredRelation) {
        issues.push({
          code: "missing_required_relation",
          entityId: assignment.id,
          message: `维度“${dimension.name}”要求存在 ${relationRule.direction} ${relationRule.type} 关系。`,
        });
      }
    }
  }

  return issues;
}
