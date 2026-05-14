# Freemans TADA AutoFill

An AI-powered corporate automation tool for TADA (Travel Allowance & Daily Allowance) Expense Reimbursement. Upload old Excel sheets to learn routes automatically, then generate filled monthly TADA sheets with a single click.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm --filter @workspace/tada-autofill run dev` — run the frontend
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- Frontend: React + Vite (Wouter routing, TanStack Query, shadcn/ui)
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- Excel: ExcelJS (xlsx read/write with formatting preservation)
- File uploads: Multer
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `lib/api-spec/openapi.yaml` — OpenAPI spec (source of truth for all API contracts)
- `lib/db/src/schema/` — Drizzle ORM schema (routes, settings, generation_history tables)
- `lib/api-client-react/src/generated/` — generated React Query hooks
- `lib/api-zod/src/generated/` — generated Zod schemas for server validation
- `artifacts/api-server/src/routes/` — Express route handlers (routes, settings, sheets, stats)
- `artifacts/api-server/src/lib/` — logger singleton
- `artifacts/tada-autofill/src/` — React frontend
- `artifacts/api-server/generated/` — generated Excel output files (downloaded by users)
- `artifacts/api-server/uploads/` — temporary upload staging (auto-cleaned)

## Architecture decisions

- **Excel via ExcelJS**: Uses ExcelJS for full formatting preservation (borders, colors, merged cells, formulas). Yellow cell detection skips office-use columns automatically.
- **Smart column detection**: Scans first 15 rows of each sheet for header keywords to dynamically locate From/To/Distance/Rate/TA columns — works even if sheets differ month-to-month.
- **Route key normalization**: Stores routes normalized (lowercase, trimmed) to avoid duplicates from slight spelling variations.
- **OpenAPI-first**: All API contracts defined in YAML, codegen produces typed hooks (frontend) and Zod schemas (backend) — no hand-written types.
- **Settings seeded on first GET**: Settings row is auto-created on first access if missing — no migration step needed.

## Product

- **Analyze Sheet**: Upload any old TADA Excel sheet → automatically extract and save From/To/Distance route data into the database
- **Generate Sheet**: Upload a blank monthly template + enter travel entries (date, from, to, mode) → app auto-fills distance/rate/TA, downloads filled Excel
- **Route Database**: Browse, search, add, edit, delete all learned routes. Tracks usage count.
- **Settings**: Configure per-km rates for Bike (₹4), Car (₹10), Train (₹2), Bus (₹2)
- **Generation History**: Full history of all generated sheets with download links and totals

## User preferences

- Currency in Indian Rupees (₹)
- Travel modes: Bike, Car, Train, Bus
- Default rates: Bike ₹4/km, Car ₹10/km, Train ₹2/km, Bus ₹2/km

## Gotchas

- Run codegen after every OpenAPI spec change: `pnpm --filter @workspace/api-spec run codegen`
- The `generated/` and `uploads/` directories in the API server are runtime artifacts — don't commit them
- ExcelJS yellow cell detection uses RGB thresholds (high R+G, low B) to identify office-use protected columns

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
