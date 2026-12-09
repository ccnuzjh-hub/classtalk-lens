import { getProjectStructure, replaceSourceTurnUnits } from "@classtalk-lens/database";
import { splitUtteranceUnit } from "@classtalk-lens/text-parser";

import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";
type RouteContext = { params: Promise<{ projectId: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const { projectId } = await context.params;
    const body = (await request.json()) as { unitId?: unknown; parts?: unknown };
    if (
      typeof body.unitId !== "string" ||
      !Array.isArray(body.parts) ||
      body.parts.some((part) => typeof part !== "string")
    ) return Response.json({ message: "切分参数无效。" }, { status: 400 });

    const database = getDatabase();
    const structure = getProjectStructure(database, projectId);
    if (!structure) return Response.json({ message: "项目不存在。" }, { status: 404 });
    const unit = structure.utteranceUnits.find((item) => item.id === body.unitId);
    if (!unit) throw new Error("待切分话语单元不存在。");
    const sourceTurn = structure.sourceTurns.find((turn) => turn.id === unit.sourceTurnId);
    if (!sourceTurn) throw new Error("来源话轮不存在。");

    const now = new Date().toISOString();
    const result = splitUtteranceUnit(sourceTurn, unit, body.parts as string[], now);
    replaceSourceTurnUnits(database, projectId, sourceTurn.id, result.units, "split", now);
    return Response.json({ structure: getProjectStructure(database, projectId) });
  } catch (error) {
    return Response.json(
      { message: error instanceof Error ? error.message : "切分失败。" },
      { status: 400 },
    );
  }
}
