# Backend modules (apps/api)

How a feature module is built on the API side: files, layers, GraphQL conventions, errors and permissions. Read this before adding or changing a module, an entity, a query or a mutation.

The code snippets show the intended shape. Check the exact Pothos plugin options against the installed versions, and once the first module is implemented, keep these examples in sync with the real code.

## Contents

1. Module layout
2. Registration
3. Layers: validation, service, resolver, types
4. GraphQL naming
5. Schema conventions
6. Typed errors
7. Auth, households and roles
8. Soft deletes
9. Tooling
10. Checklist for a new module

## 1. Module layout

One folder per module. Inside it, files are split per entity once the module has more than one:

```
apps/api/src/
  graphql/
    builder.ts            the one shared Pothos builder (plugins, scalars, context type)
    context.ts            per-request context: user, active household, role
    errors.ts             shared error types: ValidationError, NotFoundError, ConflictError
    schema.ts             MODULES list, registers each module, builds and prints the schema
  modules/
    core/                 the platform's core entities (no GraphQL prefix)
      auth.config.ts          Better Auth setup; spans user + household
      core.module.ts          registerCoreModule(): registers user + household
      user/
        user.schema.ts        user, session, account, verification tables
        user.service.ts / user.types.ts / user.resolver.ts / user.validation.ts
      household/
        household.schema.ts   organization (= household), member, invitation tables
        household.service.ts / household.types.ts / household.resolver.ts / ...
    inventory/
      inventory.schema.ts     tables + relations
      inventory.module.ts     registerInventoryModule()
      item.validation.ts      zod schemas for item inputs
      item.service.ts         business logic + database access
      item.types.ts           Pothos object types, inputs, enums for items
      item.resolver.ts        item queries + mutations
      location.validation.ts / location.service.ts / location.types.ts / location.resolver.ts
      ...
```

`core` is the one module with sub-folders: user and household are each shaped like a small module of their own (schema, service, types, resolver, validation), and `core.module.ts` registers both. Household depends on user (members point to users), never the other way round.

Pothos has a single schema builder, so modules can't be fully separate; they plug into the shared builder from `graphql/builder.ts`. Everything else about a module stays in its folder.

## 2. Registration

Registration is explicit: importing a file does not add anything to the schema.

- Every `*.types.ts` and `*.resolver.ts` exports a `register<Entity>Types()` / `register<Entity>Resolvers()` function.
- `<module>.module.ts` exports `register<Module>Module()`, which calls them in order: types first, then resolvers.
- `graphql/schema.ts` holds the list of modules and calls each one before `builder.toSchema()`. Taking a module out of the list removes all its types and operations.

```ts
// graphql/schema.ts
const MODULES = [registerCoreModule, registerInventoryModule] as const;
```

Types referenced from other files (a resolver returning `InventoryItem`, another module linking to it) are declared at the top of the types file as a ref, and implemented inside the register function:

```ts
// item.types.ts
export const InventoryItemRef = builder.objectRef<Item>("InventoryItem");

export const registerItemTypes = (): void => {
  InventoryItemRef.implement({ fields: (t) => ({ ... }) });
};
```

For tables, the Drizzle plugin variant (`builder.drizzleObject`) follows the same pattern: create it inside the register function and keep the exported name stable.

## 3. Layers: validation, service, resolver, types

| File | Does | Does not |
|---|---|---|
| `*.validation.ts` | Zod schemas for input **shape and format**: required fields, lengths, number ranges, date formats. | Database checks or business rules. |
| `*.service.ts` | **All business logic**: household scoping, "does this location belong to your household?", soft deletes, defaults, queries. Throws domain errors (`NotFoundError`, `ConflictError`). | Know about GraphQL, the request or roles. |
| `*.resolver.ts` | **Permission checks** (`authScopes`), wiring arguments to the service, choosing which errors the operation can return. | Query the database or contain business rules. |
| `*.types.ts` | Pothos object types, input types, enums and computed fields (e.g. `warrantyStatus`, which calls a service helper). | Business logic beyond simple field mapping. |

### Validation

Zod schemas are defined in the module and attached to arguments through the Pothos zod plugin, so invalid input never reaches the resolver body:

```ts
// item.validation.ts
export const createItemSchema = z.object({
  name: z.string().trim().min(1).max(200),
  quantity: z.number().int().min(1).nullish(),
  purchaseDate: z.iso.date().nullish(),
});
```

### Service

Services take a plain context and plain inputs, so they can be called from resolvers, auth hooks, scripts and tests alike:

```ts
// graphql/context.ts (shared)
export type ServiceContext = { readonly userId: string; readonly householdId: string };

// item.service.ts
export const createItem = async (ctx: ServiceContext, input: CreateItemInput): Promise<Item> => {
  await assertLocationInHousehold(ctx, input.locationId);
  const [created] = await db.insert(item).values({ ...input, householdId: ctx.householdId, createdById: ctx.userId }).returning();
  ...
};
```

Every query in a service filters on `ctx.householdId`. Never accept a household ID from input.

### Resolver

```ts
// item.resolver.ts
export const registerItemResolvers = (): void => {
  builder.mutationField("inventoryCreateItem", (t) =>
    t.field({
      type: InventoryItemRef,
      authScopes: { householdMember: true },
      errors: { types: [ValidationError, NotFoundError] },
      args: { input: t.arg({ type: InventoryCreateItemInput, required: true, validate: createItemSchema }) },
      resolve: (_root, { input }, ctx) => createItem(ctx.service, input),
    }),
  );
};
```

## 4. GraphQL naming

- **Feature modules are prefixed** with the module name, in PascalCase for types and camelCase for operations: `InventoryItem`, `InventoryLocation`, `inventoryItems`, `inventoryItem`, `inventoryCreateItem`, `inventoryDeleteItem`. The prefix comes first, so a module's operations sit together alphabetically in GraphiQL and codegen.
- **Core entities are not prefixed.** User and household are the platform's core actors and every module uses them: `User`, `Household`, `HouseholdMember`, `me`, `currentHousehold`. Only add something to core if it's truly platform-wide.
- Inputs: `<Module><Verb><Entity>Input` (`InventoryCreateItemInput`). Filters and sorts: `<Module><Entity>Filter` / `<Module><Entity>Sort`.
- Mutation results: `<Module><Verb><Entity>Result`, a union generated by the errors plugin (see section 6).
- Pages: `<Module><Entity>Page`.
- Verbs: `create`, `update`, `delete`, plus specific actions where a generic update would be unclear (`inventoryMoveItem`, `inventorySetPrimaryPhoto`).

## 5. Schema conventions

- **IDs**: plain UUIDs as `ID!`. No Relay global IDs.
- **Nullability**: non-null by default. Mark a field nullable only when the data is optional (`brand`, `warrantyUntil`, `quantity`).
- **Scalars**: `Date` (`"2026-12-02"`) for calendar dates like purchase date and warranty end; `DateTime` (ISO 8601 timestamp) for `createdAt`/`updatedAt`/`deletedAt`.
- **Money**: an object type, never a bare number: `Money { amountCents: Int!, currency: String! }`. Amounts are integers in cents.
- **Enums**: GraphQL enums are built from the `as const` arrays in the code (`ATTACHMENT_KINDS` → `InventoryAttachmentKind`). No TypeScript `enum`.
- **Pagination**: offset/limit, returning a page object. `limit` defaults to 25 and is capped at 100.
  ```graphql
  inventoryItems(filter: InventoryItemFilter, sort: InventoryItemSort, offset: Int = 0, limit: Int = 25): InventoryItemPage!
  type InventoryItemPage { nodes: [InventoryItem!]!, totalCount: Int!, offset: Int!, limit: Int! }
  ```
- **Relations**: expose related entities as fields (`InventoryItem.location`), loaded through the Drizzle plugin so nested queries don't cause one database query per row.
- **No subscriptions** for now. The frontend refetches after mutations. Don't design anything that would block adding subscriptions later.

## 6. Typed errors

Mutations return a union of the success type and the errors that can happen, using `@pothos/plugin-errors`:

```graphql
inventoryCreateItem(input: InventoryCreateItemInput!): InventoryCreateItemResult!
union InventoryCreateItemResult = InventoryCreateItemSuccess | ValidationError | NotFoundError
```

Shared error types live in `graphql/errors.ts` and carry **codes, never display text**. The Angular app translates codes into NL/EN:

```graphql
enum ErrorCode { VALIDATION_FAILED NOT_FOUND CONFLICT FORBIDDEN UNAUTHENTICATED }
type ValidationError { code: ErrorCode!, issues: [FieldIssue!]! }
type FieldIssue { path: [String!]!, code: String! }   # e.g. ["name"], "too_small"
type NotFoundError { code: ErrorCode!, entity: String! }
type ConflictError { code: ErrorCode!, field: String }
```

- Zod failures map to `ValidationError` automatically, one issue per field, with the zod issue code (`too_small`, `invalid_format`, …).
- Services throw the matching error classes (`throw new NotFoundError("InventoryLocation")`); the errors plugin turns them into the union member.
- List only the errors an operation can actually return in its `errors.types`.
- Not being logged in, or lacking the role, is a normal GraphQL error (`UNAUTHENTICATED` / `FORBIDDEN` in `extensions.code`), not a union member, because every operation can hit it.
- Unexpected errors are logged on the server and returned as a generic error; never leak stack traces or SQL.

## 7. Auth, households and roles

- **Deny by default.** The scope-auth plugin requires login on every field unless it's explicitly marked public. A new field can't become public by accident.
- **The household always comes from the session** (`activeOrganizationId`), never from arguments. The context builds `ctx.service = { userId, householdId }` once per request.
- **Login flows go through Better Auth's client** (sign-up, login, logout, invites, switching household). GraphQL only exposes data: `me`, `currentHousehold`, its members.
- **Roles** (Better Auth member roles). Use these scopes in `authScopes`:

| Action | member | admin | owner | scope |
|---|---|---|---|---|
| View, create and edit items, locations, categories, brands | ✓ | ✓ | ✓ | `householdMember` |
| Soft-delete items | ✓ | ✓ | ✓ | `householdMember` |
| Delete locations, categories, brands | | ✓ | ✓ | `householdAdmin` |
| See deleted items (later) | | ✓ | ✓ | `householdAdmin` |
| Invite and remove members, change roles | | ✓ | ✓ | `householdAdmin` |
| Delete the household, transfer ownership | | | ✓ | `householdOwner` |

`householdAdmin` includes owners, and `householdMember` includes everyone in the household.

## 8. Soft deletes

- Items are soft-deleted (`deleted_at`); users are deactivated (`deactivated_at`). Services filter these out in **every** query by default.
- Deleted items are hidden from everyone for now. An admin-only view (a filter option or a separate query) comes later; add it as a new argument or query so existing fields keep their meaning.

## 9. Tooling

- The schema is printed to `apps/api/schema.graphql` (`pnpm --filter @home-hub/api schema:print`, also run by `dev`) and committed. Regenerate it in the same commit as any schema change; the Angular codegen reads this file.
- GraphiQL (Yoga's query explorer) is enabled in development only.

## 10. Checklist for a new module

1. Propose the tables to the user first (see the user's schema rules), then add `<module>.schema.ts` with tables and a `defineRelationsPart`, re-export it from `db/schema.ts` and merge the relations in `db/index.ts`.
2. Generate the migration and show it before running it.
3. Per entity: `*.validation.ts`, `*.service.ts`, `*.types.ts`, `*.resolver.ts`.
4. `<module>.module.ts` with `register<Module>Module()`, then add it to `MODULES` in `graphql/schema.ts`.
5. Prefix all types and operations with the module name.
6. Give every field an explicit `authScopes`, and every mutation a typed `errors` list.
7. Print the schema, run `pnpm lint` and `pnpm typecheck`.
