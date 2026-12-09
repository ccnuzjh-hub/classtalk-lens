import { createKnowledgeBase, listKnowledgeBases } from "@classtalk-lens/database";
import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";

export function GET() {
  return Response.json({ bases: listKnowledgeBases(getDatabase()) });
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as { name?: unknown; description?: unknown };
    if (typeof body.name !== "string") throw new Error("请填写知识库名称。");
    const base = createKnowledgeBase(getDatabase(), body.name, typeof body.description === "string" ? body.description : "");
    return Response.json({ base }, { status: 201 });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "知识库创建失败。" }, { status: 400 });
  }
}
