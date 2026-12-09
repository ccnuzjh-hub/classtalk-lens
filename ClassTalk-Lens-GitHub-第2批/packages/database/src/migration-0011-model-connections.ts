export const modelConnectionsMigration = {
  id: "0011_model_connections",
  sql: `
    CREATE TABLE model_connections (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      provider_kind TEXT NOT NULL CHECK (provider_kind IN ('openai_compatible', 'ollama')),
      base_url TEXT NOT NULL,
      secret_env_key TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    ALTER TABLE model_adapter_profiles
      ADD COLUMN connection_id TEXT REFERENCES model_connections(id) ON DELETE SET NULL;

    CREATE INDEX idx_model_profiles_connection
      ON model_adapter_profiles(connection_id, task_type);

    DELETE FROM model_adapter_profiles
    WHERE id IN ('external_structure_chat_template', 'external_coding_chat_template');
  `,
};
