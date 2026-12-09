import { getProjectStructure, replaceSourceTurnUnits } from "@classtalk-lens/database";
import { mergeSourceTurnUnits } from "@classtalk-lens/text-parser";

import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";
type RouteContext = { params: Promise<{ projectId: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const { projectId } = await context.params;
    const body = (await request.json()) as { sourceTurnId?: unknown };
    if (typeof body.sourceTurnId !== "string") {
      return Response.json({ message: "合并参数无效。" }, { status: 400 });
    }
    const database = getDatabase();
    const structure = getProjectStructure(database, projectId);
    if (!structure) return Response.json({ message: "项目不存在。" }, { status: 404 });
    const sourceTurn = structure.sourceTurns.find((turn) => turn.id === body.sourceTurnId);
    if (!sourceTurn) throw new Error("来源话轮不存在。");
    const units = structure.utteranceUnits.filter((unit) => unit.sourceTurnId === sourceTurn.id);

    const now = new Date().toISOString();
    const result = mergeSourceTurnUnits(sourceTurn, units, now);
    replaceSourceTurnUnits(database, projectId, sourceTurn.id, [result.unit], "merge", now);
    return Response.json({ structure: getProjectStructure(database, projectId) });
  } catch (error) {
    return Response.json(
      { message: error instanceof Error ? error.message : "合并失败。" },
      { status: 400 },
    );
  }
}
