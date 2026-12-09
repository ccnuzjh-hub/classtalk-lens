import { listGoldDatasets, listGoldLessonReadiness } from "@classtalk-lens/database";
import { AppHeader } from "@/components/app-header";
import { GoldDatasetWorkbench } from "@/components/gold-dataset-workbench";
import { getDatabase } from "@/lib/database";

export const dynamic = "force-dynamic";

export default function GoldEvaluationPage() {
  const database = getDatabase();
  return <main>
    <AppHeader />
    <div className="app-page app-page-wide">
      <header className="page-heading">
        <p className="eyebrow">AI 评测基线</p>
        <h1>金标准课堂集</h1>
        <p>按整节课冻结人工确认结果，隔离校准集与保留测试集。</p>
      </header>
      <GoldDatasetWorkbench initialLessons={listGoldLessonReadiness(database)}
        initialDatasets={listGoldDatasets(database)} />
    </div>
  </main>;
}
