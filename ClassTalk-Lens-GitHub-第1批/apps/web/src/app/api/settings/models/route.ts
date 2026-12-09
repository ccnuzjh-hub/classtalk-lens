import {
  createModelConnection,
  listModelConnections,
  listModelTaskSettings,
  setActiveModelAdapterProfile,
  type CreateModelConnectionInput,
  type ModelTaskType,
} from "@classtalk-lens/database";

import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";

export function GET() {
  const database = getDatabase();
  return Response.json({
    connections: listModelConnections(database),
    settings: listModelTaskSettings(database),
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as Partial<CreateModelConnectionInput>;
    if (
      typeof body.name !== "string" ||
      (body.providerKind !== "openai_compatible" && body.providerKind !== "ollama") ||
      typeof body.baseUrl !== "string" ||
      typeof body.codingModelName !== "string" ||
      (body.secretEnvKey !== null && body.secretEnvKey !== undefined && typeof body.secretEnvKey !== "string")
    ) {
      return Response.json({ message: "模型连接格式无效。" }, { status: 400 });
    }
    return Response.json(createModelConnection(getDatabase(), {
      name: body.name,
      providerKind: body.providerKind,
      baseUrl: body.baseUrl,
      secretEnvKey: body.secretEnvKey ?? null,
      codingModelName: body.codingModelName,
    }, new Date().toISOString()), { status: 201 });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "模型连接创建失败。" }, { status: 400 });
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json() as { taskType?: unknown; profileId?: unknown };
    if ((body.taskType !== "structure" && body.taskType !== "coding") || typeof body.profileId !== "string") {
      return Response.json({ message: "模型适配器设置格式无效。" }, { status: 400 });
    }
    const settings = setActiveModelAdapterProfile(getDatabase(), body.taskType as ModelTaskType, body.profileId, new Date().toISOString());
    return Response.json({ settings });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "模型适配器设置失败。" }, { status: 400 });
  }
}
