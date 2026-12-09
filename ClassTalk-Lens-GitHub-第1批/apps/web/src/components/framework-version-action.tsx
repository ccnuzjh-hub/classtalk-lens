"use client";

import type { CodingSchemeBundle } from "@classtalk-lens/domain";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function FrameworkVersionAction({ schemeId }: { schemeId: string }) {
  const router = useRouter();
  const [version, setVersion] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function createVersion() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/frameworks/${schemeId}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version }),
      });
      const payload = await response.json() as { bundle?: CodingSchemeBundle; message?: string };
      if (!response.ok || !payload.bundle) throw new Error(payload.message ?? "新版本创建失败。");
      router.push(`/frameworks/${payload.bundle.scheme.id}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "新版本创建失败。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel framework-version-action">
      <div>
        <p className="eyebrow">版本管理</p>
        <h2>基于当前版本继续修改</h2>
        <p>已发布版本保持只读。系统会复制维度、标签和示例，创建一份关联当前版本的新草稿。</p>
      </div>
      <div className="version-action-form">
        <label><span>新版本标识</span><input placeholder="例如：participation@1.1.0" value={version} onChange={(event) => setVersion(event.target.value)} /></label>
        <button className="primary-button" disabled={busy || !version.trim()} onClick={createVersion} type="button">{busy ? "正在创建…" : "创建新版本草稿"}</button>
      </div>
      {message && <p className="form-message form-message-error">{message}</p>}
    </section>
  );
}
