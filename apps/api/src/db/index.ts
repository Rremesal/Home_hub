import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { householdRelations } from "../modules/core/household/household.schema.ts";
import { inventoryRelations } from "../modules/inventory/inventory.schema.ts";
import { userRelations } from "../modules/core/user/user.schema.ts";
import { config } from "../config.ts";

export const relations = { ...userRelations, ...householdRelations, ...inventoryRelations };

export const pool = new Pool({ connectionString: config.DATABASE_URL });

export const db = drizzle({ client: pool, relations });

export type DB = typeof db;
