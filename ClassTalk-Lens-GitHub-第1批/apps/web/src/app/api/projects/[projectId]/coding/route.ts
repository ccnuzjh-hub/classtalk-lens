import {
  getProjectCodingWorkspace,
  getActiveModelAdapterProfile,
  getModelConnection,
  getProjectSelectedCodingFrameworks,
  getSelectedCustomCodingFrameworks,
  getSchemeKnowledgeBaseId,
  listKnowledgeBases,
  retrieveKnowledge,
  getProjectStructure,
  reviewCodingAssignments,
  saveProjectCodingRun,
  type CodingReviewUpdate,
} from "@classtalk-lens/database";
import { localRulesCodingAdapter, runExternalCoding } from "@classtalk-lens/domain";

import { getDatabase } from "@/lib/database";
import { requestCodingCompletion } from "@/lib/openai-compatible";

export const runtime = "nodejs";
type RouteContext = { params: Promise<{ projectId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { projectId } = await context.params;
  const workspace = getProjectCodingWorkspace(getDatabase(), projectId);
  if (!workspace) return Response.json({ message: "项目不存在。" }, { status: 404 });
  return Response.json({ workspace });
}

export async function POST(_request: Request, context: RouteContext) {
  try {
    const { projectId } = await context.params;
    const database = getDatabase();
    const structure = getProjectStructure(database, projectId);
    if (!structure) return Response.json({ message: "项目不存在。" }, { status: 404 });
    const adapterProfile = getActiveModelAdapterProfile(database, "coding");
    const result = adapterProfile.id === localRulesCodingAdapter.id
      ? await localRulesCodingAdapter.run({
        customFrameworks: getSelectedCustomCodingFrameworks(database, projectId),
        units: structure.utteranceUnits,
        relations: structure.relations,
      })
      : await (async () => {
        if (adapterProfile.adapterKind !== "external_chat" || !adapterProfile.connectionId) {
          throw new Error(`编码适配器“${adapterProfile.name}”缺少可执行连接配置。`);
        }
        const connection = getModelConnection(database, adapterProfile.connectionId);
        if (!connection) throw new Error("活动模型连接不存在，请回到模型设置重新选择。");
        return runExternalCoding({
          frameworks: getProjectSelectedCodingFrameworks(database, projectId),
          units: structure.utteranceUnits,
          relations: structure.relations,
          engineName: connection.codingModelName,
          retrieveKnowledge: (schemeId, query) => {
            const baseId = getSchemeKnowledgeBaseId(database, schemeId);
            return baseId ? retrieveKnowledge(database, baseId, query) : [];
          },
        }, (prompt) => requestCodingCompletion(connection, prompt));
      })();
    const workspace = saveProjectCodingRun(
      database,
      projectId,
      result,
      new Date().toISOString(),
      {
        adapterProfileId: adapterProfile.id,
        provider: adapterProfile.provider,
        modelName: adapterProfile.modelName,
        promptVersion: adapterProfile.promptVersion,
        configuration: {
          ...JSON.parse(adapterProfile.configurationJson) as Record<string, unknown>,
          knowledgeBases: getProjectSelectedCodingFrameworks(database, projectId)
            .map((framework) => {
              const id = getSchemeKnowledgeBaseId(database, framework.scheme.id);
              const base = id ? listKnowledgeBases(database).find((item) => item.id === id) : null;
              return base ? { schemeId: framework.scheme.id, knowledgeBaseId: base.id, updatedAt: base.updatedAt } : null;
            }).filter((item) => item !== null),
        },
      },
    );
    return Response.json({ workspace });
  } catch (error) {
    return Response.json(
      { message: error instanceof Error ? error.message : "预编码运行失败。" },
      { status: 400 },
    );
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { projectId } = await context.params;
    const body = (await request.json()) as { updates?: unknown };
    if (!Array.isArray(body.updates) || body.updates.length === 0) {
      return Response.json({ message: "缺少需要保存的复核结果。" }, { status: 400 });
    }
    const updates = body.updates.map((candidate): CodingReviewUpdate => {
      const update = candidate as Record<string, unknown>;
      if (
        typeof update.assignmentId !== "string" ||
        !["applicable", "uncertain"].includes(String(update.finalApplicability)) ||
        (update.finalApplicability === "applicable"
          ? typeof update.finalLabelCode !== "string" || update.finalLabelCode.length === 0
          : update.finalLabelCode !== null)
      ) {
        throw new Error("复核结果格式无效。");
      }
      return {
        assignmentId: update.assignmentId,
        finalApplicability: update.finalApplicability as "applicable" | "uncertain",
        finalLabelCode: update.finalLabelCode as string | null,
      };
    });
    const workspace = reviewCodingAssignments(
      getDatabase(),
      projectId,
      updates,
      new Date().toISOString(),
    );
    return Response.json({ workspace });
  } catch (error) {
    return Response.json(
      { message: error instanceof Error ? error.message : "复核结果保存失败。" },
      { status: 400 },
    );
  }
}
