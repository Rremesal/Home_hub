import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { inventoryRelations } from "../modules/inventory/inventory.schema.ts";
import { authRelations } from "../modules/auth/auth.schema.ts";
import { config } from "../config.ts";

export const relations = { ...authRelations, ...inventoryRelations };

export const pool = new Pool({ connectionString: config.DATABASE_URL });

export const db = drizzle({ client: pool, relations });

export type DB = typeof db;
