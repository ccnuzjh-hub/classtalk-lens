import {
  captureStructureCorrectionCases,
  getProjectStructure,
  saveProjectStructure,
  saveProjectStructureRoles,
} from "@classtalk-lens/database";
import {
  RELATION_TYPES,
  REVIEW_STATUSES,
  STRUCTURAL_ROLES,
  type DiscourseRelation,
  type RelationType,
  type ReviewStatus,
  type StructuralRole,
} from "@classtalk-lens/domain";

import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";
type RouteContext = { params: Promise<{ projectId: string }> };

function isString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

export async function GET(_request: Request, context: RouteContext) {
  const { projectId } = await context.params;
  const structure = getProjectStructure(getDatabase(), projectId);
  if (!structure) return Response.json({ message: "项目不存在。" }, { status: 404 });
  return Response.json({ structure });
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { projectId } = await context.params;
    const database = getDatabase();
    const current = getProjectStructure(database, projectId);
    if (!current) return Response.json({ message: "项目不存在。" }, { status: 404 });

    const body = (await request.json()) as Record<string, unknown>;
    if (!Array.isArray(body.units) || (body.mode !== "roles" && !Array.isArray(body.relations))) {
      return Response.json({ message: "保存内容缺少话语单元或关系。" }, { status: 400 });
    }
    const units = body.units.map((candidate) => {
      const unit = candidate as Record<string, unknown>;
      const role = unit.finalStructuralRole;
      const reviewStatus = unit.reviewStatus;
      if (
        !isString(unit.id) ||
        (role !== null && !STRUCTURAL_ROLES.includes(role as StructuralRole)) ||
        !REVIEW_STATUSES.includes(reviewStatus as ReviewStatus)
      ) throw new Error("话语角色或复核状态无效。");
      return {
        id: unit.id,
        finalStructuralRole: role as StructuralRole | null,
        reviewStatus: reviewStatus as ReviewStatus,
      };
    });

    const now = new Date().toISOString();
    if (body.mode === "roles") {
      const result = saveProjectStructureRoles(database, projectId, units, now);
      const correctionCaseCount = captureStructureCorrectionCases(database, projectId, now);
      return Response.json({
        structure: getProjectStructure(database, projectId),
        invalidatedRelationCount: result.invalidatedRelationCount,
        correctionCaseCount,
      });
    }
    if (!Array.isArray(body.relations)) {
      return Response.json({ message: "保存内容缺少话语关系。" }, { status: 400 });
    }
    const unitsToSave = body.mode === "relations"
      ? current.utteranceUnits.map((unit) => ({
        id: unit.id,
        finalStructuralRole: unit.finalStructuralRole,
        reviewStatus: unit.reviewStatus,
      }))
      : units;
    const existingRelations = new Map(current.relations.map((relation) => [relation.id, relation]));
    const relations: DiscourseRelation[] = body.relations.map((candidate) => {
      const relation = candidate as Record<string, unknown>;
      if (
        !isString(relation.id) ||
        !isString(relation.sourceUtteranceUnitId) ||
        !isString(relation.targetUtteranceUnitId) ||
        !RELATION_TYPES.includes(relation.relationType as RelationType)
      ) throw new Error("话语关系内容无效。");
      const existing = existingRelations.get(relation.id);
      return {
        id: relation.id,
        projectId,
        sourceUtteranceUnitId: relation.sourceUtteranceUnitId,
        targetUtteranceUnitId: relation.targetUtteranceUnitId,
        relationType: relation.relationType as RelationType,
        active: true,
        aiSuggested: existing?.aiSuggested ?? false,
        reviewStatus: "human_confirmed",
        runId: existing?.runId ?? null,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
    });

    saveProjectStructure(database, projectId, { units: unitsToSave, relations, updatedAt: now });
    const correctionCaseCount = captureStructureCorrectionCases(database, projectId, now);
    return Response.json({
      structure: getProjectStructure(database, projectId),
      correctionCaseCount,
    });
  } catch (error) {
    return Response.json(
      { message: error instanceof Error ? error.message : "结构保存失败。" },
      { status: 400 },
    );
  }
}
