"use client";

import type {
  ProjectStructure,
  StructureSuggestionRun,
} from "@classtalk-lens/database";
import type {
  DiscourseRelation,
  ProjectStructureSettings,
  RelationType,
  StructureRuleVersion,
  StructuralRole,
  UtteranceUnit,
} from "@classtalk-lens/domain";
import { useState } from "react";

const roleLabels: Record<StructuralRole, string> = {
  question: "提问",
  response: "回答",
  feedback: "反馈",
  other: "其他",
};

const relationLabels: Record<RelationType, string> = {
  responds_to: "回答指向提问",
  feedback_on: "反馈指向回答",
};

interface StructureEditorProps {
  projectId: string;
  initialStructure: ProjectStructure;
  initialSuggestionRun: StructureSuggestionRun | null;
  initialRuleVersions: StructureRuleVersion[];
  initialStructureSettings: ProjectStructureSettings | null;
}

export function StructureEditor({
  projectId,
  initialStructure,
  initialSuggestionRun,
  initialRuleVersions,
  initialStructureSettings,
}: StructureEditorProps) {
  const [structure, setStructure] = useState(initialStructure);
  const [units, setUnits] = useState(initialStructure.utteranceUnits);
  const [relations, setRelations] = useState(initialStructure.relations);
  const [suggestionRun, setSuggestionRun] = useState(initialSuggestionRun);
  const [selectedRuleVersionId, setSelectedRuleVersionId] = useState(
    initialStructureSettings?.selectedRuleVersionId ??
      initialRuleVersions.find((version) => version.status === "published")?.id ??
      "",
  );
  const [splitDrafts, setSplitDrafts] = useState<Record<string, string>>({});
  const [splitReviewTurnId, setSplitReviewTurnId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rolesDirty, setRolesDirty] = useState(false);
  const [relationsDirty, setRelationsDirty] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);

  function applyStructure(next: ProjectStructure) {
    setStructure(next);
    setUnits(next.utteranceUnits);
    setRelations(next.relations);
    setSplitDrafts({});
    setSplitReviewTurnId(null);
    setRolesDirty(false);
    setRelationsDirty(false);
  }

  function updateRole(unitId: string, value: string) {
    const role = value === "" ? null : (value as StructuralRole);
    setUnits((current) => current.map((unit) => unit.id === unitId ? {
      ...unit,
      finalStructuralRole: role,
      reviewStatus: role ? "human_confirmed" : "unreviewed",
    } : unit));
    setRolesDirty(true);
  }

  function acceptSuggestedRole(unitId: string) {
    setUnits((current) => current.map((unit) =>
      unit.id === unitId && unit.aiStructuralRole
        ? {
            ...unit,
            finalStructuralRole: unit.aiStructuralRole,
            reviewStatus: "human_confirmed",
          }
        : unit,
    ));
    setRolesDirty(true);
  }

  function acceptAllSuggestions() {
    if (!suggestionRun?.appliedAt) {
      showMessage("请先把预览明确应用到审核区，再确认其中的角色建议。", true);
      return;
    }
    const suggestedUnits = units.filter((unit) => unit.aiStructuralRole !== null);
    if (suggestedUnits.length === 0) {
      showMessage("当前没有可采用的系统建议。", true);
      return;
    }
    setUnits((current) => current.map((unit) => unit.aiStructuralRole ? {
      ...unit,
      finalStructuralRole: unit.aiStructuralRole,
      reviewStatus: "human_confirmed",
    } : unit));
    setRolesDirty(true);
    showMessage("已采用全部角色建议；请逐条核查并点击“保存角色”。指向关系在第二步单独确认。");
  }

  function relationDefaults() {
    const response = units.find((unit) => unit.finalStructuralRole === "response");
    const question = units.find((unit) => unit.finalStructuralRole === "question");
    const feedback = units.find((unit) => unit.finalStructuralRole === "feedback");
    const hasResponseLink = response && question && relations.some((relation) =>
      relation.relationType === "responds_to" &&
      relation.sourceUtteranceUnitId === response.id &&
      relation.targetUtteranceUnitId === question.id,
    );
    const hasFeedbackLink = feedback && response && relations.some((relation) =>
      relation.relationType === "feedback_on" &&
      relation.sourceUtteranceUnitId === feedback.id &&
      relation.targetUtteranceUnitId === response.id,
    );
    if (response && question && !hasResponseLink) {
      return { source: response.id, target: question.id, type: "responds_to" as const };
    }
    if (feedback && response && !hasFeedbackLink) {
      return { source: feedback.id, target: response.id, type: "feedback_on" as const };
    }
    return { source: units[0]?.id ?? "", target: units[1]?.id ?? units[0]?.id ?? "", type: "responds_to" as const };
  }

  function addRelation() {
    if (!canReviewRelations) return;
    if (units.length < 2) {
      showMessage("至少需要两个话语单元才能建立关系。", true);
      return;
    }
    const defaults = relationDefaults();
    const now = new Date().toISOString();
    setRelations((current) => [...current, {
      id: `relation_${crypto.randomUUID()}`,
      projectId,
      sourceUtteranceUnitId: defaults.source,
      targetUtteranceUnitId: defaults.target,
      relationType: defaults.type,
      active: true,
      aiSuggested: false,
      reviewStatus: "human_confirmed",
      runId: null,
      createdAt: now,
      updatedAt: now,
    }]);
    setRelationsDirty(true);
  }

  function updateRelation(id: string, changes: Partial<DiscourseRelation>) {
    setRelations((current) => current.map((relation) =>
      relation.id === id ? { ...relation, ...changes } : relation,
    ));
    setRelationsDirty(true);
  }

  function removeRelation(id: string) {
    setRelations((current) => current.filter((relation) => relation.id !== id));
    setRelationsDirty(true);
  }

  function showMessage(nextMessage: string, error = false) {
    setMessage(nextMessage);
    setIsError(error);
  }

  async function requestStructure(url: string, options: RequestInit) {
    setBusy(true);
    showMessage("");
    try {
      const response = await fetch(url, options);
      const result = (await response.json()) as { structure?: ProjectStructure; message?: string };
      if (!response.ok || !result.structure) {
        showMessage(result.message ?? "操作失败。", true);
        return false;
      }
      applyStructure(result.structure);
      showMessage("已保存，后续编码将使用这版话语结构。");
      return true;
    } catch {
      showMessage("无法连接本地服务，请确认开发服务器仍在运行。", true);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function roleUpdates() {
    return units.map((unit) => ({
      id: unit.id,
      finalStructuralRole: unit.finalStructuralRole,
      reviewStatus: unit.reviewStatus,
    }));
  }

  async function saveRoles() {
    setBusy(true);
    showMessage("");
    try {
      const response = await fetch(`/api/projects/${projectId}/structure`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "roles", units: roleUpdates() }),
      });
      const result = (await response.json()) as {
        structure?: ProjectStructure;
        invalidatedRelationCount?: number;
        message?: string;
      };
      if (!response.ok || !result.structure) {
        showMessage(result.message ?? "角色保存失败。", true);
        return;
      }
      setStructure(result.structure);
      setUnits(result.structure.utteranceUnits);
      if (!relationsDirty) setRelations(result.structure.relations);
      setRolesDirty(false);
      setSplitReviewTurnId(null);
      const invalidated = result.invalidatedRelationCount ?? 0;
      showMessage(`角色已保存。${invalidated > 0 ? `${invalidated} 条不再适用的旧关系已停用。` : ""}请在第二步核查指向关系。`);
    } catch {
      showMessage("无法连接本地服务，请确认开发服务器仍在运行。", true);
    } finally {
      setBusy(false);
    }
  }

  async function saveRelations() {
    if (!canReviewRelations) {
      showMessage("请先保存并确认全部话语角色，再审核指向关系。", true);
      return;
    }
    const success = await requestStructure(`/api/projects/${projectId}/structure`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "relations",
        units: roleUpdates(),
        relations,
      }),
    });
    if (success) showMessage("指向关系已保存并确认。后续编码将使用这版结构。");
  }

  async function generateSuggestions() {
    if (rolesDirty || relationsDirty) {
      showMessage("请先保存当前角色和关系修改，再重新生成系统建议。", true);
      return;
    }
    setBusy(true);
    showMessage("");
    try {
      const response = await fetch(`/api/projects/${projectId}/structure/suggestions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ruleVersionId: selectedRuleVersionId }),
      });
      const result = (await response.json()) as {
        structure?: ProjectStructure;
        suggestionRun?: StructureSuggestionRun;
        message?: string;
      };
      if (!response.ok || !result.structure || !result.suggestionRun) {
        showMessage(result.message ?? "自动结构建议生成失败。", true);
        return;
      }
      applyStructure(result.structure);
      setSuggestionRun(result.suggestionRun);
      showMessage("新建议预览已生成，当前人工结构没有改变。请先比较差异，再决定是否应用。", false);
    } catch {
      showMessage("无法连接本地服务，请确认开发服务器仍在运行。", true);
    } finally {
      setBusy(false);
    }
  }

  async function applySuggestionPreview() {
    if (!suggestionRun || suggestionRun.appliedAt) return;
    if (rolesDirty || relationsDirty) {
      showMessage("请先保存当前角色和关系修改，再应用结构建议预览。", true);
      return;
    }
    setBusy(true);
    showMessage("");
    try {
      const response = await fetch(`/api/projects/${projectId}/structure/suggestions`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runId: suggestionRun.runId }),
      });
      const result = (await response.json()) as {
        structure?: ProjectStructure;
        suggestionRun?: StructureSuggestionRun;
        message?: string;
      };
      if (!response.ok || !result.structure || !result.suggestionRun) {
        showMessage(result.message ?? "应用结构建议失败。", true);
        return;
      }
      applyStructure(result.structure);
      setSuggestionRun(result.suggestionRun);
      showMessage("预览已进入审核区。相同单元的人工最终角色仍然保留；结构差异请重新核查。", false);
    } catch {
      showMessage("无法连接本地服务，请确认开发服务器仍在运行。", true);
    } finally {
      setBusy(false);
    }
  }

  async function splitUnit(unit: UtteranceUnit) {
    if (rolesDirty || relationsDirty) {
      showMessage("请先保存角色和关系修改，再执行切分。", true);
      return;
    }
    const sourceTurn = structure.sourceTurns.find((turn) => turn.id === unit.sourceTurnId);
    if (!sourceTurn) return;
    const draft = splitDrafts[sourceTurn.id] ?? sourceTurn.originalText;
    const parts = draft.split("|");
    if (parts.length < 2) {
      showMessage("请在需要拆开的边界输入竖线 |。", true);
      return;
    }
    const success = await requestStructure(`/api/projects/${projectId}/structure/split`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ unitId: unit.id, parts }),
    });
    if (success) {
      setSplitReviewTurnId(sourceTurn.id);
      showMessage("切分已保存。请逐个指定新单元的功能角色，再检查对应的指向关系。");
    }
  }

  async function mergeTurn(sourceTurnId: string) {
    if (rolesDirty || relationsDirty) {
      showMessage("请先保存角色和关系修改，再执行合并。", true);
      return;
    }
    await requestStructure(`/api/projects/${projectId}/structure/merge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sourceTurnId }),
    });
  }

  function unitOption(unit: UtteranceUnit) {
    const effectiveRole = unit.finalStructuralRole ?? unit.aiStructuralRole;
    const role = effectiveRole ? roleLabels[effectiveRole] : "未定角色";
    const excerpt = unit.text.length > 30 ? `${unit.text.slice(0, 30)}…` : unit.text;
    return `${unit.utteranceId} · ${role} · ${excerpt}`;
  }

  const sortedUnits = [...units].sort((left, right) =>
    left.utteranceId.localeCompare(right.utteranceId, "zh-CN", { numeric: true }),
  );
  const unitIdById = new Map(units.map((unit) => [unit.id, unit.utteranceId]));
  const sortedRelations = [...relations].sort((left, right) => {
    const sourceOrder = (unitIdById.get(left.sourceUtteranceUnitId) ?? "")
      .localeCompare(unitIdById.get(right.sourceUtteranceUnitId) ?? "", "zh-CN", { numeric: true });
    return sourceOrder || (unitIdById.get(left.targetUtteranceUnitId) ?? "")
      .localeCompare(unitIdById.get(right.targetUtteranceUnitId) ?? "", "zh-CN", { numeric: true });
  });

  const pendingSuggestionCount = units.filter(
    (unit) => unit.aiStructuralRole !== null && unit.finalStructuralRole === null,
  ).length;
  const pendingRoleCount = units.filter((unit) => unit.finalStructuralRole === null).length;
  const pendingRelationCount = relations.filter((relation) => relation.reviewStatus !== "human_confirmed").length;
  const canReviewRelations = !rolesDirty && pendingRoleCount === 0;
  const selectedRuleVersion = initialRuleVersions.find(
    (version) => version.id === selectedRuleVersionId,
  );
  const currentUnitSignature = units
    .map((unit) => `${unit.id}:${unit.text}`)
    .join("|");
  const previewUnitSignature = suggestionRun?.utteranceUnits
    .map((unit) => `${unit.id}:${unit.text}`)
    .join("|") ?? "";
  const previewChangesStructure = suggestionRun !== null &&
    currentUnitSignature !== previewUnitSignature;
  const previewRoleDifferenceCount = suggestionRun?.utteranceUnits.filter((candidate) => {
    const current = units.find((unit) => unit.id === candidate.id && unit.text === candidate.text);
    const currentRole = current?.finalStructuralRole ?? current?.aiStructuralRole ?? null;
    return currentRole !== candidate.aiStructuralRole;
  }).length ?? 0;
  const previewChangedTurns = suggestionRun && !suggestionRun.appliedAt
    ? structure.sourceTurns.filter((turn) => {
        const currentSignature = units
          .filter((unit) => unit.sourceTurnId === turn.id)
          .map((unit) => `${unit.utteranceId}:${unit.text}:${unit.finalStructuralRole ?? unit.aiStructuralRole ?? "unset"}`)
          .join("|");
        const proposedSignature = suggestionRun.utteranceUnits
          .filter((unit) => unit.sourceTurnId === turn.id)
          .map((unit) => `${unit.utteranceId}:${unit.text}:${unit.aiStructuralRole ?? "unset"}`)
          .join("|");
        return currentSignature !== proposedSignature;
      })
    : [];

  return (
    <div className="review-workspace">
      <section className="suggestion-banner" aria-labelledby="suggestion-heading">
        <div>
          <div className="suggestion-title-row">
            <span className="system-badge">结构规则版本</span>
            <span className="muted-text">
              {suggestionRun
                ? `最近运行：${suggestionRun.ruleVersionId} · 引擎 ${suggestionRun.engineVersion} · ${new Date(suggestionRun.generatedAt).toLocaleString("zh-CN")}`
                : "尚未运行"}
            </span>
          </div>
          <div className="rule-selector-row">
            <label>
              <span className="sr-only">选择结构规则版本</span>
              <select
                value={selectedRuleVersionId}
                onChange={(event) => setSelectedRuleVersionId(event.target.value)}
              >
                {initialRuleVersions.map((version) => (
                  <option key={version.id} value={version.id}>
                    {version.version} · {version.status === "published" ? "已发布" : "候选版"}
                  </option>
                ))}
              </select>
            </label>
            {selectedRuleVersion ? (
              <span className={`rule-status rule-status-${selectedRuleVersion.status}`}>
                {selectedRuleVersion.status === "published" ? "已发布" : "候选版"}
              </span>
            ) : null}
          </div>
          <h2 id="suggestion-heading">{selectedRuleVersion?.name ?? "结构规则"}</h2>
          {selectedRuleVersion ? <p className="rule-description">{selectedRuleVersion.description}</p> : null}
          {suggestionRun ? (
            <p>
              系统检查了 {suggestionRun.stats.sourceTurnCount} 个来源话轮，建议形成 {suggestionRun.stats.utteranceUnitCount} 个话语单元、
              切分 {suggestionRun.stats.splitSourceTurnCount} 个话轮，并建立 {suggestionRun.stats.relationCount} 条关系。
              {suggestionRun.appliedAt
                ? pendingSuggestionCount > 0
                  ? ` 当前还有 ${pendingSuggestionCount} 个角色待人工确认。`
                  : " 当前角色均已有人工结果。"
                : ` 这是只读预览：${previewChangesStructure ? "话语切分与当前结构不同" : "话语切分与当前结构一致"}，${previewRoleDifferenceCount} 个角色建议存在差异。`}
            </p>
          ) : (
            <p>先生成只读预览。预览不会改变当前话语单元、关系或人工最终结果。</p>
          )}
          <p>应用预览只放入 AI 建议，不等于保存人工标注。先在步骤 1 保存角色，再在步骤 2 保存指向关系。</p>
        </div>
        <div className="suggestion-actions">
          <button className="secondary-button" disabled={busy} type="button" onClick={generateSuggestions}>
            {busy ? "正在生成…" : "使用所选版本生成预览"}
          </button>
          {suggestionRun && !suggestionRun.appliedAt ? (
            <button className="primary-button" disabled={busy} type="button" onClick={applySuggestionPreview}>
              应用 AI 预览（非人工保存）
            </button>
          ) : null}
          {suggestionRun?.appliedAt ? (
            <button className="primary-button" disabled={busy || pendingSuggestionCount === 0} type="button" onClick={acceptAllSuggestions}>
              采用全部角色建议（待保存）
            </button>
          ) : null}
        </div>
      </section>

      {suggestionRun && !suggestionRun.appliedAt ? (
        <section className="preview-comparison" aria-labelledby="preview-comparison-heading">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">只读预览</p>
              <h2 id="preview-comparison-heading">当前人工结构与新建议的差异</h2>
            </div>
            <span className="count-badge">{previewChangedTurns.length} 个话轮有差异</span>
          </div>
          {previewChangedTurns.length === 0 ? (
            <p className="muted-text">所选规则版本与当前结构没有检测到差异。</p>
          ) : (
            <div className="preview-turn-list">
              {previewChangedTurns.map((turn) => {
                const currentTurnUnits = units.filter((unit) => unit.sourceTurnId === turn.id);
                const proposedTurnUnits = suggestionRun.utteranceUnits.filter(
                  (unit) => unit.sourceTurnId === turn.id,
                );
                return (
                  <article className="preview-turn" key={turn.id}>
                    <div className="preview-turn-heading">
                      <span className={`speaker-badge speaker-${turn.speaker}`}>{turn.speakerDisplay}</span>
                      <span>T{String(turn.sourceTurnNumber).padStart(3, "0")} · {turn.originalText}</span>
                    </div>
                    <div className="preview-columns">
                      <div>
                        <h3>当前结构</h3>
                        {currentTurnUnits.map((unit) => (
                          <p key={unit.id}>
                            <code>{unit.utteranceId}</code>
                            <span>{unit.finalStructuralRole ? roleLabels[unit.finalStructuralRole] : unit.aiStructuralRole ? `${roleLabels[unit.aiStructuralRole]}（未确认）` : "未定角色"}</span>
                            {unit.text}
                          </p>
                        ))}
                      </div>
                      <div>
                        <h3>{suggestionRun.ruleVersionId} 建议</h3>
                        {proposedTurnUnits.map((unit) => (
                          <p key={unit.id}>
                            <code>{unit.utteranceId}</code>
                            <span>{unit.aiStructuralRole ? roleLabels[unit.aiStructuralRole] : "未定角色"}</span>
                            {unit.text}
                          </p>
                        ))}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          <p className="preview-warning">应用预览后，匹配单元的人工最终角色会保留；切分发生变化的单元及相关关系需要重新核查。</p>
        </section>
      ) : null}

      <div className="structure-layout">
      <section className="structure-main" aria-labelledby="utterance-heading">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">步骤 1</p>
            <h2 id="utterance-heading">审核话语单元与结构角色</h2>
            <p className="panel-help">可以分批保存角色；全部 {units.length} 个单元确认后，再审核指向关系。当前还有 {pendingRoleCount} 个角色未确认。</p>
          </div>
          <button className="primary-button" disabled={busy || !rolesDirty} type="button" onClick={saveRoles}>
            {busy ? "正在处理…" : "保存角色"}
          </button>
        </div>

        <div className="turn-list">
          {structure.sourceTurns.map((turn) => {
            const turnUnits = sortedUnits.filter((unit) => unit.sourceTurnId === turn.id);
            return (
              <article className="turn-card" key={turn.id}>
                <div className="turn-source">
                  <div>
                    <span className={`speaker-badge speaker-${turn.speaker}`}>{turn.speakerDisplay}</span>
                    <span>来源第 {turn.sourceLineNumber} 行 · T{String(turn.sourceTurnNumber).padStart(3, "0")}</span>
                  </div>
                  <p>{turn.originalText}</p>
                </div>

                <div className="unit-list">
                  {splitReviewTurnId === turn.id && turnUnits.some((unit) => !unit.finalStructuralRole) ? (
                    <p className="form-message" role="status">切分后请为每个新单元重新选择“提问 / 回答 / 反馈 / 其他”，然后点击“保存角色”。</p>
                  ) : null}
                  {turnUnits.map((unit) => (
                    <div className="unit-row" key={unit.id}>
                      <span className="unit-id">{unit.utteranceId}</span>
                      <div className="unit-content">
                        <p>{unit.text}</p>
                        {unit.aiStructuralRole ? (
                          <div className="unit-suggestion">
                            <span className={`suggestion-state ${unit.finalStructuralRole === null ? "is-pending" : unit.finalStructuralRole === unit.aiStructuralRole ? "is-accepted" : "is-edited"}`}>
                              系统建议：{roleLabels[unit.aiStructuralRole]}
                              {unit.finalStructuralRole === null
                                ? " · 待确认"
                                : unit.finalStructuralRole === unit.aiStructuralRole
                                  ? " · 已采用"
                                  : " · 已人工修改"}
                            </span>
                            {suggestionRun?.appliedAt && suggestionRun.unitReasons[unit.id] ? (
                              <span className="suggestion-reason">{suggestionRun.unitReasons[unit.id]}</span>
                            ) : null}
                            {unit.finalStructuralRole !== unit.aiStructuralRole ? (
                              <button className="text-button" type="button" onClick={() => acceptSuggestedRole(unit.id)}>
                                采用此建议
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                      <label>
                        <span className="sr-only">{unit.utteranceId} 的结构角色</span>
                        <select
                          value={unit.finalStructuralRole ?? ""}
                          onChange={(event) => updateRole(unit.id, event.target.value)}
                        >
                          <option value="">未定角色</option>
                          <option value="question">提问</option>
                          <option value="response">回答</option>
                          <option value="feedback">反馈</option>
                          <option value="other">其他</option>
                        </select>
                      </label>
                    </div>
                  ))}
                </div>

                {turnUnits.length === 1 && /^U\d{3,}$/.test(turnUnits[0]!.utteranceId) ? (
                  <details className="split-control">
                    <summary>这句话包含多个功能？进行切分</summary>
                    <p>在边界输入竖线 |，其他文字和标点必须保持不变。</p>
                    <textarea
                      rows={2}
                      value={splitDrafts[turn.id] ?? turn.originalText}
                      onChange={(event) => setSplitDrafts((current) => ({
                        ...current,
                        [turn.id]: event.target.value,
                      }))}
                    />
                    <button className="secondary-button" disabled={busy} type="button" onClick={() => splitUnit(turnUnits[0]!)}>
                      确认切分
                    </button>
                  </details>
                ) : null}
                {turnUnits.length > 1 ? (
                  <div className="merge-control">
                    <span>该来源话轮已拆成 {turnUnits.length} 个单元。</span>
                    <button className="text-button" disabled={busy} type="button" onClick={() => mergeTurn(turn.id)}>
                      恢复为一个单元
                    </button>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
        <button className="primary-button save-button" disabled={busy || !rolesDirty} type="button" onClick={saveRoles}>
          {busy ? "正在处理…" : "保存本次角色修改"}
        </button>
      </section>

      <aside className="structure-sidebar">
        <section className="panel sticky-panel" aria-labelledby="relation-heading">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">步骤 2</p>
              <h2 id="relation-heading">建立指向关系</h2>
            </div>
            <button className="secondary-button" disabled={busy || !canReviewRelations} type="button" onClick={addRelation}>添加</button>
          </div>
          <p className="panel-help">{canReviewRelations ? "请核查 AI 建议关系并单独保存。" : "先完成并保存全部话语角色，再审核指向关系。"}按来源话语编号 U 递增显示。回答 → 提问；反馈 → 回答。</p>

          <div className="relation-list">
            {relations.length === 0 ? <p className="muted-text">尚未建立关系。</p> : null}
            {sortedRelations.map((relation) => (
              <div className="relation-card" key={relation.id}>
                <strong>{unitIdById.get(relation.sourceUtteranceUnitId) ?? "?"} → {unitIdById.get(relation.targetUtteranceUnitId) ?? "?"}</strong>
                {relation.aiSuggested ? (
                  <div className="relation-suggestion-meta">
                    <span className="system-badge">系统建议</span>
                    <span>{relation.reviewStatus === "human_confirmed" ? "已确认" : "待人工核查"}</span>
                  </div>
                ) : null}
                <label>
                  <span>来源单元</span>
                  <select
                    disabled={!canReviewRelations || busy}
                    value={relation.sourceUtteranceUnitId}
                    onChange={(event) => updateRelation(relation.id, { sourceUtteranceUnitId: event.target.value })}
                  >
                    {sortedUnits.map((unit) => <option key={unit.id} value={unit.id}>{unitOption(unit)}</option>)}
                  </select>
                </label>
                <label>
                  <span>关系</span>
                  <select
                    disabled={!canReviewRelations || busy}
                    value={relation.relationType}
                    onChange={(event) => updateRelation(relation.id, { relationType: event.target.value as RelationType })}
                  >
                    <option value="responds_to">{relationLabels.responds_to}</option>
                    <option value="feedback_on">{relationLabels.feedback_on}</option>
                  </select>
                </label>
                <label>
                  <span>目标单元</span>
                  <select
                    disabled={!canReviewRelations || busy}
                    value={relation.targetUtteranceUnitId}
                    onChange={(event) => updateRelation(relation.id, { targetUtteranceUnitId: event.target.value })}
                  >
                    {sortedUnits.map((unit) => <option key={unit.id} value={unit.id}>{unitOption(unit)}</option>)}
                  </select>
                </label>
                <button className="text-button danger-text" disabled={!canReviewRelations || busy} type="button" onClick={() => removeRelation(relation.id)}>移除关系</button>
              </div>
            ))}
          </div>

          {message ? <p className={`form-message ${isError ? "form-message-error" : "form-message-success"}`}>{message}</p> : null}
          <button className="primary-button save-button" disabled={busy || !canReviewRelations || (!relationsDirty && pendingRelationCount === 0)} type="button" onClick={saveRelations}>
            {busy ? "正在处理…" : "保存并确认指向关系"}
          </button>
        </section>
      </aside>
      </div>
    </div>
  );
}
