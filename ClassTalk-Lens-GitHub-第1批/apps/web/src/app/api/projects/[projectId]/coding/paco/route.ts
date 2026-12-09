import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  getProjectStructure, getProjectSelectedCodingFrameworks,
  getSchemeKnowledgeBaseId, retrieveKnowledge, saveProjectCodingRun,
} from "@classtalk-lens/database";
import { convertPacoPredictions, preparePacoCoding, type PacoPrediction } from "@classtalk-lens/domain";
import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";

function root(): string {
  let candidate = process.cwd();
  for (let i = 0; i < 5; i += 1) {
    if (existsSync(resolve(candidate, "pnpm-workspace.yaml"))) return candidate;
    const parent = resolve(candidate, "..");
    if (parent === candidate) break;
    candidate = parent;
  }
  throw new Error("找不到项目根目录。");
}

function classifyWithPaco(
  groups: ReturnType<typeof preparePacoCoding>,
  model: string,
  apiKey: string,
): Promise<Array<{ groupId: string; predictions: PacoPrediction[] }>> {
  const projectRoot = root();
  const python = resolve(projectRoot, ".venv-paco/bin/python");
  if (!existsSync(python)) throw new Error("找不到 .venv-paco/bin/python。");
  const payload = JSON.stringify({ mode: "classify", model, batchSize: 3, groups });
  return new Promise((done, fail) => {
    const child = spawn(python, [resolve(projectRoot, "vendor/paco/bridge.py")], {
      cwd: resolve(projectRoot, "vendor/paco"),
      env: { ...process.env, OPENAI_API_KEY: apiKey },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, 600_000);
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
      if (stdout.length > 20_000_000) child.kill();
    });
    // PACO/OpenAI errors can contain request details; do not return stderr to clients.
    child.stderr.resume();
    child.on("error", (error) => { clearTimeout(timer); fail(error); });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) return fail(new Error(timedOut ? "PACO 模型编码超时。" : "PACO 模型编码失败，请检查模型名称、密钥、额度与服务状态。"));
      try {
        const value = JSON.parse(stdout) as { groups?: Array<{ groupId: string; predictions: PacoPrediction[] }> };
        if (!Array.isArray(value.groups)) throw new Error("missing groups");
        done(value.groups);
      } catch { fail(new Error("PACO 返回了无效的编码结果。")); }
    });
    child.stdin.on("error", () => {});
    child.stdin.end(payload);
  });
}

export async function POST(_request: Request, context: { params: Promise<{ projectId: string }> }) {
  try {
    const model = process.env.CLASSTALK_PACO_MODEL?.trim();
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!model || !apiKey) throw new Error("请在服务端设置 CLASSTALK_PACO_MODEL 和 OPENAI_API_KEY 后重启网页服务。");
    const { projectId } = await context.params;
    const database = getDatabase();
    const structure = getProjectStructure(database, projectId);
    if (!structure) return Response.json({ message: "项目不存在。" }, { status: 404 });
    const groups = preparePacoCoding(
      getProjectSelectedCodingFrameworks(database, projectId),
      structure.utteranceUnits, structure.relations,
      (schemeId, query) => {
        const baseId = getSchemeKnowledgeBaseId(database, schemeId);
        return baseId ? retrieveKnowledge(database, baseId, query) : [];
      },
    );
    const eligibleCount = groups.reduce((total, group) => total + group.items.length, 0);
    if (!eligibleCount) throw new Error("没有符合编码框架适用条件的话语单元。");
    if (eligibleCount > 2000) throw new Error("本次编码超过 2000 个任务，请分批处理项目。");
    const predictions = await classifyWithPaco(groups, model, apiKey);
    const result = convertPacoPredictions(groups, predictions, model);
    const workspace = saveProjectCodingRun(database, projectId, result, new Date().toISOString(), {
      adapterProfileId: "paco_native_batch_v1",
      provider: "paco_openai",
      modelName: model,
      promptVersion: "paco_batch_prompt_v1",
      configuration: { batchSize: 3, frameworkVersions: [...new Set(groups.map((group) => group.schemeVersion))] },
    });
    return Response.json({ workspace });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "PACO 编码失败。" }, { status: 400 });
  }
}
