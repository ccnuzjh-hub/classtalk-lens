import { listCodingRunsForEvaluation, listEvaluationDatasets, listEvaluationSnapshots } from "@classtalk-lens/database";
import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";
type Context = { params: Promise<{ projectId: string }> };

export async function GET(_request: Request, context: Context) {
  const { projectId } = await context.params;
  const database = getDatabase();
  const datasets = listEvaluationDatasets(database, projectId);
  return Response.json({ datasets, runs: listCodingRunsForEvaluation(database, projectId),
    snapshots: datasets.flatMap((dataset) => listEvaluationSnapshots(database, dataset.id)) });
}

export async function POST() {
  return Response.json({ message: "单节课内随机划分不能作为独立保留测试集。请使用按整节课分组的金标准课堂集。" },
    { status: 410 });
}
