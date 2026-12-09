import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { getProjectPacoEvaluation } from "@classtalk-lens/database";
import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";

function workspaceRoot(): string {
  let current = process.cwd();
  for (let i = 0; i < 5; i += 1) {
    if (existsSync(resolve(current, "pnpm-workspace.yaml"))) return current;
    const parent = resolve(current, "..");
    if (parent === current) break;
    current = parent;
  }
  throw new Error("找不到 ClassTalk Lens 项目根目录。");
}

function runNativePaco(payload: unknown): Promise<unknown> {
  const root = workspaceRoot();
  const python = resolve(root, ".venv-paco/bin/python");
  const bridge = resolve(root, "vendor/paco/bridge.py");
  if (!existsSync(python)) throw new Error("找不到 .venv-paco/bin/python。");
  return new Promise((resolveResult, reject) => {
    const child = spawn(python, [bridge], { cwd: resolve(root, "vendor/paco"), stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill(), 30_000);
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => { stdout += chunk; });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk; });
    child.on("error", (error) => { clearTimeout(timer); reject(error); });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(`PACO 评测失败：${stderr.slice(0, 500) || `退出码 ${code}`}`));
      try { resolveResult(JSON.parse(stdout)); }
      catch { reject(new Error("PACO 返回了无效的 JSON。")); }
    });
    child.stdin.end(JSON.stringify(payload));
  });
}

export async function POST(_request: Request, context: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await context.params;
    const evaluation = getProjectPacoEvaluation(getDatabase(), projectId);
    if (!evaluation) return Response.json({ message: "项目不存在。" }, { status: 404 });
    const payload = { dimensions: evaluation.dimensions.map((dimension) => ({
      dimensionId: dimension.dimensionId,
      labels: dimension.result?.labels.map((label) => label.code) ?? [],
      pairs: dimension.pairs,
    })) };
    return Response.json(await runNativePaco(payload));
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "PACO 评测失败。" }, { status: 500 });
  }
}
