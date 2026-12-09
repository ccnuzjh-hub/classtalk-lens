import {
  evaluateCandidateStructureRuleVersion,
  generateCandidateStructureRuleVersion,
  listAllStructureRuleVersions,
  listStructureCorrectionCases,
  listStructureRuleReleaseEvents,
  listStructureRuleEvaluations,
  publishCandidateStructureRuleVersion,
  rollbackPublishedStructureRuleVersion,
  updateStructureCorrectionCase,
  type CorrectionDatasetSplit,
} from "@classtalk-lens/database";

import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";

function calibrationState() {
  const database = getDatabase();
  return {
    cases: listStructureCorrectionCases(database),
    ruleVersions: listAllStructureRuleVersions(database),
    evaluations: listStructureRuleEvaluations(database),
    releaseEvents: listStructureRuleReleaseEvents(database),
  };
}

export async function GET() {
  return Response.json(calibrationState());
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    if (
      typeof body.caseId !== "string" ||
      typeof body.approved !== "boolean" ||
      (body.datasetSplit !== "calibration" && body.datasetSplit !== "evaluation") ||
      typeof body.note !== "string"
    ) {
      return Response.json({ message: "修正案例参数无效。" }, { status: 400 });
    }
    const correctionCase = updateStructureCorrectionCase(
      getDatabase(),
      body.caseId,
      {
        approved: body.approved,
        datasetSplit: body.datasetSplit as CorrectionDatasetSplit,
        note: body.note.trim(),
        updatedAt: new Date().toISOString(),
      },
    );
    return Response.json({ correctionCase, ...calibrationState() });
  } catch (error) {
    return Response.json(
      { message: error instanceof Error ? error.message : "修正案例保存失败。" },
      { status: 400 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const now = new Date().toISOString();
    if (body.action === "generate_candidate") {
      if (typeof body.baseRuleVersionId !== "string") {
        return Response.json({ message: "请选择基础规则版本。" }, { status: 400 });
      }
      const ruleVersion = generateCandidateStructureRuleVersion(
        getDatabase(),
        body.baseRuleVersionId,
        now,
      );
      return Response.json({ ruleVersion, ...calibrationState() });
    }
    if (body.action === "evaluate_candidate") {
      if (typeof body.candidateRuleVersionId !== "string") {
        return Response.json({ message: "请选择候选规则版本。" }, { status: 400 });
      }
      const evaluation = evaluateCandidateStructureRuleVersion(
        getDatabase(),
        body.candidateRuleVersionId,
        now,
      );
      return Response.json({ evaluation, ...calibrationState() });
    }
    if (body.action === "publish_candidate") {
      if (
        typeof body.candidateRuleVersionId !== "string" ||
        body.confirmedRuleVersionId !== body.candidateRuleVersionId ||
        typeof body.note !== "string"
      ) {
        return Response.json({ message: "请确认要发布的候选版本并填写发布说明。" }, { status: 400 });
      }
      const release = publishCandidateStructureRuleVersion(
        getDatabase(),
        body.candidateRuleVersionId,
        body.note,
        now,
      );
      return Response.json({ release, ...calibrationState() });
    }
    if (body.action === "rollback_rule") {
      if (
        typeof body.ruleVersionId !== "string" ||
        body.confirmedRuleVersionId !== body.ruleVersionId ||
        typeof body.note !== "string"
      ) {
        return Response.json({ message: "请确认要回滚的版本并填写回滚原因。" }, { status: 400 });
      }
      const release = rollbackPublishedStructureRuleVersion(
        getDatabase(),
        body.ruleVersionId,
        body.note,
        now,
      );
      return Response.json({ release, ...calibrationState() });
    }
    return Response.json({ message: "不支持的校准操作。" }, { status: 400 });
  } catch (error) {
    return Response.json(
      { message: error instanceof Error ? error.message : "校准操作失败。" },
      { status: 400 },
    );
  }
}
