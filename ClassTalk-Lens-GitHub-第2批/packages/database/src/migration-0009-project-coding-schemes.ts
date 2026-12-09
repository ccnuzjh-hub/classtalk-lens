export const projectCodingSchemesMigration = {
  id: "0009_project_coding_schemes",
  sql: `
    CREATE TABLE project_coding_schemes (
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      scheme_id TEXT NOT NULL REFERENCES coding_schemes(id) ON DELETE RESTRICT,
      scheme_version TEXT NOT NULL,
      selected_at TEXT NOT NULL,
      PRIMARY KEY (project_id, scheme_id)
    );

    CREATE INDEX idx_project_coding_schemes_scheme
      ON project_coding_schemes(scheme_id, scheme_version);
  `,
};
