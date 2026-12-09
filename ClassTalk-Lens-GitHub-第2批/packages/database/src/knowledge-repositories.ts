import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export interface KnowledgeBaseSummary {
  id: string;
  name: string;
  description: string;
  documentCount: number;
  updatedAt: string;
}

export interface KnowledgeDocumentSummary {
  id: string;
  title: string;
  sourceName: string;
  chunkCount: number;
  createdAt: string;
}

export interface KnowledgeHit {
  documentId: string;
  documentTitle: string;
  ordinal: number;
  content: string;
  score: number;
}

export function listKnowledgeBases(database: DatabaseSync): KnowledgeBaseSummary[] {
  return (database.prepare(`SELECT kb.*, COUNT(doc.id) AS document_count
    FROM knowledge_bases kb LEFT JOIN knowledge_documents doc ON doc.knowledge_base_id = kb.id
    GROUP BY kb.id ORDER BY kb.updated_at DESC, kb.name`).all() as Array<Record<string, unknown>>)
    .map((row) => ({ id: String(row.id), name: String(row.name), description: String(row.description),
      documentCount: Number(row.document_count), updatedAt: String(row.updated_at) }));
}

export function createKnowledgeBase(database: DatabaseSync, name: string, description = ""): KnowledgeBaseSummary {
  const cleanName = name.trim();
  if (!cleanName || cleanName.length > 120) throw new Error("知识库名称须为 1–120 个字符。");
  const id = `knowledge_base_${randomUUID()}`;
  const now = new Date().toISOString();
  database.prepare("INSERT INTO knowledge_bases (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
    .run(id, cleanName, description.trim().slice(0, 500), now, now);
  return { id, name: cleanName, description: description.trim().slice(0, 500), documentCount: 0, updatedAt: now };
}

function chunkText(text: string): string[] {
  const paragraphs = text.replace(/\r\n?/g, "\n").split(/\n\s*\n|\n(?=#+\s)/).map((part) => part.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  for (const paragraph of paragraphs) {
    for (let offset = 0; offset < paragraph.length; offset += 700) {
      const piece = paragraph.slice(offset, offset + 700);
      if (current && current.length + piece.length + 1 > 900) {
        chunks.push(current);
        current = "";
      }
      current += (current ? "\n" : "") + piece;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function addKnowledgeDocument(database: DatabaseSync, baseId: string, title: string, sourceName: string, content: string): KnowledgeDocumentSummary {
  if (!database.prepare("SELECT 1 FROM knowledge_bases WHERE id = ?").get(baseId)) throw new Error("知识库不存在。");
  const cleanContent = content.trim();
  if (!cleanContent || cleanContent.length > 200_000) throw new Error("资料内容须为 1–200000 个字符。");
  const cleanTitle = title.trim().slice(0, 160);
  if (!cleanTitle) throw new Error("请填写资料标题。");
  const chunks = chunkText(cleanContent);
  const id = `knowledge_document_${randomUUID()}`;
  const now = new Date().toISOString();
  database.exec("BEGIN IMMEDIATE;");
  try {
    database.prepare("INSERT INTO knowledge_documents (id, knowledge_base_id, title, source_name, content, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(id, baseId, cleanTitle, sourceName.slice(0, 255), cleanContent, now);
    const insert = database.prepare("INSERT INTO knowledge_chunks (id, document_id, ordinal, content) VALUES (?, ?, ?, ?)");
    chunks.forEach((part, index) => insert.run(`knowledge_chunk_${randomUUID()}`, id, index + 1, part));
    database.prepare("UPDATE knowledge_bases SET updated_at = ? WHERE id = ?").run(now, baseId);
    database.exec("COMMIT;");
  } catch (error) {
    database.exec("ROLLBACK;");
    throw error;
  }
  return { id, title: cleanTitle, sourceName, chunkCount: chunks.length, createdAt: now };
}

export function listKnowledgeDocuments(database: DatabaseSync, baseId: string): KnowledgeDocumentSummary[] {
  return (database.prepare(`SELECT doc.id, doc.title, doc.source_name, doc.created_at, COUNT(chunk.id) AS chunk_count
    FROM knowledge_documents doc LEFT JOIN knowledge_chunks chunk ON chunk.document_id = doc.id
    WHERE doc.knowledge_base_id = ? GROUP BY doc.id ORDER BY doc.created_at DESC`).all(baseId) as Array<Record<string, unknown>>)
    .map((row) => ({ id: String(row.id), title: String(row.title), sourceName: String(row.source_name),
      chunkCount: Number(row.chunk_count), createdAt: String(row.created_at) }));
}

export function linkSchemeKnowledgeBase(database: DatabaseSync, schemeId: string, baseId: string | null): void {
  const scheme = database.prepare("SELECT origin, status FROM coding_schemes WHERE id = ?").get(schemeId) as { origin: string; status: string } | undefined;
  if (!scheme || scheme.origin !== "custom" || scheme.status !== "draft") throw new Error("只有自定义框架草稿可以修改知识库关联。");
  if (baseId && !database.prepare("SELECT 1 FROM knowledge_bases WHERE id = ?").get(baseId)) throw new Error("所选知识库不存在。");
  if (!baseId) {
    database.prepare("DELETE FROM scheme_knowledge_bases WHERE scheme_id = ?").run(schemeId);
    return;
  }
  database.prepare(`INSERT INTO scheme_knowledge_bases (scheme_id, knowledge_base_id, linked_at) VALUES (?, ?, ?)
    ON CONFLICT(scheme_id) DO UPDATE SET knowledge_base_id = excluded.knowledge_base_id, linked_at = excluded.linked_at`)
    .run(schemeId, baseId, new Date().toISOString());
}

export function getSchemeKnowledgeBaseId(database: DatabaseSync, schemeId: string): string | null {
  const row = database.prepare("SELECT knowledge_base_id FROM scheme_knowledge_bases WHERE scheme_id = ?")
    .get(schemeId) as { knowledge_base_id: string } | undefined;
  return row?.knowledge_base_id ?? null;
}

function searchTerms(query: string): string[] {
  const normalized = query.toLowerCase().replace(/\s+/g, " ").trim();
  const latin = normalized.match(/[a-z0-9_]{3,}/g) ?? [];
  const chinese = normalized.match(/[\u3400-\u9fff]+/g) ?? [];
  const bigrams = chinese.flatMap((part) => Array.from({ length: Math.max(0, part.length - 1) }, (_, index) => part.slice(index, index + 2)));
  return [...new Set([...latin, ...bigrams])].slice(0, 100);
}

export function retrieveKnowledge(database: DatabaseSync, baseId: string, query: string, limit = 3): KnowledgeHit[] {
  const terms = searchTerms(query);
  if (terms.length === 0) return [];
  const rows = database.prepare(`SELECT doc.id AS document_id, doc.title AS document_title, chunk.ordinal, chunk.content
    FROM knowledge_chunks chunk JOIN knowledge_documents doc ON doc.id = chunk.document_id
    WHERE doc.knowledge_base_id = ?`).all(baseId) as Array<Record<string, unknown>>;
  return rows.map((row) => {
    const content = String(row.content);
    const lower = content.toLowerCase();
    const score = terms.reduce((sum, term) => sum + (lower.includes(term) ? 1 : 0), 0);
    return { documentId: String(row.document_id), documentTitle: String(row.document_title), ordinal: Number(row.ordinal), content, score };
  }).filter((hit) => hit.score > 0).sort((a, b) => b.score - a.score || a.documentId.localeCompare(b.documentId) || a.ordinal - b.ordinal)
    .slice(0, Math.min(Math.max(limit, 1), 5));
}
