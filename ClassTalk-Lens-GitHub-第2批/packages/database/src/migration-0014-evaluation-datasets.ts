import type { Migration } from "./migrations";

export const evaluationDatasetsMigration: Migration = {
  id: "0014_evaluation_datasets",
  sql: `
    CREATE TABLE evaluation_datasets (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      split_seed TEXT NOT NULL,
      label_universes_json TEXT NOT NULL,
      independence_confirmed INTEGER NOT NULL CHECK (independence_confirmed = 1),
      created_at TEXT NOT NULL
    );
    CREATE TABLE evaluation_cases (
      id TEXT PRIMARY KEY,
      dataset_id TEXT NOT NULL REFERENCES evaluation_datasets(id) ON DELETE CASCADE,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      assignment_id TEXT NOT NULL REFERENCES code_assignments(id) ON DELETE RESTRICT,
      coding_object_id TEXT NOT NULL,
      dimension_id TEXT NOT NULL,
      scheme_version TEXT NOT NULL,
      utterance_id TEXT NOT NULL,
      text_snapshot TEXT NOT NULL,
      gold_label TEXT NOT NULL,
      final_updated_at TEXT NOT NULL,
      split TEXT NOT NULL CHECK (split IN ('calibration', 'holdout')),
      UNIQUE (project_id, assignment_id)
    );
    CREATE INDEX evaluation_cases_dataset_split_idx ON evaluation_cases(dataset_id, split);
    CREATE TABLE evaluation_snapshots (
      id TEXT PRIMARY KEY,
      dataset_id TEXT NOT NULL REFERENCES evaluation_datasets(id) ON DELETE CASCADE,
      run_id TEXT NOT NULL REFERENCES run_records(id) ON DELETE RESTRICT,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (dataset_id, run_id)
    );
  `,
};
