import {
  FrameworkValidationError,
  getCodingFrameworkBundle,
  saveCodingFrameworkDraft,
} from "@classtalk-lens/database";

import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";
type Context = { params: Promise<{ schemeId: string }> };

export async function GET(_request: Request, context: Context) {
  const { schemeId } = await context.params;
  const bundle = getCodingFrameworkBundle(getDatabase(), schemeId);
  if (!bundle) return Response.json({ message: "编码框架不存在。" }, { status: 404 });
  return Response.json({ bundle });
}

export async function PUT(request: Request, context: Context) {
  try {
    const { schemeId } = await context.params;
    const body = await request.json() as { bundle?: unknown };
    if (!body.bundle || typeof body.bundle !== "object" ||
      (body.bundle as { scheme?: { id?: string } }).scheme?.id !== schemeId) {
      return Response.json({ message: "请求中的框架 ID 不匹配。" }, { status: 400 });
    }
    const bundle = saveCodingFrameworkDraft(getDatabase(), body.bundle);
    return Response.json({ bundle });
  } catch (error) {
    return Response.json({
      message: error instanceof Error ? error.message : "编码框架保存失败。",
      issues: error instanceof FrameworkValidationError ? error.issues : undefined,
    }, { status: 400 });
  }
}
