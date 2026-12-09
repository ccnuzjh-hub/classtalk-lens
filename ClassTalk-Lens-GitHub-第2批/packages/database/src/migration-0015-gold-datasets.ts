import type { Migration } from "./migrations";

export const goldDatasetsMigration: Migration = {
  id: "0015_gold_datasets",
  sql: `
    CREATE TABLE gold_datasets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      reviewer TEXT NOT NULL,
      schema_version TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE gold_dataset_lessons (
      dataset_id TEXT NOT NULL REFERENCES gold_datasets(id) ON DELETE RESTRICT,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
      split TEXT NOT NULL CHECK (split IN ('calibration', 'holdout')),
      project_name TEXT NOT NULL,
      source_sha256 TEXT NOT NULL,
      snapshot_sha256 TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      unit_count INTEGER NOT NULL CHECK (unit_count > 0),
      relation_count INTEGER NOT NULL CHECK (relation_count >= 0),
      coding_count INTEGER NOT NULL CHECK (coding_count > 0),
      PRIMARY KEY (dataset_id, project_id)
    );

    CREATE INDEX gold_dataset_lessons_split_idx
      ON gold_dataset_lessons(dataset_id, split);
  `,
};
