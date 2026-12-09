export const structureRuleReleasesMigration = {
  id: "0007_structure_rule_releases",
  sql: `
    CREATE TABLE structure_rule_release_events (
      id TEXT PRIMARY KEY,
      rule_version_id TEXT NOT NULL REFERENCES structure_rule_versions(id),
      action TEXT NOT NULL CHECK (action IN ('publish', 'rollback')),
      target_version_id TEXT REFERENCES structure_rule_versions(id),
      evaluation_id TEXT REFERENCES structure_rule_evaluations(id),
      note TEXT NOT NULL,
      affected_project_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX idx_structure_release_events_rule
      ON structure_rule_release_events(rule_version_id, created_at);
  `,
};
