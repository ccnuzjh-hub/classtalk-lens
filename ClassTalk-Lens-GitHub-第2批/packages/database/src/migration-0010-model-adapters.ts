export const modelAdaptersMigration = {
  id: "0010_model_adapters",
  sql: `
    CREATE TABLE model_adapter_profiles (
      id TEXT PRIMARY KEY,
      task_type TEXT NOT NULL CHECK (task_type IN ('structure', 'coding')),
      adapter_kind TEXT NOT NULL CHECK (adapter_kind IN ('local_rules', 'external_chat')),
      name TEXT NOT NULL,
      provider TEXT NOT NULL,
      model_name TEXT NOT NULL,
      prompt_version TEXT,
      configuration_json TEXT NOT NULL DEFAULT '{}',
      available INTEGER NOT NULL DEFAULT 0 CHECK (available IN (0, 1)),
      secret_env_key TEXT,
      description TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE model_task_settings (
      task_type TEXT PRIMARY KEY CHECK (task_type IN ('structure', 'coding')),
      profile_id TEXT NOT NULL REFERENCES model_adapter_profiles(id) ON DELETE RESTRICT,
      updated_at TEXT NOT NULL
    );

    INSERT INTO model_adapter_profiles
      (id, task_type, adapter_kind, name, provider, model_name, prompt_version,
       configuration_json, available, secret_env_key, description, created_at, updated_at)
    VALUES
      ('local_structure_rules_v1', 'structure', 'local_rules',
       '本地结构规则', 'local', 'local_structure_rules_v1', NULL,
       '{"deterministic":true}', 1, NULL,
       '当前 P03 使用的可解释切分、角色和关系规则。',
       '2026-11-17T00:00:00.000Z', '2026-11-17T00:00:00.000Z'),
      ('local_coding_rules_v1', 'coding', 'local_rules',
       '本地可解释编码规则', 'local', 'local_coding_rules_v1', NULL,
       '{"deterministic":true,"weakEvidencePolicy":"human_review"}', 1, NULL,
       '当前 P06 的 Bloom、SOLO、反馈规则与自定义框架相似证据基线。',
       '2026-11-17T00:00:00.000Z', '2026-11-17T00:00:00.000Z'),
      ('external_structure_chat_template', 'structure', 'external_chat',
       '外部对话模型（结构模板）', 'external', '', 'structure_prompt_v1',
       '{"responseFormat":"json"}', 0, 'CLASSTALK_MODEL_API_KEY',
       '预留的供应商无关结构模型接口；配置服务端密钥并实现连接器后才能启用。',
       '2026-11-17T00:00:00.000Z', '2026-11-17T00:00:00.000Z'),
      ('external_coding_chat_template', 'coding', 'external_chat',
       '外部对话模型（编码模板）', 'external', '', 'coding_prompt_v1',
       '{"responseFormat":"json","schemaValidation":true}', 0,
       'CLASSTALK_MODEL_API_KEY',
       '预留的供应商无关编码模型接口；密钥只从服务端环境变量读取。',
       '2026-11-17T00:00:00.000Z', '2026-11-17T00:00:00.000Z');

    INSERT INTO model_task_settings (task_type, profile_id, updated_at)
    VALUES
      ('structure', 'local_structure_rules_v1', '2026-11-17T00:00:00.000Z'),
      ('coding', 'local_coding_rules_v1', '2026-11-17T00:00:00.000Z');
  `,
};
