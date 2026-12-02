# Home Hub

A self-hosted web platform for managing things at home. Members of a household share one account space, and features are added as modules over time.

The first module is a **personal inventory**: keep track of your belongings, electronics, tools and major purchases, with serial numbers, receipts, warranty dates and photos, searchable by location, category and brand. A later phase adds receipt upload with AI (Gemini) that fills in the product details for you.

> **Status:** early development. The database schema and development services are in place; the API server and the web app are next.

## Stack

| Part | Technology |
|---|---|
| Monorepo | pnpm workspaces + Turborepo |
| API | Express, GraphQL Yoga, Pothos, TypeScript |
| Database | PostgreSQL + Drizzle ORM |
| Auth | Better Auth (email + password, households via organizations) |
| File storage | RustFS (S3-compatible) |
| Web app | Angular + Tailwind CSS *(planned)* |
| Linting | ESLint (flat config, stylistic rules, no Prettier) |

## Getting started

Requirements: Node.js 22+, pnpm 10, Docker.

```sh
pnpm install
cp .env.example .env        # then set BETTER_AUTH_SECRET to a long random string
pnpm db:up                  # starts Postgres and RustFS, creates the storage bucket
pnpm db:migrate             # creates the database tables
```

Generate a secret with:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Local services

| Service | Address |
|---|---|
| PostgreSQL | `localhost:5433` (5433 to avoid clashing with a locally installed Postgres) |
| S3 API (RustFS) | `http://localhost:9000` |
| Storage console | `http://localhost:9001` (log in with `S3_ACCESS_KEY` / `S3_SECRET_KEY` from `.env`) |

## Scripts

| Command | What it does |
|---|---|
| `pnpm db:up` | Start Postgres and file storage in Docker |
| `pnpm db:generate` | Create a migration from schema changes |
| `pnpm db:migrate` | Apply migrations |
| `pnpm lint` / `pnpm lint:fix` | Lint all packages / fix what can be fixed automatically |
| `pnpm typecheck` | Type-check all packages |

## Project structure

```
apps/
  api/                    GraphQL API
    src/modules/<name>/   one folder per feature: schema, services, GraphQL
    drizzle/              database migrations
packages/
  tsconfig/               shared TypeScript config
.claude/skills/           coding conventions used when working on this repo
```

Code is grouped by feature module rather than by technical layer. The conventions (imports, naming, comments, ESLint setup) are described in [`.claude/skills/code-conventions/SKILL.md`](.claude/skills/code-conventions/SKILL.md).

## Roadmap

1. Foundation: monorepo, database, auth, API server, web app shell
2. Inventory: items, locations, categories and brands
3. Photos and receipts per item
4. Search, filters and warranty overview
5. Receipt reading with Gemini
6. Production deployment with Docker
