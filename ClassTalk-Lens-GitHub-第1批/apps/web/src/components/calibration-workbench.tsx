"use client";

import type {
  StructureCorrectionCase,
  StructureRuleReleaseEvent,
  StructureRuleEvaluation,
} from "@classtalk-lens/database";
import type { StructureRuleVersion } from "@classtalk-lens/domain";
import { useMemo, useState } from "react";

interface Snapshot {
  units: Array<{ utteranceId: string; text: string; role: string | null }>;
  relations: Array<{
    sourceUtteranceId: string;
    targetUtteranceId: string;
    relationType: string;
  }>;
}

interface CalibrationState {
  cases: StructureCorrectionCase[];
  ruleVersions: StructureRuleVersion[];
  evaluations: StructureRuleEvaluation[];
  releaseEvents: StructureRuleReleaseEvent[];
}

const correctionNames = {
  split: "切分",
  role: "角色",
  relation: "关系",
};

const roleNames: Record<string, string> = {
  question: "提问",
  response: "回答",
  feedback: "反馈",
  other: "其他",
};

function parseSnapshot(value: string): Snapshot {
  return JSON.parse(value) as Snapshot;
}

function percent(value: number) {
  return `${Math.round(value * 100)}%`;
}

function SnapshotView({ value }: { value: string }) {
  const snapshot = parseSnapshot(value);
  return (
    <div className="case-snapshot">
      {snapshot.units.map((unit) => (
        <p key={`${unit.utteranceId}:${unit.text}`}>
          <code>{unit.utteranceId}</code>
          <span>{unit.role ? (roleNames[unit.role] ?? unit.role) : "未定"}</span>
          <span>{unit.text}</span>
        </p>
      ))}
      {snapshot.relations.length > 0 && (
        <small>
          关系：{snapshot.relations.map((relation) =>
            `${relation.sourceUtteranceId} → ${relation.targetUtteranceId}`,
          ).join("；")}
        </small>
      )}
    </div>
  );
}

export function CalibrationWorkbench({ initialState }: { initialState: CalibrationState }) {
  const [state, setState] = useState(initialState);
  const [drafts, setDrafts] = useState(() => Object.fromEntries(
    initialState.cases.map((caseRecord) => [caseRecord.id, {
      approved: caseRecord.approved,
      datasetSplit: caseRecord.datasetSplit,
      note: caseRecord.note,
    }]),
  ));
  const publishedRules = state.ruleVersions.filter((rule) => rule.status === "published");
  const candidates = state.ruleVersions.filter((rule) => rule.status === "candidate");
  const releasedRules = state.ruleVersions.filter(
    (rule) => rule.status === "published" && rule.baseVersionId !== null,
  );
  const archivedRules = state.ruleVersions.filter((rule) => rule.status === "archived");
  const [baseRuleVersionId, setBaseRuleVersionId] = useState(publishedRules[0]?.id ?? "");
  const [busyKey, setBusyKey] = useState("");
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"success" | "error">("success");
  const [releaseDrafts, setReleaseDrafts] = useState<Record<string, {
    note: string;
    confirmed: boolean;
  }>>({});

  const counts = useMemo(() => ({
    pending: state.cases.filter((item) => !item.approved).length,
    calibration: state.cases.filter((item) => item.approved && item.datasetSplit === "calibration").length,
    evaluation: state.cases.filter((item) => item.approved && item.datasetSplit === "evaluation").length,
    candidates: candidates.length,
  }), [state.cases, candidates.length]);

  async function request(url: string, init: RequestInit) {
    const response = await fetch(url, init);
    const payload = await response.json() as CalibrationState & { message?: string };
    if (!response.ok) throw new Error(payload.message ?? "操作失败。");
    setState(payload);
    setDrafts(Object.fromEntries(payload.cases.map((caseRecord) => [caseRecord.id, {
      approved: caseRecord.approved,
      datasetSplit: caseRecord.datasetSplit,
      note: caseRecord.note,
    }])));
  }

  async function saveCase(caseId: string) {
    const draft = drafts[caseId];
    if (!draft) return;
    setBusyKey(caseId);
    setMessage("");
    setMessageType("success");
    try {
      await request("/api/calibration", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseId, ...draft }),
      });
      setMessage("修正案例已保存。");
    } catch (error) {
      setMessageType("error");
      setMessage(error instanceof Error ? error.message : "修正案例保存失败。");
    } finally {
      setBusyKey("");
    }
  }

  async function generateCandidate() {
    setBusyKey("generate");
    setMessage("");
    setMessageType("success");
    try {
      await request("/api/calibration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate_candidate", baseRuleVersionId }),
      });
      setMessage("候选规则版本已生成；它尚未发布，不会自动影响任何项目。");
    } catch (error) {
      setMessageType("error");
      setMessage(error instanceof Error ? error.message : "候选版本生成失败。");
    } finally {
      setBusyKey("");
    }
  }

  async function evaluateCandidate(candidateRuleVersionId: string) {
    setBusyKey(candidateRuleVersionId);
    setMessage("");
    setMessageType("success");
    try {
      await request("/api/calibration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "evaluate_candidate", candidateRuleVersionId }),
      });
      setMessage("候选版本评估完成。");
    } catch (error) {
      setMessageType("error");
      setMessage(error instanceof Error ? error.message : "候选版本评估失败。");
    } finally {
      setBusyKey("");
    }
  }

  function updateReleaseDraft(
    ruleVersionId: string,
    update: Partial<{ note: string; confirmed: boolean }>,
  ) {
    setReleaseDrafts((current) => ({
      ...current,
      [ruleVersionId]: {
        note: current[ruleVersionId]?.note ?? "",
        confirmed: current[ruleVersionId]?.confirmed ?? false,
        ...update,
      },
    }));
  }

  async function publishCandidate(candidateRuleVersionId: string) {
    const draft = releaseDrafts[candidateRuleVersionId];
    setBusyKey(`publish:${candidateRuleVersionId}`);
    setMessage("");
    setMessageType("success");
    try {
      await request("/api/calibration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "publish_candidate",
          candidateRuleVersionId,
          confirmedRuleVersionId: draft?.confirmed ? candidateRuleVersionId : null,
          note: draft?.note ?? "",
        }),
      });
      setMessage("候选规则已发布。基础版本和全部历史运行仍然保留。");
      setReleaseDrafts((current) => ({ ...current, [candidateRuleVersionId]: { note: "", confirmed: false } }));
    } catch (error) {
      setMessageType("error");
      setMessage(error instanceof Error ? error.message : "候选版本发布失败。");
    } finally {
      setBusyKey("");
    }
  }

  async function rollbackRule(ruleVersionId: string) {
    const draft = releaseDrafts[ruleVersionId];
    setBusyKey(`rollback:${ruleVersionId}`);
    setMessage("");
    setMessageType("success");
    try {
      await request("/api/calibration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "rollback_rule",
          ruleVersionId,
          confirmedRuleVersionId: draft?.confirmed ? ruleVersionId : null,
          note: draft?.note ?? "",
        }),
      });
      setMessage("规则版本已回滚；使用该版本的项目已切回基础版本。");
      setReleaseDrafts((current) => ({ ...current, [ruleVersionId]: { note: "", confirmed: false } }));
    } catch (error) {
      setMessageType("error");
      setMessage(error instanceof Error ? error.message : "规则版本回滚失败。");
    } finally {
      setBusyKey("");
    }
  }

  return (
    <div className="calibration-layout">
      <section className="calibration-summary" aria-label="校准概况">
        <div><strong>{counts.pending}</strong><span>待审批案例</span></div>
        <div><strong>{counts.calibration}</strong><span>校准案例</span></div>
        <div><strong>{counts.evaluation}</strong><span>独立评估案例</span></div>
        <div><strong>{counts.candidates}</strong><span>候选版本</span></div>
      </section>

      {message && (
        <p className={`form-message form-message-${messageType}`}>{message}</p>
      )}

      <section className="panel calibration-guide">
        <div className="panel-heading">
          <div><p className="eyebrow">受控校准</p><h2>数据用途必须先分开</h2></div>
        </div>
        <div className="calibration-guide-grid">
          <p><strong>校准集</strong>生成精确覆盖与严格相似模式；泛化要求同一说话人、相同句段数量且逐段相似度不低于 65%。</p>
          <p><strong>评估集</strong>只用于比较基础版与候选版，生成候选时绝不读取，避免把训练成绩当成真实效果。</p>
          <p><strong>人工发布</strong>要求独立评估、发布说明和明确确认；回滚保留历史并把受影响项目切回基础版。</p>
        </div>
      </section>

      <div className="calibration-columns">
        <section className="panel">
          <div className="panel-heading">
            <div><p className="eyebrow">人工修正案例库</p><h2>逐条审批与分组</h2></div>
            <span className="count-badge">{state.cases.length} 条</span>
          </div>
          {state.cases.length === 0 ? (
            <div className="empty-inline">
              <p>还没有修正案例。先在某个项目的 P03 中应用建议，再修改并保存结构。</p>
            </div>
          ) : (
            <div className="correction-case-list">
              {state.cases.map((caseRecord) => {
                const draft = drafts[caseRecord.id];
                if (!draft) return null;
                return (
                  <article className="correction-case" key={caseRecord.id}>
                    <header>
                      <div>
                        <strong>{caseRecord.projectName} · 话轮 {caseRecord.sourceTurnNumber}</strong>
                        <p>{caseRecord.sourceText}</p>
                      </div>
                      <div className="case-tags">
                        {caseRecord.correctionTypes.map((type) => (
                          <span key={type}>{correctionNames[type]}</span>
                        ))}
                      </div>
                    </header>
                    <div className="case-comparison">
                      <div><h3>原建议</h3><SnapshotView value={caseRecord.suggestionJson} /></div>
                      <div><h3>人工最终结果</h3><SnapshotView value={caseRecord.humanJson} /></div>
                    </div>
                    <div className="case-controls">
                      <label className="approval-toggle">
                        <input
                          type="checkbox"
                          checked={draft.approved}
                          onChange={(event) => setDrafts((current) => ({
                            ...current,
                            [caseRecord.id]: { ...draft, approved: event.target.checked },
                          }))}
                        />
                        批准进入数据集
                      </label>
                      <label>
                        <span>数据用途</span>
                        <select
                          value={draft.datasetSplit}
                          onChange={(event) => setDrafts((current) => ({
                            ...current,
                            [caseRecord.id]: {
                              ...draft,
                              datasetSplit: event.target.value as "calibration" | "evaluation",
                            },
                          }))}
                        >
                          <option value="calibration">校准集（用于生成）</option>
                          <option value="evaluation">评估集（只用于测试）</option>
                        </select>
                      </label>
                      <label>
                        <span>审核备注</span>
                        <input
                          value={draft.note}
                          placeholder="可记录判断依据"
                          onChange={(event) => setDrafts((current) => ({
                            ...current,
                            [caseRecord.id]: { ...draft, note: event.target.value },
                          }))}
                        />
                      </label>
                      <button
                        className="secondary-button"
                        disabled={busyKey === caseRecord.id}
                        onClick={() => saveCase(caseRecord.id)}
                        type="button"
                      >保存案例</button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <aside className="calibration-side">
          <section className="panel">
            <div className="panel-heading">
              <div><p className="eyebrow">候选规则</p><h2>生成版本</h2></div>
            </div>
            <label className="stacked-label">
              <span>基础规则版本</span>
              <select value={baseRuleVersionId} onChange={(event) => setBaseRuleVersionId(event.target.value)}>
                {publishedRules.map((rule) => (
                  <option value={rule.id} key={rule.id}>{rule.name} · {rule.version}</option>
                ))}
              </select>
            </label>
            <button
              className="primary-button full-button"
              disabled={!baseRuleVersionId || counts.calibration === 0 || busyKey === "generate"}
              onClick={generateCandidate}
              type="button"
            >由已批准校准案例生成候选版</button>
            <p className="helper-copy">候选版生成后可在 P03 规则选择器中试运行，但不会替换已发布规则。</p>
          </section>

          <section className="panel">
            <div className="panel-heading">
              <div><p className="eyebrow">版本评估</p><h2>与基础版对比</h2></div>
            </div>
            {candidates.length === 0 ? <p className="helper-copy">尚无候选版本。</p> : (
              <div className="candidate-list">
                {candidates.map((candidate) => {
                  const evaluation = state.evaluations.find(
                    (item) => item.candidateRuleVersionId === candidate.id,
                  );
                  return (
                    <article className="candidate-card" key={candidate.id}>
                      <strong>{candidate.version}</strong>
                      <p>{candidate.description}</p>
                      {evaluation && evaluation.status === "completed" ? (
                        <div className="metric-table">
                          <span>指标</span><span>基础版</span><span>候选版</span>
                          <b>切分</b><span>{percent(evaluation.metrics.baseline.splitAccuracy)}</span><span>{percent(evaluation.metrics.candidate.splitAccuracy)}</span>
                          <b>角色</b><span>{percent(evaluation.metrics.baseline.roleAccuracy)}</span><span>{percent(evaluation.metrics.candidate.roleAccuracy)}</span>
                          <b>关系</b><span>{percent(evaluation.metrics.baseline.relationAccuracy)}</span><span>{percent(evaluation.metrics.candidate.relationAccuracy)}</span>
                          <b>整例正确</b><span>{percent(evaluation.metrics.baseline.exactCaseAccuracy)}</span><span>{percent(evaluation.metrics.candidate.exactCaseAccuracy)}</span>
                          <b>校准规则命中</b><span>{percent(evaluation.metrics.baseline.learnedRuleMatchRate ?? 0)}</span><span>{percent(evaluation.metrics.candidate.learnedRuleMatchRate ?? 0)}</span>
                        </div>
                      ) : evaluation ? (
                        <p className="evaluation-warning">尚无已批准的独立评估案例，无法得出效果结论。</p>
                      ) : null}
                      <button
                        className="secondary-button full-button"
                        disabled={busyKey === candidate.id}
                        onClick={() => evaluateCandidate(candidate.id)}
                        type="button"
                      >{evaluation ? "重新评估" : "运行独立评估"}</button>
                      <div className="release-control">
                        <label className="stacked-label">
                          <span>发布说明</span>
                          <textarea
                            rows={2}
                            placeholder="说明为何接受该版本及评估依据"
                            value={releaseDrafts[candidate.id]?.note ?? ""}
                            onChange={(event) => updateReleaseDraft(candidate.id, { note: event.target.value })}
                          />
                        </label>
                        <label className="approval-toggle release-confirm">
                          <input
                            type="checkbox"
                            checked={releaseDrafts[candidate.id]?.confirmed ?? false}
                            onChange={(event) => updateReleaseDraft(candidate.id, { confirmed: event.target.checked })}
                          />
                          我确认发布 {candidate.version}
                        </label>
                        <button
                          className="primary-button full-button"
                          disabled={
                            evaluation?.status !== "completed" ||
                            !releaseDrafts[candidate.id]?.note.trim() ||
                            !releaseDrafts[candidate.id]?.confirmed ||
                            busyKey === `publish:${candidate.id}`
                          }
                          onClick={() => publishCandidate(candidate.id)}
                          type="button"
                        >人工发布候选版</button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel">
            <div className="panel-heading">
              <div><p className="eyebrow">发布与回滚</p><h2>已发布候选版</h2></div>
            </div>
            {releasedRules.length === 0 ? (
              <p className="helper-copy">尚无由候选版人工发布的规则。</p>
            ) : (
              <div className="candidate-list">
                {releasedRules.map((rule) => {
                  const publishEvent = state.releaseEvents.find(
                    (event) => event.ruleVersionId === rule.id && event.action === "publish",
                  );
                  const base = state.ruleVersions.find((item) => item.id === rule.baseVersionId);
                  return (
                    <article className="candidate-card released-card" key={rule.id}>
                      <div className="release-heading">
                        <strong>{rule.version}</strong>
                        <span className="rule-status rule-status-published">已发布</span>
                      </div>
                      <p>基础版本：{base?.version ?? rule.baseVersionId}</p>
                      {publishEvent && <p>发布说明：{publishEvent.note}</p>}
                      <label className="stacked-label rollback-field">
                        <span>回滚原因</span>
                        <textarea
                          rows={2}
                          placeholder="记录回滚原因，便于追溯"
                          value={releaseDrafts[rule.id]?.note ?? ""}
                          onChange={(event) => updateReleaseDraft(rule.id, { note: event.target.value })}
                        />
                      </label>
                      <label className="approval-toggle release-confirm">
                        <input
                          type="checkbox"
                          checked={releaseDrafts[rule.id]?.confirmed ?? false}
                          onChange={(event) => updateReleaseDraft(rule.id, { confirmed: event.target.checked })}
                        />
                        我确认回滚到 {base?.version ?? "基础版本"}
                      </label>
                      <button
                        className="danger-button full-button"
                        disabled={
                          !releaseDrafts[rule.id]?.note.trim() ||
                          !releaseDrafts[rule.id]?.confirmed ||
                          busyKey === `rollback:${rule.id}`
                        }
                        onClick={() => rollbackRule(rule.id)}
                        type="button"
                      >回滚此版本</button>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel">
            <div className="panel-heading">
              <div><p className="eyebrow">审计记录</p><h2>版本操作历史</h2></div>
              <span className="count-badge">{state.releaseEvents.length}</span>
            </div>
            {state.releaseEvents.length === 0 ? <p className="helper-copy">暂无发布或回滚记录。</p> : (
              <div className="release-history">
                {state.releaseEvents.map((event) => {
                  const rule = state.ruleVersions.find((item) => item.id === event.ruleVersionId);
                  const target = state.ruleVersions.find((item) => item.id === event.targetVersionId);
                  return (
                    <article key={event.id}>
                      <strong>{event.action === "publish" ? "发布" : "回滚"} · {rule?.version ?? event.ruleVersionId}</strong>
                      <p>{event.note}</p>
                      <small>
                        {new Date(event.createdAt).toLocaleString("zh-CN")}
                        {event.action === "rollback" && ` · 切回 ${target?.version ?? "基础版"} · 影响 ${event.affectedProjectCount} 个项目`}
                      </small>
                    </article>
                  );
                })}
              </div>
            )}
            {archivedRules.length > 0 && <p className="helper-copy archived-count">已归档版本：{archivedRules.length} 个</p>}
          </section>
        </aside>
      </div>
    </div>
  );
}
