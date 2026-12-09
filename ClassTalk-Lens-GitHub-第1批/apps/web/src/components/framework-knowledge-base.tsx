"use client";

import { useEffect, useState, type FormEvent } from "react";

type Base = { id: string; name: string; description: string; documentCount: number };
type Document = { id: string; title: string; chunkCount: number };

export function FrameworkKnowledgeBase({ editable, selectedId, onSelect }: {
  editable: boolean;
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const [bases, setBases] = useState<Base[]>([]);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetch("/api/knowledge-bases").then((response) => response.json()).then((data: { bases?: Base[] }) => setBases(data.bases ?? []));
  }, []);
  useEffect(() => {
    if (!selectedId) { setDocuments([]); return; }
    void fetch(`/api/knowledge-bases/${selectedId}/documents`).then((response) => response.json())
      .then((data: { documents?: Document[] }) => setDocuments(data.documents ?? []));
  }, [selectedId]);

  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await fetch("/api/knowledge-bases", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
      const data = await response.json() as { base?: Base; message?: string };
      if (!response.ok || !data.base) throw new Error(data.message ?? "创建失败。");
      setBases((current) => [data.base!, ...current]);
      onSelect(data.base.id);
      setName("");
      setMessage("知识库已创建。请上传资料并保存框架关联。");
    } catch (error) { setMessage(error instanceof Error ? error.message : "创建失败。"); }
    finally { setBusy(false); }
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedId) return;
    const form = event.currentTarget;
    setBusy(true);
    try {
      const response = await fetch(`/api/knowledge-bases/${selectedId}/documents`, { method: "POST", body: new FormData(form) });
      const data = await response.json() as { document?: Document; message?: string };
      if (!response.ok || !data.document) throw new Error(data.message ?? "上传失败。");
      setDocuments((current) => [data.document!, ...current]);
      setBases((current) => current.map((base) => base.id === selectedId ? { ...base, documentCount: base.documentCount + 1 } : base));
      setMessage("资料已保存，运行外部模型编码时将按话语检索相关片段。");
      form.reset();
    } catch (error) { setMessage(error instanceof Error ? error.message : "上传失败。"); }
    finally { setBusy(false); }
  }

  return <section className="panel framework-knowledge-panel">
    <p className="eyebrow">可选 · 持久化知识库</p>
    <h2>编码参考资料</h2>
    <p>选择已有知识库或新建一个。资料长期保存在本地数据库；关联到框架版本后，外部模型编码时检索相关片段并发送给所选模型服务。内置规则编码暂不使用知识库。</p>
    <label className="stacked-label"><span>关联知识库</span>
      <select disabled={!editable || busy} value={selectedId} onChange={(event) => onSelect(event.target.value)}>
        <option value="">不关联知识库</option>
        {bases.map((base) => <option key={base.id} value={base.id}>{base.name}（{base.documentCount} 份资料）</option>)}
      </select>
    </label>
    {editable && <form onSubmit={create} className="knowledge-inline-form">
      <input aria-label="新知识库名称" maxLength={120} onChange={(event) => setName(event.target.value)} placeholder="新知识库名称" required value={name} />
      <button disabled={busy} type="submit">新建知识库</button>
    </form>}
    {selectedId && <>
      <p>已存资料：{documents.length} 份{documents.length > 0 && ` · ${documents.map((doc) => `${doc.title}（${doc.chunkCount} 段）`).join("、")}`}</p>
      <form onSubmit={upload} className="knowledge-inline-form">
        <input accept=".docx,.txt,.md" aria-label="上传知识库资料" name="file" required type="file" />
        <button disabled={busy} type="submit">上传资料</button>
      </form>
      <small>支持 DOCX、TXT、Markdown，单文件不超过 2 MB；上传资料会影响所有引用此知识库的框架。</small>
    </>}
    {message && <p role="status">{message}</p>}
  </section>;
}
