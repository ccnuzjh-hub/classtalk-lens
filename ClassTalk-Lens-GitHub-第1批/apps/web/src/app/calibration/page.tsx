import {
  listAllStructureRuleVersions,
  listStructureCorrectionCases,
  listStructureRuleReleaseEvents,
  listStructureRuleEvaluations,
} from "@classtalk-lens/database";

import { AppHeader } from "@/components/app-header";
import { CalibrationWorkbench } from "@/components/calibration-workbench";
import { getDatabase } from "@/lib/database";

export const dynamic = "force-dynamic";

export default function CalibrationPage() {
  const database = getDatabase();
  const initialState = {
    cases: listStructureCorrectionCases(database),
    ruleVersions: listAllStructureRuleVersions(database),
    evaluations: listStructureRuleEvaluations(database),
    releaseEvents: listStructureRuleReleaseEvents(database),
  };
  return (
    <main>
      <AppHeader />
      <div className="app-page app-page-wide">
        <header className="page-heading">
          <p className="eyebrow">P05 · 版本学习基线</p>
          <h1>人工修正、候选评估与规则发布</h1>
          <p>把 P03 中确认过的人工修正转成可审核的数据资产；用隔离评估判断候选效果，再由研究者明确发布或回滚。</p>
        </header>
        <CalibrationWorkbench initialState={initialState} />
      </div>
    </main>
  );
}
