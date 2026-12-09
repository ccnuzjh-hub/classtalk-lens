import {
  applyStructureSuggestionRun,
  createStructureSuggestionPreview,
  getLatestStructureSuggestionRun,
  getProjectStructure,
  getProjectStructureSettings,
  getStructureRuleVersion,
  listStructureRuleVersions,
  selectProjectStructureRuleVersion,
} from "@classtalk-lens/database";
import {
  suggestStructure,
  type SourceTurnStructureOverride,
  type SourceTurnStructurePattern,
} from "@classtalk-lens/text-parser";

import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";
type RouteContext = { params: Promise<{ projectId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { projectId } = await context.params;
  const database = getDatabase();
  if (!getProjectStructure(database, projectId)) {
    return Response.json({ message: "项目不存在。" }, { status: 404 });
  }
  return Response.json({
    suggestionRun: getLatestStructureSuggestionRun(database, projectId),
    ruleVersions: listStructureRuleVersions(database),
    settings: getProjectStructureSettings(database, projectId),
  });
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { projectId } = await context.params;
    const database = getDatabase();
    const current = getProjectStructure(database, projectId);
    if (!current) {
      return Response.json({ message: "项目不存在。" }, { status: 404 });
    }
    const body = (await request.json()) as { ruleVersionId?: unknown };
    if (typeof body.ruleVersionId !== "string") {
      return Response.json({ message: "请选择结构规则版本。" }, { status: 400 });
    }
    const ruleVersion = getStructureRuleVersion(database, body.ruleVersionId);
    if (!ruleVersion || ruleVersion.status === "archived") {
      return Response.json({ message: "所选结构规则版本不可用。" }, { status: 400 });
    }
    if (ruleVersion.engineKey !== "local_rules_v1") {
      return Response.json({ message: "当前运行器尚不支持该规则引擎。" }, { status: 400 });
    }
    const now = new Date().toISOString();
    selectProjectStructureRuleVersion(database, projectId, ruleVersion.id, now);
    const configuration = JSON.parse(ruleVersion.configurationJson) as {
      sourceTurnOverrides?: SourceTurnStructureOverride[];
      sourceTurnPatterns?: SourceTurnStructurePattern[];
    };
    const suggestion = suggestStructure(current.sourceTurns, {
      now,
      overrides: configuration.sourceTurnOverrides ?? [],
      patterns: configuration.sourceTurnPatterns ?? [],
    });
    const suggestionRun = createStructureSuggestionPreview(
      database,
      projectId,
      ruleVersion.id,
      suggestion,
      now,
    );
    return Response.json({
      structure: getProjectStructure(database, projectId),
      suggestionRun,
      settings: getProjectStructureSettings(database, projectId),
    });
  } catch (error) {
    return Response.json(
      { message: error instanceof Error ? error.message : "自动结构建议生成失败。" },
      { status: 400 },
    );
  }
}

export async function PUT(request: Request, context: RouteContext) {
  try {
    const { projectId } = await context.params;
    const body = (await request.json()) as { runId?: unknown };
    if (typeof body.runId !== "string") {
      return Response.json({ message: "结构建议预览编号无效。" }, { status: 400 });
    }
    const database = getDatabase();
    const now = new Date().toISOString();
    const suggestionRun = applyStructureSuggestionRun(
      database,
      projectId,
      body.runId,
      now,
    );
    return Response.json({
      structure: getProjectStructure(database, projectId),
      suggestionRun,
      settings: getProjectStructureSettings(database, projectId),
    });
  } catch (error) {
    return Response.json(
      { message: error instanceof Error ? error.message : "应用结构建议失败。" },
      { status: 400 },
    );
  }
}
