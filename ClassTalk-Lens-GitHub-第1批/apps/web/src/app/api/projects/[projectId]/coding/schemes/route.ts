import { setProjectCustomCodingSchemes } from "@classtalk-lens/database";

import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";

export async function PUT(
  request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  try {
    const { projectId } = await context.params;
    const body = await request.json() as { schemeIds?: unknown };
    if (!Array.isArray(body.schemeIds) || body.schemeIds.some((id) => typeof id !== "string")) {
      return Response.json({ message: "自定义框架选择格式无效。" }, { status: 400 });
    }
    const workspace = setProjectCustomCodingSchemes(
      getDatabase(),
      projectId,
      body.schemeIds as string[],
      new Date().toISOString(),
    );
    return Response.json({ workspace });
  } catch (error) {
    return Response.json({
      message: error instanceof Error ? error.message : "编码框架选择保存失败。",
    }, { status: 400 });
  }
}
