import { resolve } from "node:path";

import {
  migrateDatabase,
  openDatabase,
  seedBuiltInCodingSchemes,
} from "../src/index.js";

const defaultPath = resolve(process.cwd(), "../../data/private/classtalk-lens.sqlite");
const databasePath = process.env.CLASSTALK_DB_PATH
  ? resolve(process.env.CLASSTALK_DB_PATH)
  : defaultPath;

const database = openDatabase(databasePath);
migrateDatabase(database);
seedBuiltInCodingSchemes(database);
database.close();

console.log(`Database ready: ${databasePath}`);
