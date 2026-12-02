import {
  type AnyPgColumn,
  uniqueIndex,
  customType,
  timestamp,
  boolean,
  integer,
  pgTable,
  bigint,
  pgEnum,
  index,
  date,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { defineRelationsPart, sql } from "drizzle-orm";

import { organization } from "../core/household/household.schema.ts";
import { user } from "../core/user/user.schema.ts";

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

const householdId = () =>
  text("household_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" });

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

// Tree: house > room > cabinet > shelf.
export const location = pgTable(
  "location",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: householdId(),
    parentId: uuid("parent_id").references((): AnyPgColumn => location.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    ...timestamps,
  },
  (t) => [
    index("location_household_idx").on(t.householdId),
    // Same name allowed in different places, not twice under one parent (top level included).
    uniqueIndex("location_household_parent_name_idx").on(
      t.householdId,
      sql`coalesce(${t.parentId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
      sql`lower(${t.name})`,
    ),
  ],
);

// Tree: Electronics > Audio.
export const category = pgTable(
  "category",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: householdId(),
    parentId: uuid("parent_id").references((): AnyPgColumn => category.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    ...timestamps,
  },
  (t) => [
    index("category_household_idx").on(t.householdId),
    uniqueIndex("category_household_parent_name_idx").on(
      t.householdId,
      sql`coalesce(${t.parentId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
      sql`lower(${t.name})`,
    ),
  ],
);

export const brand = pgTable(
  "brand",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: householdId(),
    name: text("name").notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex("brand_household_name_idx").on(t.householdId, sql`lower(${t.name})`)],
);

export const item = pgTable(
  "item",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: householdId(),
    name: text("name").notNull(),
    description: text("description"),
    quantity: integer("quantity"),
    brandId: uuid("brand_id").references(() => brand.id, { onDelete: "set null" }),
    categoryId: uuid("category_id").references(() => category.id, { onDelete: "set null" }),
    locationId: uuid("location_id").references(() => location.id, { onDelete: "set null" }),
    modelNumber: text("model_number"),
    serialNumber: text("serial_number"),
    purchaseDate: date("purchase_date", { mode: "string" }),
    purchasePriceCents: integer("purchase_price_cents"),
    currency: text("currency").notNull().default("EUR"),
    store: text("store"),
    warrantyUntil: date("warranty_until", { mode: "string" }),
    notes: text("notes"),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    // Soft delete: hidden from lists, still in the database.
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    searchVector: tsvector("search_vector").generatedAlwaysAs(
      sql`to_tsvector('simple',
        coalesce(name, '') || ' ' || coalesce(description, '') || ' ' ||
        coalesce(model_number, '') || ' ' || coalesce(serial_number, '') || ' ' ||
        coalesce(store, '') || ' ' || coalesce(notes, ''))`,
    ),
    ...timestamps,
  },
  (t) => [
    index("item_household_active_idx").on(t.householdId).where(sql`${t.deletedAt} is null`),
    index("item_location_idx").on(t.locationId),
    index("item_category_idx").on(t.categoryId),
    index("item_brand_idx").on(t.brandId),
    index("item_warranty_idx").on(t.householdId, t.warrantyUntil),
    index("item_search_idx").using("gin", t.searchVector),
  ],
);

export const attachmentKind = pgEnum("attachment_kind", ["photo", "receipt", "manual", "other"]);

// Files stored in S3-compatible storage (RustFS).
// Each attachment (including a receipt) belongs to exactly one item.
export const attachment = pgTable(
  "attachment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: householdId(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => item.id, { onDelete: "cascade" }),
    kind: attachmentKind("kind").notNull(),
    storageKey: text("storage_key").notNull().unique(),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    size: bigint("size", { mode: "number" }).notNull(),
    isPrimary: boolean("is_primary").notNull().default(false),
    // False until the browser has finished uploading to storage.
    isUploaded: boolean("is_uploaded").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("attachment_item_idx").on(t.itemId),
    // A receipt covers exactly one item, and an item has at most one receipt.
    uniqueIndex("attachment_one_receipt_per_item_idx")
      .on(t.itemId)
      .where(sql`${t.kind} = 'receipt'`),
  ],
);

// Relations to auth tables are defined only from this side (see code-conventions skill).
export const inventoryRelations = defineRelationsPart(
  { location, category, brand, item, attachment, organization, user },
  (r) => ({
    location: {
      parent: r.one.location({ from: r.location.parentId, to: r.location.id, alias: "location_tree" }),
      children: r.many.location({ alias: "location_tree" }),
      items: r.many.item(),
    },
    category: {
      parent: r.one.category({ from: r.category.parentId, to: r.category.id, alias: "category_tree" }),
      children: r.many.category({ alias: "category_tree" }),
      items: r.many.item(),
    },
    brand: {
      items: r.many.item(),
    },
    item: {
      household: r.one.organization({
        from: r.item.householdId,
        to: r.organization.id,
        optional: false,
      }),
      brand: r.one.brand({ from: r.item.brandId, to: r.brand.id }),
      category: r.one.category({ from: r.item.categoryId, to: r.category.id }),
      location: r.one.location({ from: r.item.locationId, to: r.location.id }),
      createdBy: r.one.user({ from: r.item.createdById, to: r.user.id }),
      attachments: r.many.attachment(),
    },
    attachment: {
      item: r.one.item({ from: r.attachment.itemId, to: r.item.id, optional: false }),
    },
  }),
);
