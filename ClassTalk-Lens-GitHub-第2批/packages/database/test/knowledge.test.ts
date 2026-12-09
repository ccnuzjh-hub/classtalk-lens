import { describe, expect, it } from "vitest";
import {
  addKnowledgeDocument,
  createKnowledgeBase,
  linkSchemeKnowledgeBase,
  listKnowledgeDocuments,
  migrateDatabase,
  openDatabase,
  retrieveKnowledge,
} from "../src/index.js";

describe("persistent framework knowledge", () => {
  it("stores documents, retrieves relevant passages and restricts scheme linking to drafts", () => {
    const db = openDatabase(":memory:");
    migrateDatabase(db);
    const base = createKnowledgeBase(db, "纸桥实验参考");
    addKnowledgeDocument(db, base.id, "纸桥课程资料", "paper-bridge.txt", "纸桥的折边能帮助桥面抵抗弯曲。\n\n实验每轮只增加一块积木。");
    expect(listKnowledgeDocuments(db, base.id)).toHaveLength(1);
    const hits = retrieveKnowledge(db, base.id, "折边 纸桥", 2);
    expect(hits[0]?.documentTitle).toBe("纸桥课程资料");
    expect(hits[0]?.content).toContain("折边");
    expect(retrieveKnowledge(db, base.id, "光合作用")).toEqual([]);
    expect(() => linkSchemeKnowledgeBase(db, "builtin_teacher_question_bloom", base.id)).toThrow();
    db.close();
  });
});
