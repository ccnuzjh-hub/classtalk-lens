export const structureRuleVersionsMigration = {
  id: "0005_structure_rule_versions",
  sql: `
    CREATE TABLE structure_rule_versions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      version TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL CHECK (status IN ('candidate', 'published', 'archived')),
      engine_type TEXT NOT NULL CHECK (engine_type IN ('local_rules', 'llm')),
      engine_key TEXT NOT NULL,
      configuration_json TEXT NOT NULL DEFAULT '{}',
      base_version_id TEXT REFERENCES structure_rule_versions(id) ON DELETE SET NULL,
      description TEXT NOT NULL,
      created_at TEXT NOT NULL,
      published_at TEXT
    );

    INSERT INTO structure_rule_versions
      (id, name, version, status, engine_type, engine_key,
       configuration_json, base_version_id, description, created_at, published_at)
    VALUES
      (
        'local_rules_v1',
        '课堂话语结构本地规则基线',
        'local_rules_v1',
        'published',
        'local_rules',
        'local_rules_v1',
        '{"splitStrategy":"feedback_question_boundary","relationStrategy":"nearest_valid_predecessor"}',
        NULL,
        '识别明确问句、学生回答、教师反馈及反馈加追问话轮，并按最近有效前序单元建议关系。',
        '2026-11-16T00:00:00.000Z',
        '2026-11-16T00:00:00.000Z'
      );

    CREATE TABLE project_structure_settings (
      project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
      selected_rule_version_id TEXT NOT NULL REFERENCES structure_rule_versions(id),
      updated_at TEXT NOT NULL
    );

    INSERT INTO project_structure_settings
      (project_id, selected_rule_version_id, updated_at)
    SELECT id, 'local_rules_v1', updated_at FROM projects;

    ALTER TABLE run_records
      ADD COLUMN structure_rule_version_id TEXT REFERENCES structure_rule_versions(id);
    ALTER TABLE run_records
      ADD COLUMN applied_at TEXT;

    UPDATE run_records
    SET structure_rule_version_id = 'local_rules_v1',
        applied_at = completed_at
    WHERE run_type = 'structure' AND status = 'succeeded';

    CREATE INDEX idx_structure_rules_status
      ON structure_rule_versions(status, created_at);
    CREATE INDEX idx_runs_structure_rule
      ON run_records(structure_rule_version_id, created_at);
  `,
};
