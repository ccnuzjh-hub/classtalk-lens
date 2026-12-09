"use client";

import type {
  ModelConnection,
  ModelProviderKind,
  ModelTaskSetting,
  ModelTaskType,
} from "@classtalk-lens/database";
import { useState, type FormEvent } from "react";

const taskNames: Record<ModelTaskType, string> = {
  structure: "P03 话语结构建议",
  coding: "P06 编码建议",
};

interface ConnectionDraft {
  name: string;
  providerKind: ModelProviderKind;
  baseUrl: string;
  codingModelName: string;
  secretEnvKey: string;
}

const initialDraft: ConnectionDraft = {
  name: "",
  providerKind: "openai_compatible",
  baseUrl: "",
  codingModelName: "",
  secretEnvKey: "CLASSTALK_MODEL_API_KEY",
};

export function ModelSettingsPanel({
  initialConnections,
  initialSettings,
}: {
  initialConnections: ModelConnection[];
  initialSettings: ModelTaskSetting[];
}) {
  const [connections, setConnections] = useState(initialConnections);
  const [settings, setSettings] = useState(initialSettings);
  const [draft, setDraft] = useState(initialDraft);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"success" | "error">("success");

  function showError(error: unknown, fallback: string) {
    setMessageType("error");
    setMessage(error instanceof Error ? error.message : fallback);
  }

  async function createConnection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy("create");
    setMessage("");
    try {
      const response = await fetch("/api/settings/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...draft,
          secretEnvKey: draft.providerKind === "ollama" ? null : draft.secretEnvKey,
        }),
      });
      const payload = await response.json() as {
        connections?: ModelConnection[];
        settings?: ModelTaskSetting[];
        message?: string;
      };
      if (!response.ok || !payload.connections || !payload.settings) {
        throw new Error(payload.message ?? "模型连接创建失败。");
      }
      setConnections(payload.connections);
      setSettings(payload.settings);
      setDraft(initialDraft);
      setMessageType("success");
      setMessage("模型连接已创建。配置服务端密钥并重启后，即可测试和启用云端模型。");
    } catch (error) {
      showError(error, "模型连接创建失败。");
    } finally {
      setBusy("");
    }
  }

  async function testConnection(connection: ModelConnection) {
    setBusy(`test:${connection.id}`);
    setMessage("");
    try {
      const response = await fetch(`/api/settings/models/connections/${connection.id}/test`, {
        method: "POST",
      });
      const payload = await response.json() as { message?: string };
      if (!response.ok) throw new Error(payload.message ?? "连接测试失败。");
      setMessageType("success");
      setMessage(payload.message ?? "连接成功。");
    } catch (error) {
      showError(error, "连接测试失败。");
    } finally {
      setBusy("");
    }
  }

  async function activate(taskType: ModelTaskType, profileId: string) {
    setBusy(`${taskType}:${profileId}`);
    setMessage("");
    try {
      const response = await fetch("/api/settings/models", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskType, profileId }),
      });
      const payload = await response.json() as { settings?: ModelTaskSetting[]; message?: string };
      if (!response.ok || !payload.settings) throw new Error(payload.message ?? "适配器切换失败。");
      setSettings(payload.settings);
      setMessageType("success");
      setMessage(`${taskNames[taskType]}的活动适配器已更新。`);
    } catch (error) {
      showError(error, "适配器切换失败。");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="model-settings-layout">
      {message && <p className={`form-message form-message-${messageType}`}>{message}</p>}

      <section className="panel model-connection-panel">
        <div className="panel-heading">
          <div><p className="eyebrow">连接管理</p><h2>添加模型 API</h2></div>
          <span className="count-badge">当前 {connections.length} 个连接</span>
        </div>
        <p className="panel-intro">第一版支持 OpenAI Chat Completions 兼容接口与本地 Ollama。云端密钥只填写环境变量名称，明文放在项目根目录的 <code>.env.local</code>。</p>
        <form className="model-connection-form" onSubmit={createConnection}>
          <label><span>连接名称</span><input required maxLength={80} placeholder="例如：我的云端编码模型" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
          <label><span>接口类型</span><select value={draft.providerKind} onChange={(event) => {
            const providerKind = event.target.value as ModelProviderKind;
            setDraft({
              ...draft,
              providerKind,
              baseUrl: providerKind === "ollama" ? "http://localhost:11434/v1" : "",
              secretEnvKey: providerKind === "ollama" ? "" : "CLASSTALK_MODEL_API_KEY",
            });
          }}><option value="openai_compatible">OpenAI 兼容云端 API</option><option value="ollama">本地 Ollama</option></select></label>
          <label className="model-form-wide"><span>接口基础地址</span><input required inputMode="url" placeholder="https://服务商地址/v1" value={draft.baseUrl} onChange={(event) => setDraft({ ...draft, baseUrl: event.target.value })} /><small>填写到版本路径，例如以 <code>/v1</code> 结尾；系统会调用 <code>/models</code> 和 <code>/chat/completions</code>。</small></label>
          <label><span>P06 模型名称</span><input required maxLength={120} placeholder="以服务商文档为准" value={draft.codingModelName} onChange={(event) => setDraft({ ...draft, codingModelName: event.target.value })} /></label>
          <label><span>密钥环境变量</span><input disabled={draft.providerKind === "ollama"} required={draft.providerKind !== "ollama"} placeholder="CLASSTALK_MODEL_API_KEY" value={draft.secretEnvKey} onChange={(event) => setDraft({ ...draft, secretEnvKey: event.target.value.toUpperCase() })} /></label>
          <div className="model-form-actions"><button className="primary-button" disabled={Boolean(busy)} type="submit">{busy === "create" ? "正在创建…" : "创建模型连接"}</button></div>
        </form>
      </section>

      {connections.length > 0 && (
        <section className="panel model-connection-panel">
          <div className="panel-heading"><div><p className="eyebrow">已配置连接</p><h2>连接状态</h2></div></div>
          <div className="model-connection-list">
            {connections.map((connection) => (
              <article className="model-connection-card" key={connection.id}>
                <header><div><strong>{connection.name}</strong><span>{connection.providerKind === "ollama" ? "本地 Ollama" : "OpenAI 兼容接口"}</span></div><span className={`adapter-availability ${connection.secretConfigured ? "adapter-available" : "adapter-unavailable"}`}>{connection.secretConfigured ? "可测试" : "缺少密钥"}</span></header>
                <dl><div><dt>接口地址</dt><dd>{connection.baseUrl}</dd></div><div><dt>P06 模型</dt><dd>{connection.codingModelName}</dd></div><div><dt>密钥来源</dt><dd>{connection.secretEnvKey ? `${connection.secretEnvKey} · ${connection.secretConfigured ? "已配置" : "未配置"}` : "本地连接不需要"}</dd></div></dl>
                <button className="secondary-button" disabled={!connection.secretConfigured || Boolean(busy)} onClick={() => testConnection(connection)} type="button">{busy === `test:${connection.id}` ? "正在测试…" : "测试连接"}</button>
              </article>
            ))}
          </div>
        </section>
      )}

      {settings.map((setting) => (
        <section className="panel model-task-panel" key={setting.taskType}>
          <div className="panel-heading">
            <div><p className="eyebrow">{setting.taskType === "structure" ? "结构任务" : "编码任务"}</p><h2>{taskNames[setting.taskType]}</h2></div>
            <span className="count-badge">选择运行器</span>
          </div>
          <div className="model-profile-list">
            {setting.profiles.map((profile) => {
              const active = profile.id === setting.activeProfileId;
              return (
                <article className={`model-profile-card${active ? " model-profile-card-active" : ""}`} key={profile.id}>
                  <header><div><strong>{profile.name}</strong><span>{profile.adapterKind === "local_rules" ? "本地规则" : "外部模型"}</span></div><span className={`adapter-availability ${profile.available && profile.secretConfigured ? "adapter-available" : "adapter-unavailable"}`}>{active ? "当前使用" : profile.available && profile.secretConfigured ? "可用" : profile.available ? "缺少密钥" : "尚未实现"}</span></header>
                  <p>{profile.description}</p>
                  <dl><div><dt>供应商</dt><dd>{profile.provider}</dd></div><div><dt>模型/引擎</dt><dd>{profile.modelName}</dd></div><div><dt>提示版本</dt><dd>{profile.promptVersion ?? "不使用提示词"}</dd></div><div><dt>服务端密钥</dt><dd>{profile.secretEnvKey ? `${profile.secretEnvKey} · ${profile.secretConfigured ? "已配置" : "未配置"}` : "不需要"}</dd></div></dl>
                  <button className={active ? "secondary-button" : "primary-button"} disabled={active || !profile.available || !profile.secretConfigured || Boolean(busy)} onClick={() => activate(setting.taskType, profile.id)} type="button">{active ? "正在使用" : busy === `${setting.taskType}:${profile.id}` ? "正在切换…" : "设为活动运行器"}</button>
                </article>
              );
            })}
          </div>
        </section>
      ))}

      <section className="panel model-security-note"><p className="eyebrow">安全边界</p><h2>数据库不保存明文密钥</h2><p>当前开发版只保存密钥的环境变量名称。将密钥写入项目根目录的 <code>.env.local</code> 后重启服务；页面只显示是否已配置，不读取或返回密钥内容。</p></section>
    </div>
  );
}
