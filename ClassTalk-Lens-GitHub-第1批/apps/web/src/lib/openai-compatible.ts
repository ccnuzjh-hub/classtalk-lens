import type { ModelConnection } from "@classtalk-lens/database";
import type { CodingPrompt } from "@classtalk-lens/domain";

function endpoint(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;
}

function authorizationHeaders(connection: ModelConnection): Record<string, string> {
  if (!connection.secretEnvKey) return {};
  const secret = process.env[connection.secretEnvKey];
  if (!secret) throw new Error(`服务端尚未配置 ${connection.secretEnvKey}。`);
  return { Authorization: `Bearer ${secret}` };
}

async function providerError(response: Response): Promise<Error> {
  const raw = (await response.text()).replace(/\s+/g, " ").trim().slice(0, 240);
  return new Error(`模型服务返回 ${response.status}${raw ? `：${raw}` : ""}`);
}

export async function testModelConnection(connection: ModelConnection): Promise<string> {
  let response: Response;
  try {
    response = await fetch(endpoint(connection.baseUrl, "models"), {
      method: "GET",
      headers: {
        Accept: "application/json",
        ...authorizationHeaders(connection),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw new Error(error instanceof Error ? `无法连接模型服务：${error.message}` : "无法连接模型服务。");
  }
  if (!response.ok) throw await providerError(response);
  return `连接成功，模型服务已响应（${connection.codingModelName}）。`;
}

export async function requestCodingCompletion(
  connection: ModelConnection,
  prompt: CodingPrompt,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(endpoint(connection.baseUrl, "chat/completions"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authorizationHeaders(connection),
      },
      body: JSON.stringify({
        model: connection.codingModelName,
        temperature: 0,
        messages: [
          { role: "system", content: prompt.system },
          { role: "user", content: prompt.user },
        ],
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
    });
  } catch (error) {
    throw new Error(error instanceof Error ? `模型请求失败：${error.message}` : "模型请求失败。");
  }
  if (!response.ok) throw await providerError(response);
  const payload = await response.json() as {
    choices?: Array<{ message?: { content?: unknown } }>;
  };
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("模型服务未返回可解析的文本结果。");
  }
  return content.trim();
}
