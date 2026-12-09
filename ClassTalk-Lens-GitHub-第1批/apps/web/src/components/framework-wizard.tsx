"use client";

import type {
  CodingSchemeBundle,
  FrameworkIssue,
  LabelDefinition,
  SchemeDimension,
  SchemeExample,
} from "@classtalk-lens/domain";
import type {
  FrameworkDocumentParseResult,
  FrameworkImportMissingField,
} from "@classtalk-lens/text-parser";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { FrameworkKnowledgeBase } from "./framework-knowledge-base";

const STEPS = ["框架信息", "维度与适用条件", "标签定义", "示例与发布"];
const speakerOptions = [
  ["teacher", "教师"], ["student", "学生"], ["other", "其他"],
] as const;
const roleOptions = [
  ["question", "提问"], ["response", "回答"], ["feedback", "反馈"], ["other", "其他"],
] as const;

function replaceAt<T>(items: T[], index: number, value: T): T[] {
  return items.map((item, itemIndex) => itemIndex === index ? value : item);
}

function normalizeBundle(bundle: CodingSchemeBundle): CodingSchemeBundle {
  const updatedAt = new Date().toISOString();
  const dimensionIds = new Map(bundle.dimensions.map((dimension) => [
    dimension.id,
    `${bundle.scheme.id}:${dimension.code.trim()}`,
  ]));
  const dimensions = bundle.dimensions.map((dimension, index) => ({
    ...dimension,
    id: dimensionIds.get(dimension.id)!,
    schemeId: bundle.scheme.id,
    code: dimension.code.trim(),
    missingValuePolicy: {
      ...dimension.missingValuePolicy,
      allowUncertain: false,
      uncertainMeaning: "不使用不确定分类；证据不足时转人工判断。",
    },
    order: index + 1,
  }));
  const labels = bundle.labels.map((label) => {
    const dimensionId = dimensionIds.get(label.dimensionId) ?? label.dimensionId;
    const siblingLabels = bundle.labels.filter((candidate) => candidate.dimensionId === label.dimensionId);
    return {
      ...label,
      id: `${dimensionId}:${label.code.trim()}`,
      dimensionId,
      code: label.code.trim(),
      order: siblingLabels.indexOf(label) + 1,
    };
  });
  return {
    scheme: { ...bundle.scheme, updatedAt },
    dimensions,
    labels,
    examples: bundle.examples.map((example) => ({
      ...example,
      dimensionId: dimensionIds.get(example.dimensionId) ?? example.dimensionId,
      labelCodes: example.labelCodes.filter((code) =>
        labels.some((label) => label.code === code),
      ),
    })),
  };
}

function emptyDimension(schemeId: string, index: number): SchemeDimension {
  const code = `dimension_${index + 1}`;
  return {
    id: `${schemeId}:${code}`,
    schemeId,
    code,
    name: "",
    researchMeaning: "",
    codingUnit: "utterance",
    applicability: {
      speakerRoles: [],
      structuralRoles: [],
      requiredRelation: null,
      description: "",
      exclusionDescription: "",
    },
    cardinality: "single",
    missingValuePolicy: {
      allowOther: false,
      otherRequiresNote: false,
      allowUncertain: false,
      uncertainMeaning: "信息不足时仍需依据主要功能选择最符合的正式标签。",
      allowNotApplicable: true,
      notApplicableMeaning: "编码对象不满足本维度适用条件。",
    },
    order: index + 1,
  };
}

function emptyLabel(dimensionId: string, index: number): LabelDefinition {
  return {
    id: `${dimensionId}:label_${index + 1}`,
    dimensionId,
    code: `label_${index + 1}`,
    displayName: "",
    order: index + 1,
    operationalDefinition: "",
    inclusionCriteria: "",
    exclusionCriteria: "",
    boundaryRule: "",
    guidanceJson: "{}",
  };
}

function emptyExample(dimension: SchemeDimension, labelCode: string): SchemeExample {
  return {
    id: `scheme_example_${crypto.randomUUID()}`,
    dimensionId: dimension.id,
    type: "few_shot",
    text: "",
    context: null,
    applicability: "applicable",
    labelCodes: labelCode ? [labelCode] : [],
    rationale: "",
    source: "用户编码手册",
    approved: true,
  };
}

function importedFieldHasValue(
  bundle: CodingSchemeBundle,
  missing: FrameworkImportMissingField,
): boolean {
  if (missing.entityId === bundle.scheme.id) {
    const value = bundle.scheme[missing.field as keyof typeof bundle.scheme];
    return typeof value === "string" && value.trim().length > 0;
  }
  const dimension = bundle.dimensions.find((item) => item.id === missing.entityId);
  if (dimension) {
    if (missing.field === "speakerRoles") return dimension.applicability.speakerRoles.length > 0;
    if (missing.field === "structuralRoles") return dimension.applicability.structuralRoles.length > 0;
    if (missing.field === "applicabilityDescription") return Boolean(dimension.applicability.description.trim());
    if (missing.field === "exclusionDescription") return Boolean(dimension.applicability.exclusionDescription.trim());
    const value = dimension[missing.field as keyof SchemeDimension];
    return typeof value === "string" && value.trim().length > 0;
  }
  const label = bundle.labels.find((item) => item.id === missing.entityId);
  if (label) {
    const value = label[missing.field as keyof LabelDefinition];
    return typeof value === "string" && value.trim().length > 0;
  }
  return false;
}

export function FrameworkWizard({
  initialBundle,
  mode,
  initialKnowledgeBaseId = null,
}: {
  initialBundle: CodingSchemeBundle;
  mode: "create" | "edit";
  initialKnowledgeBaseId?: string | null;
}) {
  const router = useRouter();
  const [bundle, setBundle] = useState(initialBundle);
  const [knowledgeBaseId, setKnowledgeBaseId] = useState(initialKnowledgeBaseId ?? "");
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [issues, setIssues] = useState<FrameworkIssue[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [importReport, setImportReport] = useState<FrameworkDocumentParseResult | null>(null);

  const labelsByDimension = useMemo(() => new Map(bundle.dimensions.map((dimension) => [
    dimension.id,
    bundle.labels.filter((label) => label.dimensionId === dimension.id),
  ])), [bundle.dimensions, bundle.labels]);
  const activeMissingFields = useMemo(() => importReport?.missingFields.filter(
    (item) => !importedFieldHasValue(bundle, item),
  ) ?? [], [bundle, importReport]);
  const activeMissingKeys = useMemo(
    () => new Set(activeMissingFields.map((item) => item.key)),
    [activeMissingFields],
  );

  function fieldClass(entityId: string, field: string, base = ""): string {
    return [base, activeMissingKeys.has(`${entityId}:${field}`) ? "import-field-missing" : ""]
      .filter(Boolean)
      .join(" ");
  }

  async function analyzeDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      setIssues([]);
      setMessageIsError(true);
      setMessage("请选择需要解析的编码框架文档。");
      return;
    }
    formData.set("schemeId", bundle.scheme.id);
    setBusy("import");
    setMessage("");
    setMessageIsError(false);
    setIssues([]);
    try {
      const response = await fetch("/api/frameworks/import", { method: "POST", body: formData });
      const payload = await response.json() as {
        result?: FrameworkDocumentParseResult;
        message?: string;
      };
      if (!response.ok || !payload.result) throw new Error(payload.message ?? "编码框架文档解析失败。");
      const result = payload.result;
      setBundle((current) => ({
        ...result.bundle,
        scheme: {
          ...result.bundle.scheme,
          id: current.scheme.id,
          createdAt: current.scheme.createdAt,
        },
      }));
      setImportReport(result);
      setConfirmed(false);
      setStep(result.missingFields[0]?.step ?? 0);
      setMessage(`文档解析完成：识别 ${result.stats.dimensionCount} 个维度、${result.stats.labelCount} 个主标签和 ${result.stats.exampleCount} 个示例。请核对并补齐标红字段。`);
      form.reset();
    } catch (error) {
      setMessageIsError(true);
      setMessage(error instanceof Error ? error.message : "编码框架文档解析失败。");
    } finally {
      setBusy("");
    }
  }

  function updateDimension(index: number, next: SchemeDimension) {
    setBundle((current) => ({ ...current, dimensions: replaceAt(current.dimensions, index, next) }));
  }

  function addDimension() {
    setBundle((current) => {
      const dimension = emptyDimension(current.scheme.id, current.dimensions.length);
      return {
        ...current,
        dimensions: [...current.dimensions, dimension],
        labels: [...current.labels, emptyLabel(dimension.id, 0)],
      };
    });
  }

  function removeDimension(dimension: SchemeDimension) {
    if (bundle.dimensions.length === 1) return;
    setBundle((current) => ({
      ...current,
      dimensions: current.dimensions.filter((item) => item.id !== dimension.id),
      labels: current.labels.filter((label) => label.dimensionId !== dimension.id),
      examples: current.examples.filter((example) => example.dimensionId !== dimension.id),
    }));
  }

  function addLabel(dimension: SchemeDimension) {
    setBundle((current) => {
      const count = current.labels.filter((label) => label.dimensionId === dimension.id).length;
      return { ...current, labels: [...current.labels, emptyLabel(dimension.id, count)] };
    });
  }

  function updateLabel(labelId: string, update: Partial<LabelDefinition>) {
    setBundle((current) => ({
      ...current,
      labels: current.labels.map((label) => label.id === labelId ? { ...label, ...update } : label),
    }));
  }

  function removeLabel(labelId: string, dimensionId: string) {
    if ((labelsByDimension.get(dimensionId)?.length ?? 0) === 1) return;
    setBundle((current) => ({
      ...current,
      labels: current.labels.filter((label) => label.id !== labelId),
      examples: current.examples.map((example) => ({
        ...example,
        labelCodes: example.labelCodes.filter((code) =>
          current.labels.find((label) => label.id === labelId)?.code !== code,
        ),
      })),
    }));
  }

  function addExample() {
    const dimension = bundle.dimensions[0];
    if (!dimension) return;
    const label = labelsByDimension.get(dimension.id)?.[0];
    setBundle((current) => ({
      ...current,
      examples: [...current.examples, emptyExample(dimension, label?.code ?? "")],
    }));
  }

  function updateExample(exampleId: string, update: Partial<SchemeExample>) {
    setBundle((current) => ({
      ...current,
      examples: current.examples.map((example) =>
        example.id === exampleId ? { ...example, ...update } : example,
      ),
    }));
  }

  async function save(publish: boolean) {
    setBusy(publish ? "publish" : "save");
    setMessage("");
    setMessageIsError(false);
    setIssues([]);
    try {
      const normalized = normalizeBundle(bundle);
      const response = await fetch(
        mode === "create" ? "/api/frameworks" : `/api/frameworks/${normalized.scheme.id}`,
        {
          method: mode === "create" ? "POST" : "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bundle: normalized }),
        },
      );
      const payload = await response.json() as {
        bundle?: CodingSchemeBundle;
        message?: string;
        issues?: FrameworkIssue[];
      };
      if (!response.ok || !payload.bundle) {
        setIssues(payload.issues ?? []);
        throw new Error(payload.message ?? "编码框架保存失败。");
      }
      setBundle(payload.bundle);
      const linkResponse = await fetch(`/api/frameworks/${payload.bundle.scheme.id}/knowledge-base`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ knowledgeBaseId: knowledgeBaseId || null }),
      });
      if (!linkResponse.ok) {
        const linkError = await linkResponse.json() as { message?: string };
        throw new Error(linkError.message ?? "知识库关联失败，请重试保存。");
      }
      if (publish) {
        const publishResponse = await fetch(`/api/frameworks/${payload.bundle.scheme.id}/publish`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ confirmed }),
        });
        const publishPayload = await publishResponse.json() as {
          bundle?: CodingSchemeBundle;
          message?: string;
          issues?: FrameworkIssue[];
        };
        if (!publishResponse.ok || !publishPayload.bundle) {
          setIssues(publishPayload.issues ?? []);
          throw new Error(publishPayload.message ?? "发布失败。");
        }
        router.push(`/frameworks/${publishPayload.bundle.scheme.id}`);
      } else {
        setMessage("草稿已保存。所有发布必填项均已通过校验。");
        if (mode === "create") router.push(`/frameworks/${payload.bundle.scheme.id}`);
        else router.refresh();
      }
    } catch (error) {
      setMessageIsError(true);
      setMessage(error instanceof Error ? error.message : "操作失败。");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="framework-wizard">
      <FrameworkKnowledgeBase editable selectedId={knowledgeBaseId} onSelect={setKnowledgeBaseId} />
      <section className="panel framework-import-panel">
        <div>
          <p className="eyebrow">从编码手册开始</p>
          <h2>上传文档并自动回填</h2>
          <p>支持 DOCX、TXT 和 Markdown，最大 5 MB。系统只提取文档明确写出的内容，不会自动发布或长期保存原文件。</p>
        </div>
        <form onSubmit={analyzeDocument}>
          <label><span>编码框架文档</span><input accept=".docx,.txt,.md,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown" name="file" type="file" /></label>
          <button className="primary-button" disabled={Boolean(busy)} type="submit">{busy === "import" ? "正在分析…" : "分析并回填表单"}</button>
        </form>
      </section>

      <nav className="wizard-steps" aria-label="编码框架向导步骤">
        {STEPS.map((name, index) => (
          <button
            className={index === step ? "wizard-step-active" : ""}
            key={name}
            onClick={() => setStep(index)}
            type="button"
          ><span>{index + 1}</span>{name}</button>
        ))}
      </nav>

      <div className="framework-requirements">
        <div><strong>发布必填</strong><span>框架信息、适用条件、每个标签的定义与边界规则。</span></div>
        <div><strong>建议补充</strong><span>正例、反例、上下文和判定理由；越充分，后续编码越准确。</span></div>
      </div>

      {message && <p className={`form-message ${messageIsError ? "form-message-error" : "form-message-success"}`}>{message}</p>}
      {importReport && (
        <section className="framework-import-report" aria-live="polite">
          <div><strong>解析结果待核对</strong><span>{activeMissingFields.length > 0 ? `还有 ${activeMissingFields.length} 个发布必填项需要补充` : "已补齐解析时缺少的发布必填项"}</span></div>
          {importReport.warnings.map((warning) => <p key={warning}>{warning}</p>)}
          {activeMissingFields.length > 0 && <ul>{activeMissingFields.map((item) => <li key={item.key}><button onClick={() => setStep(item.step)} type="button">步骤 {item.step + 1} · {item.label}</button><span>{item.message}</span></li>)}</ul>}
        </section>
      )}
      {issues.length > 0 && (
        <ul className="framework-issues">
          {issues.map((issue, index) => <li key={`${issue.entityId}-${index}`}>{issue.message}</li>)}
        </ul>
      )}

      {step === 0 && (
        <section className="panel wizard-panel">
          <div className="panel-heading"><div><p className="eyebrow">步骤 1 · 发布必填</p><h2>框架基本信息</h2></div></div>
          <div className="framework-form-grid">
            <label className={fieldClass(bundle.scheme.id, "name")}><span>框架名称 *</span><input aria-invalid={activeMissingKeys.has(`${bundle.scheme.id}:name`)} value={bundle.scheme.name} onChange={(event) => setBundle((current) => ({ ...current, scheme: { ...current.scheme, name: event.target.value } }))} /></label>
            <label className={fieldClass(bundle.scheme.id, "version")}><span>版本标识 *</span><input aria-invalid={activeMissingKeys.has(`${bundle.scheme.id}:version`)} placeholder="例如：participation@1.0.0" value={bundle.scheme.version} onChange={(event) => setBundle((current) => ({ ...current, scheme: { ...current.scheme, version: event.target.value } }))} /></label>
            <label className={fieldClass(bundle.scheme.id, "owner")}><span>负责人 *</span><input aria-invalid={activeMissingKeys.has(`${bundle.scheme.id}:owner`)} value={bundle.scheme.owner} onChange={(event) => setBundle((current) => ({ ...current, scheme: { ...current.scheme, owner: event.target.value } }))} /></label>
            <label className={fieldClass(bundle.scheme.id, "purpose", "form-span-full")}><span>研究目的 *</span><textarea aria-invalid={activeMissingKeys.has(`${bundle.scheme.id}:purpose`)} rows={4} value={bundle.scheme.purpose} onChange={(event) => setBundle((current) => ({ ...current, scheme: { ...current.scheme, purpose: event.target.value } }))} /></label>
          </div>
        </section>
      )}

      {step === 1 && (
        <section className="wizard-stack">
          {bundle.dimensions.map((dimension, index) => (
            <article className="panel wizard-panel" key={dimension.id}>
              <div className="panel-heading">
                <div><p className="eyebrow">维度 {index + 1} · 发布必填</p><h2>{dimension.name || "未命名维度"}</h2></div>
                <button className="text-danger-button" disabled={bundle.dimensions.length === 1} onClick={() => removeDimension(dimension)} type="button">移除维度</button>
              </div>
              <div className="framework-form-grid">
                <label><span>稳定代码 *</span><input value={dimension.code} onChange={(event) => updateDimension(index, { ...dimension, code: event.target.value })} /></label>
                <label className={fieldClass(dimension.id, "name")}><span>维度名称 *</span><input aria-invalid={activeMissingKeys.has(`${dimension.id}:name`)} value={dimension.name} onChange={(event) => updateDimension(index, { ...dimension, name: event.target.value })} /></label>
                <label className={fieldClass(dimension.id, "researchMeaning", "form-span-full")}><span>研究含义 *</span><textarea aria-invalid={activeMissingKeys.has(`${dimension.id}:researchMeaning`)} rows={3} value={dimension.researchMeaning} onChange={(event) => updateDimension(index, { ...dimension, researchMeaning: event.target.value })} /></label>
                <fieldset className={fieldClass(dimension.id, "speakerRoles", "form-span-full option-fieldset")}><legend>适用说话人 *</legend>{speakerOptions.map(([value, name]) => <label key={value}><input checked={dimension.applicability.speakerRoles.includes(value)} onChange={(event) => updateDimension(index, { ...dimension, applicability: { ...dimension.applicability, speakerRoles: event.target.checked ? [...dimension.applicability.speakerRoles, value] : dimension.applicability.speakerRoles.filter((role) => role !== value) } })} type="checkbox" />{name}</label>)}</fieldset>
                <fieldset className={fieldClass(dimension.id, "structuralRoles", "form-span-full option-fieldset")}><legend>适用结构角色 *</legend>{roleOptions.map(([value, name]) => <label key={value}><input checked={dimension.applicability.structuralRoles.includes(value)} onChange={(event) => updateDimension(index, { ...dimension, applicability: { ...dimension.applicability, structuralRoles: event.target.checked ? [...dimension.applicability.structuralRoles, value] : dimension.applicability.structuralRoles.filter((role) => role !== value) } })} type="checkbox" />{name}</label>)}</fieldset>
                <label><span>必要关系</span><select value={dimension.applicability.requiredRelation?.type ?? "none"} onChange={(event) => updateDimension(index, { ...dimension, applicability: { ...dimension.applicability, requiredRelation: event.target.value === "none" ? null : { type: event.target.value as "responds_to" | "feedback_on", direction: "outgoing" } } })}><option value="none">无需关系</option><option value="responds_to">responds_to</option><option value="feedback_on">feedback_on</option></select></label>
                <label><span>关系方向</span><select disabled={!dimension.applicability.requiredRelation} value={dimension.applicability.requiredRelation?.direction ?? "outgoing"} onChange={(event) => updateDimension(index, { ...dimension, applicability: { ...dimension.applicability, requiredRelation: dimension.applicability.requiredRelation ? { ...dimension.applicability.requiredRelation, direction: event.target.value as "outgoing" | "incoming" } : null } })}><option value="outgoing">当前话语指向目标</option><option value="incoming">其他话语指向当前话语</option></select></label>
                <label><span>单选或多选 *</span><select value={dimension.cardinality} onChange={(event) => updateDimension(index, { ...dimension, cardinality: event.target.value as "single" | "multiple" })}><option value="single">单选</option><option value="multiple">多选</option></select></label>
                <label className={fieldClass(dimension.id, "applicabilityDescription", "form-span-full")}><span>适用条件说明 *</span><textarea aria-invalid={activeMissingKeys.has(`${dimension.id}:applicabilityDescription`)} rows={2} value={dimension.applicability.description} onChange={(event) => updateDimension(index, { ...dimension, applicability: { ...dimension.applicability, description: event.target.value } })} /></label>
                <label className={fieldClass(dimension.id, "exclusionDescription", "form-span-full")}><span>排除条件 *</span><textarea aria-invalid={activeMissingKeys.has(`${dimension.id}:exclusionDescription`)} rows={2} value={dimension.applicability.exclusionDescription} onChange={(event) => updateDimension(index, { ...dimension, applicability: { ...dimension.applicability, exclusionDescription: event.target.value } })} /></label>
                <fieldset className="form-span-full option-fieldset"><legend>缺失值策略</legend><label><input checked={dimension.missingValuePolicy.allowNotApplicable} onChange={(event) => updateDimension(index, { ...dimension, missingValuePolicy: { ...dimension.missingValuePolicy, allowNotApplicable: event.target.checked } })} type="checkbox" />允许不适用</label><label><input checked={dimension.missingValuePolicy.allowOther} onChange={(event) => updateDimension(index, { ...dimension, missingValuePolicy: { ...dimension.missingValuePolicy, allowOther: event.target.checked, otherRequiresNote: event.target.checked ? dimension.missingValuePolicy.otherRequiresNote : false } })} type="checkbox" />允许 other</label>{dimension.missingValuePolicy.allowOther && <label><input checked={dimension.missingValuePolicy.otherRequiresNote} onChange={(event) => updateDimension(index, { ...dimension, missingValuePolicy: { ...dimension.missingValuePolicy, otherRequiresNote: event.target.checked } })} type="checkbox" />选择 other 时必须说明</label>}</fieldset>
                {dimension.missingValuePolicy.allowNotApplicable && <label className="form-span-full"><span>“不适用”的含义 *</span><input value={dimension.missingValuePolicy.notApplicableMeaning} onChange={(event) => updateDimension(index, { ...dimension, missingValuePolicy: { ...dimension.missingValuePolicy, notApplicableMeaning: event.target.value } })} /></label>}
              </div>
            </article>
          ))}
          <button className="secondary-button wizard-add-button" onClick={addDimension} type="button">＋ 添加编码维度</button>
        </section>
      )}

      {step === 2 && (
        <section className="wizard-stack">
          {bundle.dimensions.map((dimension) => (
            <article className="panel wizard-panel" key={dimension.id}>
              <div className="panel-heading"><div><p className="eyebrow">{dimension.code}</p><h2>{dimension.name || "未命名维度"}的标签</h2></div><button className="secondary-button" onClick={() => addLabel(dimension)} type="button">＋ 添加标签</button></div>
              <div className="label-definition-list">
                {(labelsByDimension.get(dimension.id) ?? []).map((label, index) => (
                  <section className="label-definition-card" key={label.id}>
                    <header><strong>标签 {index + 1}</strong><button className="text-danger-button" disabled={(labelsByDimension.get(dimension.id)?.length ?? 0) === 1} onClick={() => removeLabel(label.id, dimension.id)} type="button">移除</button></header>
                    <div className="framework-form-grid">
                      <label><span>稳定代码 *</span><input value={label.code} onChange={(event) => updateLabel(label.id, { code: event.target.value })} /></label>
                      <label className={fieldClass(label.id, "displayName")}><span>显示名称 *</span><input aria-invalid={activeMissingKeys.has(`${label.id}:displayName`)} value={label.displayName} onChange={(event) => updateLabel(label.id, { displayName: event.target.value })} /></label>
                      <label className={fieldClass(label.id, "operationalDefinition", "form-span-full")}><span>操作性定义 *</span><textarea aria-invalid={activeMissingKeys.has(`${label.id}:operationalDefinition`)} rows={2} value={label.operationalDefinition} onChange={(event) => updateLabel(label.id, { operationalDefinition: event.target.value })} /></label>
                      <label className={fieldClass(label.id, "inclusionCriteria", "form-span-full")}><span>纳入标准 *</span><textarea aria-invalid={activeMissingKeys.has(`${label.id}:inclusionCriteria`)} rows={2} value={label.inclusionCriteria} onChange={(event) => updateLabel(label.id, { inclusionCriteria: event.target.value })} /></label>
                      <label className={fieldClass(label.id, "exclusionCriteria", "form-span-full")}><span>排除标准 *</span><textarea aria-invalid={activeMissingKeys.has(`${label.id}:exclusionCriteria`)} rows={2} value={label.exclusionCriteria} onChange={(event) => updateLabel(label.id, { exclusionCriteria: event.target.value })} /></label>
                      <label className={fieldClass(label.id, "boundaryRule", "form-span-full")}><span>边界规则 *</span><textarea aria-invalid={activeMissingKeys.has(`${label.id}:boundaryRule`)} rows={2} value={label.boundaryRule} onChange={(event) => updateLabel(label.id, { boundaryRule: event.target.value })} /></label>
                    </div>
                  </section>
                ))}
              </div>
            </article>
          ))}
        </section>
      )}

      {step === 3 && (
        <section className="wizard-stack">
          <article className="panel wizard-panel">
            <div className="panel-heading"><div><p className="eyebrow">建议补充</p><h2>判定示例</h2></div><button className="secondary-button" onClick={addExample} type="button">＋ 添加示例</button></div>
            {bundle.examples.length === 0 ? <p className="helper-copy">示例不是发布硬门槛，但正例、反例、上下文和判定理由会显著提高后续自动编码准确度。</p> : (
              <div className="example-editor-list">{bundle.examples.map((example, index) => {
                const dimension = bundle.dimensions.find((item) => item.id === example.dimensionId) ?? bundle.dimensions[0]!;
                const dimensionLabels = labelsByDimension.get(dimension.id) ?? [];
                return <section className="label-definition-card" key={example.id}>
                  <header><strong>示例 {index + 1}</strong><button className="text-danger-button" onClick={() => setBundle((current) => ({ ...current, examples: current.examples.filter((item) => item.id !== example.id) }))} type="button">移除</button></header>
                  <div className="framework-form-grid">
                    <label><span>示例类型</span><select value={example.type} onChange={(event) => updateExample(example.id, { type: event.target.value as SchemeExample["type"] })}><option value="few_shot">正例</option><option value="counterexample">反例</option><option value="contrast">对比案例</option></select></label>
                    <label><span>所属维度</span><select value={dimension.id} onChange={(event) => { const nextDimension = bundle.dimensions.find((item) => item.id === event.target.value)!; updateExample(example.id, { dimensionId: nextDimension.id, labelCodes: labelsByDimension.get(nextDimension.id)?.[0]?.code ? [labelsByDimension.get(nextDimension.id)![0]!.code] : [] }); }}>{bundle.dimensions.map((item) => <option key={item.id} value={item.id}>{item.name || item.code}</option>)}</select></label>
                    <label><span>对应主标签</span><select value={example.labelCodes[0] ?? ""} onChange={(event) => updateExample(example.id, { labelCodes: event.target.value ? [event.target.value] : [] })}><option value="">请选择</option>{dimensionLabels.map((label) => <option key={label.id} value={label.code}>{label.displayName || label.code}</option>)}</select></label>
                    <label><span>来源 *</span><input value={example.source} onChange={(event) => updateExample(example.id, { source: event.target.value })} /></label>
                    <label className="form-span-full"><span>示例话语 *</span><textarea rows={2} value={example.text} onChange={(event) => updateExample(example.id, { text: event.target.value })} /></label>
                    <label className="form-span-full"><span>上下文</span><textarea rows={2} value={example.context ?? ""} onChange={(event) => updateExample(example.id, { context: event.target.value || null })} /></label>
                    <label className="form-span-full"><span>判定理由 *</span><textarea rows={2} value={example.rationale} onChange={(event) => updateExample(example.id, { rationale: event.target.value })} /></label>
                    <label className="form-span-full example-approval"><input checked={example.approved} onChange={(event) => updateExample(example.id, { approved: event.target.checked })} type="checkbox" /><span>我已核对这个示例，允许后续自动编码使用</span></label>
                  </div>
                </section>;
              })}</div>
            )}
          </article>

          <article className="panel wizard-panel statistics-field-preview">
            <div className="panel-heading"><div><p className="eyebrow">确定性统计</p><h2>统计字段预览</h2></div></div>
            {bundle.dimensions.map((dimension) => <div key={dimension.id}><code>{dimension.code || "未填写维度代码"}</code><span>{dimension.cardinality === "single" ? "单选" : "多选"}</span><p>{(labelsByDimension.get(dimension.id) ?? []).map((label) => `${label.code || "未填写"}=${label.displayName || "未命名"}`).join(" · ")}</p></div>)}
          </article>

          <label className="publish-confirmation"><input checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} type="checkbox" /><span>我确认发布后此版本将变为只读；后续修改必须创建新版本。</span></label>
        </section>
      )}

      <footer className="wizard-footer">
        <button className="secondary-button" disabled={step === 0} onClick={() => setStep((current) => current - 1)} type="button">上一步</button>
        <div>
          <button className="secondary-button" disabled={Boolean(busy)} onClick={() => save(false)} type="button">{busy === "save" ? "正在校验…" : "校验并保存草稿"}</button>
          {step < STEPS.length - 1 ? <button className="primary-button" onClick={() => setStep((current) => current + 1)} type="button">下一步</button> : <button className="primary-button" disabled={!confirmed || Boolean(busy)} onClick={() => save(true)} type="button">{busy === "publish" ? "正在发布…" : "发布此版本"}</button>}
        </div>
      </footer>
    </div>
  );
}
