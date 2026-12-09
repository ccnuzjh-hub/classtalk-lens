import { listModelConnections, listModelTaskSettings } from "@classtalk-lens/database";

import { AppHeader } from "@/components/app-header";
import { ModelSettingsPanel } from "@/components/model-settings-panel";
import { getDatabase } from "@/lib/database";

export const dynamic = "force-dynamic";

export default function ModelSettingsPage() {
  const database = getDatabase();
  const settings = listModelTaskSettings(database);
  const connections = listModelConnections(database);
  return <main><AppHeader /><div className="app-page app-page-wide"><header className="page-heading"><p className="eyebrow">多模型连接中心</p><h1>模型与运行器设置</h1><p>按需添加 OpenAI 兼容云端接口或本地 Ollama，并为 P06 选择活动模型。P03 暂时继续使用稳定的本地结构规则。</p></header><ModelSettingsPanel initialConnections={connections} initialSettings={settings} /></div></main>;
}
