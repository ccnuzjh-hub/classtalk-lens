import {
  FrameworkValidationError,
  publishCodingFramework,
} from "@classtalk-lens/database";

import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ schemeId: string }> },
) {
  try {
    const { schemeId } = await context.params;
    const body = await request.json() as { confirmed?: boolean };
    if (body.confirmed !== true) {
      return Response.json({ message: "发布前需要明确确认版本将变为只读。" }, { status: 400 });
    }
    const bundle = publishCodingFramework(
      getDatabase(),
      schemeId,
      new Date().toISOString(),
    );
    return Response.json({ bundle });
  } catch (error) {
    return Response.json({
      message: error instanceof Error ? error.message : "编码框架发布失败。",
      issues: error instanceof FrameworkValidationError ? error.issues : undefined,
    }, { status: 400 });
  }
}
