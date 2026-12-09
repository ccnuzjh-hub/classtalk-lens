export const structureCalibrationMigration = {
  id: "0006_structure_calibration",
  sql: `
    CREATE TABLE structure_correction_cases (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      source_turn_id TEXT NOT NULL REFERENCES source_turns(id) ON DELETE CASCADE,
      suggestion_run_id TEXT NOT NULL REFERENCES run_records(id) ON DELETE CASCADE,
      rule_version_id TEXT NOT NULL REFERENCES structure_rule_versions(id),
      speaker TEXT NOT NULL CHECK (speaker IN ('teacher', 'student', 'other')),
      source_text TEXT NOT NULL,
      context_json TEXT NOT NULL,
      suggestion_json TEXT NOT NULL,
      human_json TEXT NOT NULL,
      correction_types_json TEXT NOT NULL,
      dataset_split TEXT NOT NULL DEFAULT 'calibration'
        CHECK (dataset_split IN ('calibration', 'evaluation')),
      approved INTEGER NOT NULL DEFAULT 0 CHECK (approved IN (0, 1)),
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (project_id, source_turn_id, suggestion_run_id)
    );

    CREATE TABLE structure_rule_evaluations (
      id TEXT PRIMARY KEY,
      candidate_rule_version_id TEXT NOT NULL REFERENCES structure_rule_versions(id),
      baseline_rule_version_id TEXT NOT NULL REFERENCES structure_rule_versions(id),
      status TEXT NOT NULL CHECK (status IN ('completed', 'insufficient_data')),
      case_count INTEGER NOT NULL DEFAULT 0,
      metrics_json TEXT NOT NULL,
      details_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX idx_structure_cases_review
      ON structure_correction_cases(approved, dataset_split, updated_at);
    CREATE INDEX idx_structure_cases_rule
      ON structure_correction_cases(rule_version_id, source_turn_id);
    CREATE INDEX idx_structure_evaluations_candidate
      ON structure_rule_evaluations(candidate_rule_version_id, created_at);
  `,
};
