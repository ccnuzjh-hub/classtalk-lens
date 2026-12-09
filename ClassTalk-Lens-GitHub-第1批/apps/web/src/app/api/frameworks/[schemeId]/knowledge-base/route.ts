import { getSchemeKnowledgeBaseId, linkSchemeKnowledgeBase } from "@classtalk-lens/database";
import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";
type Context = { params: Promise<{ schemeId: string }> };

export async function GET(_request: Request, context: Context) {
  const { schemeId } = await context.params;
  return Response.json({ knowledgeBaseId: getSchemeKnowledgeBaseId(getDatabase(), schemeId) });
}

export async function PUT(request: Request, context: Context) {
  try {
    const { schemeId } = await context.params;
    const body = await request.json() as { knowledgeBaseId?: unknown };
    if (body.knowledgeBaseId !== null && typeof body.knowledgeBaseId !== "string") throw new Error("知识库标识无效。");
    linkSchemeKnowledgeBase(getDatabase(), schemeId, body.knowledgeBaseId);
    return Response.json({ knowledgeBaseId: body.knowledgeBaseId });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "知识库关联失败。" }, { status: 400 });
  }
}
