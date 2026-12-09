import { describe, expect, it } from "vitest";

import {
  createModelConnection,
  getActiveModelAdapterProfile,
  listModelConnections,
  listModelTaskSettings,
  migrateDatabase,
  openDatabase,
  setActiveModelAdapterProfile,
} from "../src";

describe("model adapter settings", () => {
  it("defaults to local adapters and creates an activatable Ollama coding connection", () => {
    const database = openDatabase(":memory:");
    migrateDatabase(database);
    const settings = listModelTaskSettings(database);
    expect(settings).toHaveLength(2);
    expect(getActiveModelAdapterProfile(database, "coding")).toMatchObject({
      id: "local_coding_rules_v1",
      provider: "local",
      available: true,
    });
    const created = createModelConnection(database, {
      name: "本机测试模型",
      providerKind: "ollama",
      baseUrl: "http://localhost:11434/v1",
      secretEnvKey: null,
      codingModelName: "test-model",
    }, "2026-11-17T01:00:00.000Z");
    expect(created.connections).toHaveLength(1);
    expect(listModelConnections(database)[0]).toMatchObject({
      providerKind: "ollama",
      secretConfigured: true,
      codingModelName: "test-model",
    });
    const profileId = created.connections[0]!.codingProfileId;
    setActiveModelAdapterProfile(database, "coding", profileId, "2026-11-17T01:01:00.000Z");
    expect(getActiveModelAdapterProfile(database, "coding")).toMatchObject({
      id: profileId,
      provider: "本机测试模型",
      connectionId: created.connections[0]!.id,
    });
    database.close();
  });

  it("requires HTTPS for remote model endpoints", () => {
    const database = openDatabase(":memory:");
    migrateDatabase(database);
    expect(() => createModelConnection(database, {
      name: "不安全云端",
      providerKind: "openai_compatible",
      baseUrl: "http://example.com/v1",
      secretEnvKey: "CLASSTALK_TEST_KEY",
      codingModelName: "test-model",
    }, "2026-11-17T01:00:00.000Z")).toThrow("必须使用 HTTPS");
    database.close();
  });
});
