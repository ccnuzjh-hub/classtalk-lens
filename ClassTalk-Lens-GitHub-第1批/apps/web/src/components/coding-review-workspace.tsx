"use client";

import type {
  CodingReviewItem,
  CodingReviewUpdate,
  ProjectCodingWorkspace,
} from "@classtalk-lens/database";
import Link from "next/link";
import { useMemo, useState } from "react";

interface Draft {
  finalLabelCode: string | null;
}

const uncertainChoice = "__uncertain__";

const dimensionShortNames: Record<string, string> = {
  teacher_question_bloom: "Bloom 提问",
  student_response_solo: "SOLO 回答",
  teacher_feedback_type: "教师反馈",
};

const roleNames: Record<string, string> = {
  question: "提问",
  response: "回答",
  feedback: "反馈",
  other: "其他",
};

function draftForItem(item: CodingReviewItem): Draft {
  return {
    finalLabelCode: item.finalApplicability === "uncertain" ||
      (item.finalApplicability === null && item.aiApplicability === "uncertain")
      ? uncertainChoice
      : item.finalLabels[0]?.code ?? item.aiLabels[0]?.code ?? null,
  };
}

function createDrafts(items: CodingReviewItem[]): Record<string, Draft> {
  return Object.fromEntries(items.map((item) => [item.id, draftForItem(item)]));
}

export function CodingReviewWorkspace({
  projectId,
  initialWorkspace,
}: {
  projectId: string;
  initialWorkspace: ProjectCodingWorkspace;
}) {
  const [workspace, setWorkspace] = useState(initialWorkspace);
  const [drafts, setDrafts] = useState(() => createDrafts(initialWorkspace.items));
  const [dimensionFilter, setDimensionFilter] = useState("all");
  const [reviewFilter, setReviewFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [batchLabelCode, setBatchLabelCode] = useState("");
  const [selectedSchemeIds, setSelectedSchemeIds] = useState(() =>
    initialWorkspace.schemeOptions
      .filter((scheme) => scheme.origin === "custom" && scheme.selected)
      .map((scheme) => scheme.id),
  );
  const [busyKey, setBusyKey] = useState("");
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"success" | "error">("success");

  const summary = useMemo(() => ({
    total: workspace.items.length,
    confirmed: workspace.items.filter((item) => item.reviewStatus === "human_confirmed").length,
    needsReview: workspace.items.filter((item) => item.reviewStatus === "needs_review").length,
    remaining: workspace.items.filter((item) => item.reviewStatus !== "human_confirmed").length,
  }), [workspace.items]);

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return workspace.items.filter((item) =>
      (dimensionFilter === "all" || item.dimensionId === dimensionFilter) &&
      (reviewFilter === "all" ||
        (reviewFilter === "confirmed" && item.reviewStatus === "human_confirmed") ||
        (reviewFilter === "pending" && item.reviewStatus !== "human_confirmed")) &&
      (!query || [item.utteranceId, item.text, item.contextText ?? "", item.speaker]
        .some((value) => value.toLowerCase().includes(query))),
    );
  }, [dimensionFilter, reviewFilter, searchQuery, workspace.items]);
  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visibleItems = filteredItems.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );
  const activeDimension = dimensionFilter === "all"
    ? null
    : workspace.dimensions.find((dimension) => dimension.id === dimensionFilter) ?? null;

  function acceptWorkspace(next: ProjectCodingWorkspace) {
    setWorkspace(next);
    setDrafts(createDrafts(next.items));
    setSelectedItemIds([]);
    setSelectedSchemeIds(next.schemeOptions
      .filter((scheme) => scheme.origin === "custom" && scheme.selected)
      .map((scheme) => scheme.id));
  }

  async function request(init: RequestInit) {
    const response = await fetch(`/api/projects/${projectId}/coding`, init);
    const payload = await response.json() as { workspace?: ProjectCodingWorkspace; message?: string };
    if (!response.ok || !payload.workspace) {
      throw new Error(payload.message ?? "操作失败。");
    }
    acceptWorkspace(payload.workspace);
  }

  async function runCoding() {
    setBusyKey("run");
    setMessage("");
    setMessageType("success");
    try {
      await request({ method: "POST" });
      setMessage("预编码完成。已有人工最终结果保持不变。");
    } catch (error) {
      setMessageType("error");
      setMessage(error instanceof Error ? error.message : "预编码运行失败。");
    } finally {
      setBusyKey("");
    }
  }

  async function runPacoCoding() {
    setBusyKey("paco");
    setMessage("");
    setMessageType("success");
    try {
      const response = await fetch(`/api/projects/${projectId}/coding/paco`, { method: "POST" });
      const payload = await response.json() as { workspace?: ProjectCodingWorkspace; message?: string };
      if (!response.ok || !payload.workspace) throw new Error(payload.message ?? "PACO 编码失败。");
      acceptWorkspace(payload.workspace);
      setMessage("PACO 批量编码完成。已有人工最终结果保持不变；请逐条复核新建议。");
    } catch (error) {
      setMessageType("error");
      setMessage(error instanceof Error ? error.message : "PACO 编码失败。");
    } finally { setBusyKey(""); }
  }

  async function saveSchemeSelection() {
    setBusyKey("schemes");
    setMessage("");
    setMessageType("success");
    try {
      const response = await fetch(`/api/projects/${projectId}/coding/schemes`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ schemeIds: selectedSchemeIds }),
      });
      const payload = await response.json() as { workspace?: ProjectCodingWorkspace; message?: string };
      if (!response.ok || !payload.workspace) {
        throw new Error(payload.message ?? "框架选择保存失败。");
      }
      acceptWorkspace(payload.workspace);
      setMessage("项目编码框架已更新。请重新运行预编码生成对应任务。");
    } catch (error) {
      setMessageType("error");
      setMessage(error instanceof Error ? error.message : "框架选择保存失败。");
    } finally {
      setBusyKey("");
    }
  }

  async function saveUpdates(updates: CodingReviewUpdate[], key: string, success: string) {
    setBusyKey(key);
    setMessage("");
    setMessageType("success");
    try {
      await request({
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      });
      setMessage(success);
    } catch (error) {
      setMessageType("error");
      setMessage(error instanceof Error ? error.message : "复核结果保存失败。");
    } finally {
      setBusyKey("");
    }
  }

  async function saveItem(item: CodingReviewItem) {
    const draft = drafts[item.id];
    if (!draft) return;
    await saveUpdates([{
      assignmentId: item.id,
      finalApplicability: draft.finalLabelCode === uncertainChoice ? "uncertain" : "applicable",
      finalLabelCode: draft.finalLabelCode === uncertainChoice ? null : draft.finalLabelCode,
    }], item.id, `${item.utteranceId} 的人工最终编码已保存。`);
  }

  async function adoptAll() {
    const updates = workspace.items
      .filter((item) => item.reviewStatus !== "human_confirmed" && (item.aiLabels.length > 0 || item.aiApplicability === "uncertain"))
      .map((item): CodingReviewUpdate => ({
        assignmentId: item.id,
        finalApplicability: item.aiApplicability === "uncertain" ? "uncertain" : "applicable",
        finalLabelCode: item.aiApplicability === "uncertain" ? null : item.aiLabels[0]?.code ?? null,
      }));
    if (updates.length === 0) return;
    await saveUpdates(updates, "adopt-all", `已采用 ${updates.length} 条 AI 主分类建议。`);
  }

  function changeDimension(value: string) {
    setDimensionFilter(value);
    setBatchLabelCode("");
    setSelectedItemIds([]);
    setPage(1);
  }

  function toggleSelected(itemId: string) {
    setSelectedItemIds((current) => current.includes(itemId)
      ? current.filter((id) => id !== itemId)
      : [...current, itemId]);
  }

  function selectCurrentPage() {
    setSelectedItemIds((current) => [...new Set([
      ...current,
      ...visibleItems.map((item) => item.id),
    ])]);
  }

  async function adoptSelectedSuggestions() {
    const updates = workspace.items
      .filter((item) => selectedItemIds.includes(item.id))
      .filter((item) => item.reviewStatus !== "human_confirmed" && (item.aiLabels.length > 0 || item.aiApplicability === "uncertain"))
      .map((item): CodingReviewUpdate => ({
        assignmentId: item.id,
        finalApplicability: item.aiApplicability === "uncertain" ? "uncertain" : "applicable",
        finalLabelCode: item.aiApplicability === "uncertain" ? null : item.aiLabels[0]?.code ?? null,
      }));
    if (updates.length === 0) {
      setMessageType("error");
      setMessage("选中项中没有可采用的未复核建议。");
      return;
    }
    await saveUpdates(updates, "adopt-selected", `已采用 ${updates.length} 条选中建议。`);
  }

  async function assignSelectedLabel() {
    if (!activeDimension || !batchLabelCode) return;
    const updates = workspace.items
      .filter((item) => selectedItemIds.includes(item.id) && item.dimensionId === activeDimension.id)
      .map((item): CodingReviewUpdate => ({
        assignmentId: item.id,
        finalApplicability: "applicable",
        finalLabelCode: batchLabelCode,
      }));
    if (updates.length === 0) return;
    const labelName = activeDimension.labels.find((label) => label.code === batchLabelCode)?.name;
    await saveUpdates(
      updates,
      "assign-selected",
      `已将 ${updates.length} 条选中结果设为“${labelName ?? batchLabelCode}”。`,
    );
  }

  return (
    <div className="coding-layout">
      <section className="coding-summary" aria-label="编码复核概况">
        <div><strong>{summary.total}</strong><span>适用编码单元</span></div>
        <div><strong>{summary.confirmed}</strong><span>人工已确认</span></div>
        <div><strong>{summary.remaining}</strong><span>待复核</span></div>
        <div><strong>{summary.needsReview}</strong><span>结构变化后需复核</span></div>
      </section>

      {message && <p className={`form-message form-message-${messageType}`}>{message}</p>}

      {!workspace.structureReady && (
        <section className="panel coding-blocker">
          <strong>暂不能运行正式编码</strong>
          <p>还有 {workspace.unfinishedStructureCount} 个话语单元没有人工最终结构角色，请先返回 P03 完成审核。</p>
        </section>
      )}

      <section className="panel coding-scheme-selector">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">项目编码方案</p>
            <h2>选择本项目使用的框架</h2>
          </div>
          <button className="secondary-button" disabled={busyKey === "schemes"} onClick={saveSchemeSelection} type="button">
            {busyKey === "schemes" ? "正在保存…" : "保存框架选择"}
          </button>
        </div>
        <div className="coding-scheme-options">
          {workspace.schemeOptions.map((scheme) => (
            <label className={scheme.locked ? "coding-scheme-option coding-scheme-option-locked" : "coding-scheme-option"} key={scheme.id}>
              <input
                checked={scheme.locked || selectedSchemeIds.includes(scheme.id)}
                disabled={scheme.locked}
                onChange={(event) => setSelectedSchemeIds((current) =>
                  event.target.checked ? [...current, scheme.id] : current.filter((id) => id !== scheme.id),
                )}
                type="checkbox"
              />
              <span>
                <strong>{scheme.name}</strong>
                <small>{scheme.version} · {scheme.dimensionCount} 个维度 · {scheme.labelCount} 个标签{scheme.locked ? " · 默认启用" : ""}</small>
              </span>
            </label>
          ))}
        </div>
        {!workspace.schemeOptions.some((scheme) => scheme.origin === "custom") && (
          <p className="helper-copy">还没有已发布的自定义框架。<Link href="/frameworks/new">先到 P04 创建并发布 →</Link></p>
        )}
      </section>

      <section className="panel coding-toolbar">
        <div>
          <p className="eyebrow">项目编码运行器</p>
          <h2>内置框架 + 已选择的自定义框架</h2>
          <p>
            当前适配器：{workspace.codingAdapter.name} · {workspace.codingAdapter.provider}
            {workspace.latestRun
              ? `；最近运行：${new Date(workspace.latestRun.completedAt).toLocaleString("zh-CN")} · ${workspace.latestRun.engineVersion}`
              : "；尚未运行预编码。"}
          </p>
        </div>
        <div className="coding-toolbar-actions">
          <button
            className="secondary-button"
            disabled={!workspace.structureReady || Boolean(busyKey)}
            onClick={runCoding}
            type="button"
          >{workspace.latestRun ? "重新运行预编码" : "运行预编码"}</button>
          <button
            className="secondary-button"
            disabled={!workspace.structureReady || Boolean(busyKey)}
            onClick={runPacoCoding}
            type="button"
            title="将符合条件的课堂话语发送至 OpenAI API；服务端需配置 PACO 模型与密钥。"
          >{busyKey === "paco" ? "PACO 编码中…" : "运行 PACO 批量编码"}</button>
          <button
            className="primary-button"
            disabled={summary.remaining === 0 || busyKey === "adopt-all"}
            onClick={adoptAll}
            type="button"
          >批量采用未复核建议</button>
        </div>
        <p className="helper-copy">PACO 批量编码会将符合条件的课堂话语和关系上下文发送至 OpenAI API；请先在服务端配置模型并确认数据可以用于外部处理。</p>
      </section>

      {workspace.items.length > 0 && (
        <section className="coding-review-controls" aria-label="编码筛选与批量工具">
          <div className="coding-filter-row">
            <label className="coding-search-field">
              <span>搜索话语</span>
              <input
                placeholder="输入编号或话语内容"
                type="search"
                value={searchQuery}
                onChange={(event) => { setSearchQuery(event.target.value); setPage(1); setSelectedItemIds([]); }}
              />
            </label>
          <label>
            <span>编码维度</span>
            <select value={dimensionFilter} onChange={(event) => changeDimension(event.target.value)}>
              <option value="all">全部维度</option>
              {workspace.dimensions.map((dimension) => (
                <option key={dimension.id} value={dimension.id}>
                  {dimension.origin === "custom" ? `${dimension.schemeName} · ` : ""}{dimensionShortNames[dimension.code] ?? dimension.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>复核状态</span>
            <select value={reviewFilter} onChange={(event) => { setReviewFilter(event.target.value); setPage(1); setSelectedItemIds([]); }}>
              <option value="all">全部状态</option>
              <option value="pending">待复核</option>
              <option value="confirmed">人工已确认</option>
            </select>
          </label>
            <label>
              <span>每页显示</span>
              <select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }}>
                <option value={25}>25 条</option>
                <option value={50}>50 条</option>
                <option value={100}>100 条</option>
              </select>
            </label>
            <span className="count-badge">筛选命中 {filteredItems.length} 条</span>
          </div>
          <div className="coding-batch-toolbar">
            <div className="coding-selection-actions">
              <strong>已选择 {selectedItemIds.length} 条</strong>
              <button className="text-button" onClick={selectCurrentPage} type="button">选择当前页</button>
              <button className="text-button" disabled={selectedItemIds.length === 0} onClick={() => setSelectedItemIds([])} type="button">清空选择</button>
            </div>
            <div className="coding-batch-actions">
              <button className="secondary-button" disabled={selectedItemIds.length === 0 || busyKey === "adopt-selected"} onClick={adoptSelectedSuggestions} type="button">采用选中建议</button>
              <select aria-label="批量人工最终标签" disabled={!activeDimension} value={batchLabelCode} onChange={(event) => setBatchLabelCode(event.target.value)}>
                <option value="">{activeDimension ? "选择批量最终标签" : "先筛选单一维度"}</option>
                {activeDimension?.labels.map((label) => <option key={label.code} value={label.code}>{label.name}</option>)}
              </select>
              <button className="primary-button" disabled={!activeDimension || !batchLabelCode || selectedItemIds.length === 0 || busyKey === "assign-selected"} onClick={assignSelectedLabel} type="button">应用到选中项</button>
            </div>
          </div>
        </section>
      )}

      {workspace.items.length === 0 ? (
        <section className="empty-state">
          <h2>还没有预编码结果</h2>
          <p>完成 P03 并选择项目框架后点击“运行预编码”，系统会生成内置建议和自定义编码任务。</p>
        </section>
      ) : filteredItems.length === 0 ? (
        <section className="empty-state"><h2>没有符合当前筛选的编码</h2><p>请调整搜索词、编码维度或复核状态。</p></section>
      ) : (
        <>
        <section className="coding-card-list" aria-label="编码复核列表">
          {visibleItems.map((item) => {
            const draft = drafts[item.id];
            const dimension = workspace.dimensions.find((candidate) => candidate.id === item.dimensionId);
            if (!draft || !dimension) return null;
            return (
              <article className="coding-card" key={item.id}>
                <header>
                  <label className="coding-card-selection">
                    <input checked={selectedItemIds.includes(item.id)} onChange={() => toggleSelected(item.id)} type="checkbox" />
                    <span className="sr-only">选择 {item.utteranceId}</span>
                  </label>
                  <div className="coding-item-id">
                    <code>{item.utteranceId}</code>
                    <span>{roleNames[item.structuralRole] ?? item.structuralRole}</span>
                    {dimension.origin === "custom" && <span>{dimension.schemeName}</span>}
                    <span>{dimensionShortNames[item.dimensionCode] ?? item.dimensionName}</span>
                  </div>
                  <span className={`review-badge review-badge-${item.reviewStatus}`}>
                    {item.reviewStatus === "human_confirmed" ? "人工已确认" : item.reviewStatus === "needs_review" ? "需重新复核" : "待复核"}
                  </span>
                </header>
                <div className="coding-source">
                  <p>{item.text}</p>
                  {item.contextText && <small>关系上下文：{item.contextText}</small>}
                </div>
                <div className="coding-review-grid">
                  <section className="ai-suggestion-box">
                    <h3>AI 建议</h3>
                    <strong>{item.aiLabels[0]?.name ?? (item.aiApplicability === "uncertain" ? "n/a · 不确定" : item.aiRationale ? "暂无自动标签，需人工判断" : "请重新运行预编码")}</strong>
                    <p>{item.aiRationale}</p>
                  </section>
                  <section className="human-coding-box">
                    <h3>人工最终编码</h3>
                    <div className="human-coding-fields">
                      <label>
                        <span>最终主分类</span>
                        <select
                          value={draft.finalLabelCode ?? ""}
                          onChange={(event) => setDrafts((current) => ({
                            ...current,
                            [item.id]: { ...draft, finalLabelCode: event.target.value },
                          }))}
                        >
                          <option value="">请选择</option>
                          {dimension.labels.map((label) => (
                            <option key={label.code} value={label.code}>{label.name}</option>
                          ))}
                          {dimension.allowUncertain && <option value={uncertainChoice}>n/a · 不确定（需人工确认）</option>}
                        </select>
                      </label>
                      <button
                        className="primary-button"
                        disabled={
                          busyKey === item.id ||
                          !draft.finalLabelCode
                        }
                        onClick={() => saveItem(item)}
                        type="button"
                      >保存最终编码</button>
                    </div>
                  </section>
                </div>
              </article>
            );
          })}
        </section>
        <nav className="coding-pagination" aria-label="编码结果分页">
          <button className="secondary-button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} type="button">上一页</button>
          <span>第 {currentPage} / {totalPages} 页 · 当前显示 {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filteredItems.length)} 条</span>
          <button className="secondary-button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} type="button">下一页</button>
        </nav>
        </>
      )}
    </div>
  );
}
