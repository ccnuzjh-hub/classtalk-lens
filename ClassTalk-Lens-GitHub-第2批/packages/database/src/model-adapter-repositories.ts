import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export type ModelTaskType = "structure" | "coding";
export type ModelProviderKind = "openai_compatible" | "ollama";

export interface ModelAdapterProfile {
  id: string;
  taskType: ModelTaskType;
  adapterKind: "local_rules" | "external_chat";
  name: string;
  provider: string;
  modelName: string;
  promptVersion: string | null;
  configurationJson: string;
  available: boolean;
  secretEnvKey: string | null;
  secretConfigured: boolean;
  connectionId: string | null;
  description: string;
}

export interface ModelTaskSetting {
  taskType: ModelTaskType;
  activeProfileId: string;
  profiles: ModelAdapterProfile[];
}

export interface ModelConnection {
  id: string;
  name: string;
  providerKind: ModelProviderKind;
  baseUrl: string;
  secretEnvKey: string | null;
  secretConfigured: boolean;
  codingProfileId: string;
  codingModelName: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateModelConnectionInput {
  name: string;
  providerKind: ModelProviderKind;
  baseUrl: string;
  secretEnvKey: string | null;
  codingModelName: string;
}

function profileFromRow(row: Record<string, unknown>): ModelAdapterProfile {
  const secretEnvKey = row.secret_env_key === null ? null : String(row.secret_env_key);
  return {
    id: String(row.id),
    taskType: row.task_type as ModelTaskType,
    adapterKind: row.adapter_kind as ModelAdapterProfile["adapterKind"],
    name: String(row.name),
    provider: String(row.provider),
    modelName: String(row.model_name),
    promptVersion: row.prompt_version === null ? null : String(row.prompt_version),
    configurationJson: String(row.configuration_json),
    available: Number(row.available) === 1,
    secretEnvKey,
    secretConfigured: secretEnvKey ? Boolean(process.env[secretEnvKey]) : true,
    connectionId: row.connection_id === null || row.connection_id === undefined
      ? null
      : String(row.connection_id),
    description: String(row.description),
  };
}

function validateConnectionInput(input: CreateModelConnectionInput): CreateModelConnectionInput {
  const name = input.name.trim();
  const codingModelName = input.codingModelName.trim();
  if (name.length < 2 || name.length > 80) throw new Error("连接名称需要 2–80 个字符。");
  if (!codingModelName || codingModelName.length > 120) throw new Error("请填写有效的编码模型名称。");
  if (input.providerKind !== "openai_compatible" && input.providerKind !== "ollama") {
    throw new Error("暂不支持该接口类型。");
  }
  let parsed: URL;
  try {
    parsed = new URL(input.baseUrl.trim());
  } catch {
    throw new Error("接口地址不是有效 URL。");
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error("接口地址不能包含账号、密码、查询参数或片段。");
  }
  const loopback = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname === "[::1]";
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && loopback)) {
    throw new Error("云端接口必须使用 HTTPS；HTTP 仅允许本机地址。");
  }
  if (input.providerKind === "ollama" && !loopback) {
    throw new Error("本地 Ollama 连接只能使用 localhost 或 127.0.0.1。");
  }
  const secretEnvKey = input.providerKind === "ollama" ? null : input.secretEnvKey?.trim() || null;
  if (input.providerKind !== "ollama" && (!secretEnvKey || !/^[A-Z][A-Z0-9_]{2,79}$/.test(secretEnvKey))) {
    throw new Error("密钥环境变量需使用大写字母、数字和下划线，例如 CLASSTALK_MODEL_API_KEY。");
  }
  return {
    name,
    providerKind: input.providerKind,
    baseUrl: parsed.toString().replace(/\/$/, ""),
    secretEnvKey,
    codingModelName,
  };
}

export function listModelTaskSettings(database: DatabaseSync): ModelTaskSetting[] {
  const profiles = (database.prepare(`
    SELECT * FROM model_adapter_profiles
    ORDER BY task_type, available DESC, adapter_kind, name
  `).all() as Array<Record<string, unknown>>).map(profileFromRow);
  const settings = database.prepare(`
    SELECT task_type, profile_id FROM model_task_settings ORDER BY task_type
  `).all() as Array<{ task_type: ModelTaskType; profile_id: string }>;
  return settings.map((setting) => ({
    taskType: setting.task_type,
    activeProfileId: setting.profile_id,
    profiles: profiles.filter((profile) => profile.taskType === setting.task_type),
  }));
}

export function getActiveModelAdapterProfile(
  database: DatabaseSync,
  taskType: ModelTaskType,
): ModelAdapterProfile {
  const row = database.prepare(`
    SELECT profile.*
    FROM model_task_settings setting
    JOIN model_adapter_profiles profile ON profile.id = setting.profile_id
    WHERE setting.task_type = ? AND profile.task_type = setting.task_type
  `).get(taskType) as Record<string, unknown> | undefined;
  if (!row) throw new Error(`缺少 ${taskType} 模型适配器设置。`);
  return profileFromRow(row);
}

export function setActiveModelAdapterProfile(
  database: DatabaseSync,
  taskType: ModelTaskType,
  profileId: string,
  updatedAt: string,
): ModelTaskSetting[] {
  const profile = database.prepare(`
    SELECT * FROM model_adapter_profiles WHERE id = ? AND task_type = ?
  `).get(profileId, taskType) as Record<string, unknown> | undefined;
  if (!profile) throw new Error("模型适配器不存在或任务类型不匹配。");
  const parsed = profileFromRow(profile);
  if (!parsed.available) throw new Error("该模型适配器尚未实现，不能启用。");
  if (!parsed.secretConfigured) throw new Error(`服务端尚未配置 ${parsed.secretEnvKey}。`);
  database.prepare(`
    UPDATE model_task_settings SET profile_id = ?, updated_at = ?
    WHERE task_type = ?
  `).run(profileId, updatedAt, taskType);
  return listModelTaskSettings(database);
}

export function listModelConnections(database: DatabaseSync): ModelConnection[] {
  return (database.prepare(`
    SELECT connection.*, profile.id AS coding_profile_id,
           profile.model_name AS coding_model_name
    FROM model_connections connection
    JOIN model_adapter_profiles profile
      ON profile.connection_id = connection.id AND profile.task_type = 'coding'
    ORDER BY connection.created_at DESC, connection.name
  `).all() as Array<Record<string, unknown>>).map((row) => {
    const secretEnvKey = row.secret_env_key === null ? null : String(row.secret_env_key);
    return {
      id: String(row.id),
      name: String(row.name),
      providerKind: row.provider_kind as ModelProviderKind,
      baseUrl: String(row.base_url),
      secretEnvKey,
      secretConfigured: secretEnvKey ? Boolean(process.env[secretEnvKey]) : true,
      codingProfileId: String(row.coding_profile_id),
      codingModelName: String(row.coding_model_name),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  });
}

export function getModelConnection(database: DatabaseSync, connectionId: string): ModelConnection | null {
  return listModelConnections(database).find((connection) => connection.id === connectionId) ?? null;
}

export function createModelConnection(
  database: DatabaseSync,
  candidate: CreateModelConnectionInput,
  createdAt: string,
): { connections: ModelConnection[]; settings: ModelTaskSetting[] } {
  const input = validateConnectionInput(candidate);
  const connectionId = `model_connection_${randomUUID()}`;
  const profileId = `external_coding_${randomUUID()}`;
  database.exec("BEGIN IMMEDIATE;");
  try {
    database.prepare(`
      INSERT INTO model_connections
        (id, name, provider_kind, base_url, secret_env_key, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(connectionId, input.name, input.providerKind, input.baseUrl, input.secretEnvKey, createdAt, createdAt);
    database.prepare(`
      INSERT INTO model_adapter_profiles
        (id, task_type, adapter_kind, name, provider, model_name, prompt_version,
         configuration_json, available, secret_env_key, description, created_at,
         updated_at, connection_id)
      VALUES (?, 'coding', 'external_chat', ?, ?, ?, 'coding_prompt_v2',
              ?, 1, ?, ?, ?, ?, ?)
    `).run(
      profileId,
      `${input.name} · P06`,
      input.name,
      input.codingModelName,
      JSON.stringify({
        protocol: "openai_chat_completions",
        baseUrl: input.baseUrl,
        connectionId,
        responseFormat: "json_object",
      }),
      input.secretEnvKey,
      `通过“${input.name}”运行 P06 编码建议；输出仍需经过框架标签白名单和适用条件校验。`,
      createdAt,
      createdAt,
      connectionId,
    );
    database.exec("COMMIT;");
  } catch (error) {
    database.exec("ROLLBACK;");
    throw error;
  }
  return {
    connections: listModelConnections(database),
    settings: listModelTaskSettings(database),
  };
}
