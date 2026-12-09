import {
  createProjectStatisticsCsv,
  getProjectStatistics,
} from "@classtalk-lens/database";

import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await context.params;
  const statistics = getProjectStatistics(getDatabase(), projectId);
  if (!statistics) {
    return Response.json({ message: "项目不存在。" }, { status: 404 });
  }
  if (statistics.exportRows.length === 0) {
    return Response.json({ message: "还没有可导出的人工最终编码。" }, { status: 409 });
  }

  const filename = `${statistics.project.name}-最终编码.csv`;
  return new Response(createProjectStatisticsCsv(statistics), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "no-store",
    },
  });
}
