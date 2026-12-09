import mammoth from "mammoth";

import { parseFrameworkDocument } from "@classtalk-lens/text-parser";

export const runtime = "nodejs";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const schemeId = formData.get("schemeId");
    if (!(file instanceof File) || file.size === 0) {
      return Response.json({ message: "请选择编码框架文档。" }, { status: 400 });
    }
    if (typeof schemeId !== "string" || !schemeId.startsWith("custom_scheme_")) {
      return Response.json({ message: "编码框架草稿标识无效。" }, { status: 400 });
    }
    if (file.size > MAX_FILE_SIZE) {
      return Response.json({ message: "编码框架文档不能超过 5 MB。" }, { status: 400 });
    }
    const extension = file.name.toLowerCase().match(/\.(docx|txt|md)$/)?.[1];
    if (!extension) {
      return Response.json({ message: "当前支持 .docx、.txt 和 .md 文档。" }, { status: 400 });
    }
    let text: string;
    if (extension === "docx") {
      const extraction = await mammoth.extractRawText({
        buffer: Buffer.from(await file.arrayBuffer()),
      });
      text = extraction.value;
    } else {
      text = await file.text();
    }
    const result = parseFrameworkDocument({
      text,
      schemeId,
      sourceName: file.name,
      now: new Date().toISOString(),
    });
    return Response.json({ result });
  } catch (error) {
    return Response.json({
      message: error instanceof Error ? error.message : "编码框架文档解析失败。",
    }, { status: 400 });
  }
}
