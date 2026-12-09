import { getModelConnection } from "@classtalk-lens/database";

import { getDatabase } from "@/lib/database";
import { testModelConnection } from "@/lib/openai-compatible";

export const runtime = "nodejs";
type RouteContext = { params: Promise<{ connectionId: string }> };

export async function POST(_request: Request, context: RouteContext) {
  try {
    const { connectionId } = await context.params;
    const connection = getModelConnection(getDatabase(), connectionId);
    if (!connection) return Response.json({ message: "模型连接不存在。" }, { status: 404 });
    return Response.json({ message: await testModelConnection(connection) });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "连接测试失败。" }, { status: 400 });
  }
}
