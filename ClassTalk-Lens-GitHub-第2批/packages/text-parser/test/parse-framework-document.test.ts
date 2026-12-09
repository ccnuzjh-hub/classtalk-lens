import { describe, expect, it } from "vitest";

import { parseFrameworkDocument } from "../src";

const now = "2026-11-17T03:00:00.000Z";

describe("parseFrameworkDocument", () => {
  it("extracts dimensions, primary labels and examples without inventing missing fields", () => {
    const result = parseFrameworkDocument({
      schemeId: "custom_scheme_test",
      sourceName: "课堂编码手册.docx",
      now,
      text: `
# === 提问分类（6类） ===
【提问分类定义】
## 主分类：知识型提问
内涵：从长时记忆中提取知识。
相关词：识别、回忆
示例：
“请写出二氧化碳的化学式。”
## 主分类：理解型提问
内涵：构建教学信息意义。

# === 学生回答分类（SOLO五类） ===
## 1. 前结构层次
定义：学生未理解问题或答非所问。
## 2. 单点结构层次
定义：只涉及一个有效信息点。

# === 教师反馈分类（三类） ===
## 1. 纠正型反馈
定义：明确指出错误或不足。
## 2. 启发型反馈
定义：引导深化思考。
`,
    });
    expect(result.bundle.scheme.name).toBe("课堂编码手册");
    expect(result.bundle.dimensions.map((item) => item.name)).toEqual([
      "提问分类", "学生回答分类", "教师反馈分类",
    ]);
    expect(result.bundle.labels.map((item) => item.displayName)).toContain("知识型提问");
    expect(result.bundle.examples).toHaveLength(1);
    expect(result.bundle.dimensions[0]?.applicability.speakerRoles).toEqual(["teacher"]);
    expect(result.bundle.dimensions[1]?.applicability.requiredRelation).toEqual({
      type: "responds_to", direction: "outgoing",
    });
    expect(result.missingFields.some((item) => item.field === "version")).toBe(true);
    expect(result.missingFields.some((item) => item.field === "owner")).toBe(true);
    expect(result.missingFields.some((item) => item.field === "exclusionCriteria")).toBe(true);
  });

  it("returns a fillable blank dimension when the document structure cannot be recognized", () => {
    const result = parseFrameworkDocument({
      schemeId: "custom_scheme_test",
      sourceName: "零散说明.txt",
      now,
      text: "这是一段尚未使用标题组织的编码说明。",
    });
    expect(result.bundle.dimensions).toHaveLength(1);
    expect(result.bundle.labels).toHaveLength(1);
    expect(result.missingFields.some((item) => item.field === "name" && item.step === 1)).toBe(true);
    expect(result.warnings.some((item) => item.includes("未识别到明确的主分类"))).toBe(true);
  });
});
