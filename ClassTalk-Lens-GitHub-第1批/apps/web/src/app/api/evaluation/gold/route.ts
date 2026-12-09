import {
  freezeGoldDataset, listGoldDatasets, listGoldLessonReadiness,
  type GoldLessonSelection,
} from "@classtalk-lens/database";
import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";

export async function GET() {
  const database = getDatabase();
  return Response.json({ datasets: listGoldDatasets(database), lessons: listGoldLessonReadiness(database) });
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as Record<string, unknown>;
    if (typeof body.name !== "string" || typeof body.reviewer !== "string" ||
        !Array.isArray(body.lessons) || body.lessons.length > 200 ||
        body.relationsCompleteConfirmed !== true || body.holdoutUnusedConfirmed !== true) {
      throw new Error("金标准数据集参数不完整。");
    }
    const lessons = body.lessons.map((value): GoldLessonSelection => {
      if (!value || typeof value !== "object") throw new Error("课堂分组格式无效。");
      const item = value as Record<string, unknown>;
      if (typeof item.projectId !== "string" ||
          (item.split !== "calibration" && item.split !== "holdout")) {
        throw new Error("课堂分组格式无效。");
      }
      return { projectId: item.projectId, split: item.split };
    });
    const dataset = freezeGoldDataset(getDatabase(), {
      name: body.name, reviewer: body.reviewer, lessons,
      relationsCompleteConfirmed: true, holdoutUnusedConfirmed: true,
    }, new Date().toISOString());
    return Response.json({ dataset }, { status: 201 });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "金标准冻结失败。" }, { status: 400 });
  }
}
