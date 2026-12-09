import { randomUUID } from "node:crypto";

import {
  applyStructureSuggestion,
  createProjectWithTranscript,
  listProjects,
} from "@classtalk-lens/database";
import type { Project } from "@classtalk-lens/domain";
import { parseTranscript, suggestStructure } from "@classtalk-lens/text-parser";

import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";

export async function GET() {
  return Response.json({ projects: listProjects(getDatabase()) });
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const nameValue = formData.get("name");
    const textValue = formData.get("rawText");
    const fileValue = formData.get("file");
    const name = typeof nameValue === "string" ? nameValue.trim() : "";
    let rawText = typeof textValue === "string" ? textValue.trim() : "";
    let sourceFormat: Project["sourceFormat"] = "text_paste";

    if (!rawText && fileValue instanceof File && fileValue.size > 0) {
      if (fileValue.size > 2 * 1024 * 1024) {
        return Response.json(
          { message: "TXT 文件不能超过 2 MB。", issues: [] },
          { status: 413 },
        );
      }
      rawText = (await fileValue.text()).trim();
      sourceFormat = "txt_upload";
    }
    if (!name) {
      return Response.json(
        { message: "请填写项目名称。", issues: [] },
        { status: 400 },
      );
    }
    if (!rawText) {
      return Response.json(
        { message: "请粘贴课堂文本或选择 TXT 文件。", issues: [] },
        { status: 400 },
      );
    }

    const projectId = `project_${randomUUID()}`;
    const now = new Date().toISOString();
    const parsed = parseTranscript(rawText, { projectId, now });
    if (parsed.issues.length > 0 || parsed.sourceTurns.length === 0) {
      return Response.json(
        {
          message: "文本中存在需要修正的行，尚未创建项目。",
          issues: parsed.issues,
        },
        { status: 422 },
      );
    }

    const project: Project = {
      id: projectId,
      name,
      sourceFormat,
      rawText,
      status: "draft",
      createdAt: now,
      updatedAt: now,
    };
    const database = getDatabase();
    createProjectWithTranscript(
      database,
      project,
      parsed.sourceTurns,
      parsed.utteranceUnits,
    );
    const suggestion = suggestStructure(parsed.sourceTurns, { now });
    applyStructureSuggestion(database, projectId, suggestion, now);

    return Response.json(
      {
        projectId,
        utteranceCount: suggestion.utteranceUnits.length,
        suggestionStats: suggestion.stats,
      },
      { status: 201 },
    );
  } catch (error) {
    return Response.json(
      {
        message: error instanceof Error ? error.message : "项目创建失败。",
        issues: [],
      },
      { status: 500 },
    );
  }
}
