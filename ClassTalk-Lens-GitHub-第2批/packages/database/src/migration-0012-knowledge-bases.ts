import type { Migration } from "./migrations";

export const knowledgeBasesMigration: Migration = {
  id: "0012_knowledge_bases",
  sql: `
    CREATE TABLE knowledge_bases (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE knowledge_documents (
      id TEXT PRIMARY KEY,
      knowledge_base_id TEXT NOT NULL REFERENCES knowledge_bases(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      source_name TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE knowledge_chunks (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
      ordinal INTEGER NOT NULL,
      content TEXT NOT NULL,
      UNIQUE(document_id, ordinal)
    );
    CREATE INDEX knowledge_chunks_document_idx ON knowledge_chunks(document_id);
    CREATE TABLE scheme_knowledge_bases (
      scheme_id TEXT PRIMARY KEY REFERENCES coding_schemes(id) ON DELETE CASCADE,
      knowledge_base_id TEXT NOT NULL REFERENCES knowledge_bases(id) ON DELETE RESTRICT,
      linked_at TEXT NOT NULL
    );
  `,
};
