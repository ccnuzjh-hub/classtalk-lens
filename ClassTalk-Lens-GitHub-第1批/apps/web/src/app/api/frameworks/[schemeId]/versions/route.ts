import { createCodingFrameworkVersion } from "@classtalk-lens/database";

import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ schemeId: string }> },
) {
  try {
    const { schemeId } = await context.params;
    const body = await request.json() as { version?: unknown };
    if (typeof body.version !== "string" || !body.version.trim()) {
      return Response.json({ message: "请填写新版本标识。" }, { status: 400 });
    }
    const bundle = createCodingFrameworkVersion(
      getDatabase(),
      schemeId,
      body.version,
      new Date().toISOString(),
    );
    return Response.json({ bundle }, { status: 201 });
  } catch (error) {
    return Response.json({
      message: error instanceof Error ? error.message : "新版本创建失败。",
    }, { status: 400 });
  }
}
