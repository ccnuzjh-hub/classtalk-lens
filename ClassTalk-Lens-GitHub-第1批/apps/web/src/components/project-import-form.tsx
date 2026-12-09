"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

interface ParseIssue {
  lineNumber: number;
  line: string;
  message: string;
}

export function ProjectImportForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [issues, setIssues] = useState<ParseIssue[]>([]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setIssues([]);
    try {
      const response = await fetch("/api/projects", {
        method: "POST",
        body: new FormData(event.currentTarget),
      });
      const result = (await response.json()) as {
        projectId?: string;
        message?: string;
        issues?: ParseIssue[];
      };
      if (!response.ok || !result.projectId) {
        setMessage(result.message ?? "项目创建失败。");
        setIssues(result.issues ?? []);
        return;
      }
      router.push(`/projects/${result.projectId}/structure`);
    } catch {
      setMessage("无法连接本地服务，请确认开发服务器仍在运行。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="import-form" onSubmit={submit}>
      <label>
        <span>项目名称</span>
        <input name="name" placeholder="例如：纸桥承重实验" required />
      </label>
      <label>
        <span>粘贴课堂文本</span>
        <textarea
          name="rawText"
          rows={13}
          placeholder={"教师：为什么折过边的纸桥能托住更多积木？\n学生：折边让桥面更难弯曲。\n教师：说得不错。还有哪种折法值得试一试？"}
        />
      </label>
      <div className="form-divider"><span>或</span></div>
      <label>
        <span>上传 TXT 文件</span>
        <input name="file" type="file" accept=".txt,text/plain" />
        <small>UTF-8 文本，最大 2 MB；如果同时粘贴文本，将优先使用粘贴内容。</small>
      </label>

      {message ? <p className="form-message form-message-error">{message}</p> : null}
      {issues.length > 0 ? (
        <ol className="issue-list">
          {issues.map((issue) => (
            <li key={`${issue.lineNumber}:${issue.line}`}>
              第 {issue.lineNumber} 行：{issue.message}
              <code>{issue.line}</code>
            </li>
          ))}
        </ol>
      ) : null}
      <div className="form-actions">
        <button className="primary-button" disabled={busy} type="submit">
          {busy ? "正在解析并生成建议…" : "导入、自动预处理并进入 P03"}
        </button>
      </div>
    </form>
  );
}
