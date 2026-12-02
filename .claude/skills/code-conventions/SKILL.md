---
name: code-conventions
description: Coding conventions for the Home Hub monorepo — feature-module code organization (schema + relations + DB operations grouped per module), backend module and GraphQL conventions (Pothos types/resolvers/services/validation per entity, module prefixes, typed errors, roles), import order and grouping, ESLint (flat config with stylistic formatting, no Prettier), naming of files and identifiers, when to write comments, TypeScript rules (type vs interface, no enums, no any), and export/function style. Use this skill whenever you write, edit, refactor or review any TypeScript, Angular or config code in this repo, set up or change ESLint, add a new package or app, or fix lint errors — even for small edits, so new code matches the existing style.
---

# Home Hub code conventions

These rules apply to every TypeScript file in the repo (`apps/api`, `apps/web`, `packages/*`). Most of them are enforced by ESLint; the rest are judgment calls described below. The goal is code that looks like one person wrote it, so a diff only shows what actually changed.

## Workflow

1. Before writing code in a package, check that it has an `eslint.config.mjs`. If ESLint isn't set up yet, set it up from [assets/eslint.config.mjs](assets/eslint.config.mjs) (see "Setting up ESLint" below).
2. Write the code following the rules in this file.
3. Run `pnpm lint` (or `pnpm --filter <package> lint`) and fix every error before calling the work done. Use `pnpm lint --fix` for formatting and import order; fix the rest by hand.
4. Don't silence a rule to get green. If a rule really doesn't fit a line, use `// eslint-disable-next-line <rule> -- <reason>` with a reason. Never disable a rule for a whole file unless a tool forces the shape of that file.

## Code organization: keep related code together

Group code by feature (module), not by technical layer. Everything about one feature lives in one folder, so a change to "items" touches one place instead of five. Before creating a new file, look for the module it belongs to; before creating a shared/generic folder, check whether the code is really used by more than one module.

### Backend (`apps/api`)

```
src/
  modules/
    inventory/
      inventory.schema.ts     tables + their relations
      inventory.module.ts     registerInventoryModule()
      item.validation.ts      zod input schemas
      item.service.ts         business logic + database access
      item.types.ts           Pothos types, inputs, enums
      item.resolver.ts        queries + mutations, permission checks
      location.*.ts, ...      same pattern per entity
    core/                     the platform's core entities, not prefixed in GraphQL
      auth.config.ts          Better Auth setup (spans user + household)
      core.module.ts          registerCoreModule()
      user/                   user.schema.ts, user.service.ts, user.types.ts, ...
      household/              household.schema.ts, household.service.ts, ...
  db/
    schema.ts             barrel: re-exports every *.schema.ts
    index.ts              drizzle client, merges the relation parts
  graphql/                shared builder, context, errors, schema assembly only
```

**Before adding or changing a module, entity, query or mutation, read [references/backend-modules.md](references/backend-modules.md).** It covers registration, the layer split, GraphQL naming (module prefixes, core entities), typed errors, roles and soft deletes. In short:

- **Business logic lives in services, permission checks in resolvers.** Validation is a zod schema in the module, applied through the Pothos zod plugin. Services never see GraphQL; resolvers never query the database.
- **Modules register explicitly** through `register<Module>Module()`, listed in `graphql/schema.ts`.
- **Feature types and operations get a module prefix** (`InventoryItem`, `inventoryCreateItem`). The core entities, user and household, don't (`User`, `Household`, `me`).
- **Mutations return typed error unions with codes, never display text.** Lists use offset/limit pages.

- **Tables and their relations live in the same `*.schema.ts` file.** Define relations with `defineRelationsPart` right below the tables, and merge the parts in `db/index.ts`:
  ```ts
  // modules/inventory/inventory.schema.ts
  export const inventoryRelations = defineRelationsPart({ item, brand, organization }, (r) => ({
    item: {
      brand: r.one.brand({ from: r.item.brandId, to: r.brand.id }),
      household: r.one.organization({ from: r.item.householdId, to: r.organization.id }),
    },
  }));

  // db/index.ts
  export const relations = { ...userRelations, ...householdRelations, ...inventoryRelations };
  ```
- Each table's relations are defined in exactly one part. Merging spreads the parts, so a second definition for the same table silently replaces the first.
- A relation that crosses modules is defined in the module that depends on the other one, as a `one` relation from its own table (`item.household` lives in inventory, not in auth). Don't add the reverse `many` (`organization.items`) in the other module. Query from the dependent side instead (find items by `householdId`), which also keeps imports one-way and prevents circular imports between schema files.
- **All database operations for a feature go in that module's `*.service.ts`.** Resolvers, auth hooks and other modules call the service; they don't build their own queries against another module's tables. Several user-related queries means they belong together in `core/user/user.service.ts`, not spread across resolvers.
- A module may import from another module's service or schema, but avoid cycles. If two modules need each other, the shared part probably belongs in a third module or in the dependent module.

### Frontend (`apps/web`)

```
src/app/
  core/                  app-wide singletons: auth, apollo, shell layout, guards
  shared/                small reusable UI pieces used by 2+ modules
  modules/
    inventory/
      inventory.routes.ts
      item-list/
        item-list.component.ts
        item-list.component.html
      item-form/
      item.service.ts
      item.graphql.ts     queries/mutations used by this module
```

- A component's `.ts`, `.html` and test file sit side by side in one folder.
- GraphQL operations live in the module that uses them, not in a global `queries` folder.
- Only move code into `shared/` once a second module actually needs it.

### Tests

Test files sit next to the file they test (`item.service.ts` → `item.service.test.ts`).

## Formatting

Enforced by `@stylistic` in ESLint (there is no Prettier):

- Double quotes, semicolons, 2-space indentation.
- Trailing commas on multi-line arrays, objects, parameters and imports.
- Max line length 100 (strings, URLs and template literals may run longer).
- LF line endings, a final newline, no trailing whitespace.
- `1tbs` braces; always use braces for `if`/`else`/loops, even on one line.

## Imports

Four groups, in this order, separated by one blank line. Within a group, sort by line length, longest first:

1. **Node built-ins** — always with the `node:` prefix (`node:fs/promises`, not `fs`).
2. **External packages** — everything from `node_modules` (`@angular/*`, `express`, `zod`, `drizzle-orm`).
3. **Workspace packages** — `@home-hub/*`.
4. **Relative imports** — `../` and `./`.

```ts
import { readFile } from "node:fs/promises";

import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import type { Household } from "@home-hub/shared";

import { itemService } from "./item.service.ts";
import { db } from "../db/index.ts";
```

- Names inside one import follow the same rule, longest first: `import { Component, inject, signal } from "@angular/core";`. Items of equal length are tie-broken alphabetically.
- Type-only imports use `import type { X }` and stay in their normal group (they are not moved to a separate block) and are sorted by length along with the other imports.
- In `apps/api`, relative imports include the `.ts` extension (the tsconfig rewrites them on build). In `apps/web`, leave extensions off, as the Angular CLI expects.
- No unused imports, no duplicate imports from the same module, no `import * as` except for schema barrels (for example `import * as schema from "../../db/schema.ts"`).

`perfectionist/sort-imports` fixes the order automatically with `--fix`. The groups only need attention for a new kind of import path; for example, a new workspace scope would need adding to `internalPattern`.

## Naming

| Thing | Convention | Example |
|---|---|---|
| Files and folders | kebab-case + type suffix | `item.service.ts`, `item-list.component.ts`, `auth.guard.ts`, `item.schema.ts`, `item.test.ts` |
| Variables, functions, parameters | camelCase | `householdId`, `getWarrantyStatus` |
| Booleans | `is` / `has` / `can` / `should` prefix | `isDeleted`, `hasWarranty`, `canEdit` |
| True constants (fixed at build time, module level) | UPPER_SNAKE_CASE | `MAX_UPLOAD_SIZE`, `DEFAULT_PAGE_SIZE` |
| Types, classes, Angular components | PascalCase, no `I`/`T` prefix | `Item`, `ItemListComponent`, not `IItem` |
| Database columns | snake_case in SQL, camelCase in Drizzle | `is_deleted` → `isDeleted` |
| GraphQL | module prefix first; types PascalCase, operations camelCase; inputs `<Module><Verb><Entity>Input`, results `<Module><Verb><Entity>Result`. Core entities (user, household) unprefixed | `InventoryItem`, `inventoryCreateItem`, `InventoryCreateItemInput`, `User`, `me` |

A value is a "true constant" when it's a literal that never changes and that you'd tune by hand (sizes, limits, keys). A `const` that holds a computed value, a service or a config object stays camelCase: `const db = drizzle(...)`.

Common type suffixes: `.service`, `.resolver`, `.schema`, `.types`, `.validation`, `.module`, `.utils`, `.guard`, `.component`, `.routes`, `.store`, `.config`, `.test`.

## TypeScript

- Use `type` for object shapes, unions and aliases. Only use `interface` when declaration merging is required (for example augmenting a library's types), and add a comment saying why.
- No `enum`. Use string unions, or an `as const` array when you need the values at runtime:
  ```ts
  export const ATTACHMENT_KINDS = ["photo", "receipt", "manual", "other"] as const;
  export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number];
  ```
- No `any`. Use `unknown` and narrow it (zod parse, `typeof`, type guards).
- No non-null assertions (`foo!`). Handle the `undefined` case, or throw a clear error.
- Prefer `readonly` arrays and properties for data that shouldn't be mutated.
- Let TypeScript infer local types; annotate function parameters and anything exported where inference would produce a wide or unclear type.

## Functions and exports

- Named exports only. No `export default`, except in files a tool requires it in (`eslint.config.mjs`, `drizzle.config.ts`, `vitest.config.ts`, and similar). Those are allowed in the ESLint config.
- Arrow functions for standalone functions: `export const getWarrantyStatus = (item: Item): WarrantyStatus => { ... };`
- Classes (Angular components, services, guards) use normal methods; class members don't need to be arrows unless they're passed as callbacks.
- Prefer early returns over nested `if`/`else`.
- Use `async`/`await` over `.then()` chains.

## Comments

Minimal. Code should explain itself through names and small functions. Write a comment only when the reader would otherwise get something wrong:

- a workaround for a library bug or limitation (link the issue if there is one),
- a business rule that isn't obvious from the code ("receipts belong to exactly one item"),
- a surprising decision, where the "obvious" fix would break something.

Don't:
- restate what the code does (`// increment counter`),
- leave commented-out code (git keeps the history),
- write TODOs without context. Use `// TODO(<scope>): <what and why>` instead, for example `// TODO(inventory): paginate once households have >1000 items`.

Comments and identifiers are in English. User-facing text never lives in code; it goes in the Transloco translation files (`nl.json`, `en.json`).

## Angular

- Standalone components only, with `ChangeDetectionStrategy.OnPush`.
- `inject()` instead of constructor injection.
- State in signals (`signal`, `computed`, `input()`, `output()`); use RxJS only for streams (HTTP, Apollo, events).
- Built-in control flow (`@if`, `@for`, `@switch`), not `*ngIf` / `*ngFor`.
- Typed reactive forms.
- One lazy-loaded route file per module (`inventory.routes.ts`).
- Component selector prefix is `app` (change it in the ESLint config if the project picks another).

## Commits

Conventional Commits, with the module or app as the scope: `feat(inventory): add warranty status`, `fix(api): reject inactive users at login`, `chore(eslint): enable import sorting`. Write the subject in English, in the imperative, lowercase, with no trailing period.

## Setting up ESLint

Use a single flat config at the repo root, copied from [assets/eslint.config.mjs](assets/eslint.config.mjs). The template covers both the API and the Angular app; adjust the `files` globs if the layout changes.

Install the dev dependencies at the root:

```
pnpm add -Dw eslint @eslint/js typescript-eslint @stylistic/eslint-plugin eslint-plugin-perfectionist eslint-plugin-unicorn angular-eslint globals
```

Add a `"lint": "eslint ."` script to each package and a `lint` task to `turbo.json`, so `pnpm lint` at the root lints everything. The config uses type-aware rules (for example the boolean prefix check), so each package needs a `tsconfig.json` that includes the files being linted.

When a convention in this file changes, update the ESLint template in the same change so the two never disagree.
