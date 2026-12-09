import { randomUUID } from "node:crypto";

import type { CodingSchemeBundle } from "@classtalk-lens/domain";
import Link from "next/link";

import { AppHeader } from "@/components/app-header";
import { FrameworkWizard } from "@/components/framework-wizard";

export const dynamic = "force-dynamic";

export default function NewFrameworkPage() {
  const now = new Date().toISOString();
  const schemeId = `custom_scheme_${randomUUID()}`;
  const dimensionId = `${schemeId}:dimension_1`;
  const initialBundle: CodingSchemeBundle = {
    scheme: { id: schemeId, name: "", version: "", origin: "custom", owner: "", purpose: "", status: "draft", baseVersionId: null, createdAt: now, updatedAt: now },
    dimensions: [{ id: dimensionId, schemeId, code: "dimension_1", name: "", researchMeaning: "", codingUnit: "utterance", applicability: { speakerRoles: [], structuralRoles: [], requiredRelation: null, description: "", exclusionDescription: "" }, cardinality: "single", missingValuePolicy: { allowOther: false, otherRequiresNote: false, allowUncertain: false, uncertainMeaning: "信息不足时仍需依据主要功能选择最符合的正式标签。", allowNotApplicable: true, notApplicableMeaning: "编码对象不满足本维度适用条件。" }, order: 1 }],
    labels: [{ id: `${dimensionId}:label_1`, dimensionId, code: "label_1", displayName: "", order: 1, operationalDefinition: "", inclusionCriteria: "", exclusionCriteria: "", boundaryRule: "", guidanceJson: "{}" }],
    examples: [],
  };
  return (
    <main>
      <AppHeader />
      <div className="app-page app-page-wide">
        <div className="breadcrumb"><Link href="/frameworks">编码框架</Link><span>/</span><span>新建</span></div>
        <header className="page-heading"><p className="eyebrow">P04 · 新建自定义框架</p><h1>编码框架向导</h1><p>完成发布必填信息即可建立可用版本；补充高质量示例会进一步提升自动编码准确度。</p></header>
        <FrameworkWizard initialBundle={initialBundle} mode="create" />
      </div>
    </main>
  );
}
