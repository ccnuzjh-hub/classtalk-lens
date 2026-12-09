export const recoverableStructureMigration = {
  id: "0004_recoverable_structure_edits",
  sql: `
    ALTER TABLE utterance_units
      ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1));

    ALTER TABLE discourse_relations
      ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1));

    CREATE INDEX idx_units_project_active
      ON utterance_units(project_id, is_active, source_turn_number, source_segment_number);
    CREATE INDEX idx_relations_project_active
      ON discourse_relations(project_id, is_active, relation_type);
  `,
} as const;
