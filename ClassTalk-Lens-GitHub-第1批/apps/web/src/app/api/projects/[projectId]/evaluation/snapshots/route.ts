import { evaluateCodingRunOnHoldout } from "@classtalk-lens/database";
import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await context.params;
    const body = await request.json() as { datasetId?: unknown; runId?: unknown };
    if (typeof body.datasetId !== "string" || typeof body.runId !== "string") throw new Error("缺少数据集或运行版本。");
    const database = getDatabase();
    const owner = database.prepare("SELECT project_id FROM evaluation_datasets WHERE id = ?").get(body.datasetId) as
      | { project_id: string } | undefined;
    if (!owner || owner.project_id !== projectId) throw new Error("数据集不属于该项目。");
    const snapshot = evaluateCodingRunOnHoldout(database, body.datasetId, body.runId, new Date().toISOString());
    return Response.json({ snapshot });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "评测失败。" }, { status: 400 });
  }
}
