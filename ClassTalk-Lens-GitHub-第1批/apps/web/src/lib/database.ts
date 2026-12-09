import { existsSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import type { DatabaseSync } from "node:sqlite";

import {
  migrateDatabase,
  openDatabase,
  seedBuiltInCodingSchemes,
} from "@classtalk-lens/database";

declare global {
  var __classTalkLensDatabase: DatabaseSync | undefined;
}

function findWorkspaceRoot(): string {
  let candidate = process.cwd();
  for (let depth = 0; depth < 5; depth += 1) {
    if (existsSync(resolve(candidate, "pnpm-workspace.yaml"))) return candidate;
    const parent = resolve(candidate, "..");
    if (parent === candidate) break;
    candidate = parent;
  }
  return process.cwd();
}

function resolveDatabasePath(): string {
  const workspaceRoot = findWorkspaceRoot();
  const configured = process.env.CLASSTALK_DB_PATH;
  if (!configured) {
    return resolve(workspaceRoot, "data/private/classtalk-lens.sqlite");
  }
  return isAbsolute(configured)
    ? configured
    : resolve(workspaceRoot, configured);
}

export function getDatabase(): DatabaseSync {
  if (globalThis.__classTalkLensDatabase) {
    return globalThis.__classTalkLensDatabase;
  }
  const database = openDatabase(resolveDatabasePath());
  migrateDatabase(database);
  seedBuiltInCodingSchemes(database);
  globalThis.__classTalkLensDatabase = database;
  return database;
}
