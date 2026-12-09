import mammoth from "mammoth";
import { addKnowledgeDocument, listKnowledgeDocuments } from "@classtalk-lens/database";
import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";
type Context = { params: Promise<{ baseId: string }> };

export async function GET(_request: Request, context: Context) {
  const { baseId } = await context.params;
  return Response.json({ documents: listKnowledgeDocuments(getDatabase(), baseId) });
}

export async function POST(request: Request, context: Context) {
  try {
    const { baseId } = await context.params;
    const data = await request.formData();
    const file = data.get("file");
    if (!(file instanceof File) || file.size === 0 || file.size > 2 * 1024 * 1024) {
      throw new Error("请选择不超过 2 MB 的资料文件。");
    }
    const extension = file.name.toLowerCase().match(/\.(docx|txt|md)$/)?.[1];
    if (!extension) throw new Error("仅支持 DOCX、TXT 和 Markdown 资料。");
    const content = extension === "docx"
      ? (await mammoth.extractRawText({ buffer: Buffer.from(await file.arrayBuffer()) })).value
      : await file.text();
    const document = addKnowledgeDocument(getDatabase(), baseId, file.name, file.name, content);
    return Response.json({ document }, { status: 201 });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "资料导入失败。" }, { status: 400 });
  }
}
