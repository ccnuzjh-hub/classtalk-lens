import {
  FrameworkValidationError,
  listCodingFrameworks,
  saveCodingFrameworkDraft,
} from "@classtalk-lens/database";

import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";

export function GET() {
  return Response.json({ frameworks: listCodingFrameworks(getDatabase()) });
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as { bundle?: unknown };
    const bundle = saveCodingFrameworkDraft(getDatabase(), body.bundle);
    return Response.json({ bundle }, { status: 201 });
  } catch (error) {
    return Response.json({
      message: error instanceof Error ? error.message : "编码框架保存失败。",
      issues: error instanceof FrameworkValidationError ? error.issues : undefined,
    }, { status: 400 });
  }
}
