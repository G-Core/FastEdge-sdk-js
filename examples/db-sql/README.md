[← Back to examples](../README.md)

# SQL database (Drizzle)

Reads users from a Database bound to the app under the Binding name `main`, using
[Drizzle](https://orm.drizzle.team) over `fastedge::db/sql`. The Database is PostgreSQL, so the SQL
Drizzle sends is PostgreSQL's. Same table, data and behaviour as the Rust example
([`examples/http/wasi/db_sql`](https://github.com/G-Core/FastEdge-sdk-rust/tree/main/examples/http/wasi/db_sql)
in FastEdge-sdk-rust), so the two can be compared side by side.

| File            | Role                                                                       |
| --------------- | -------------------------------------------------------------------------- |
| `src/schema.ts` | The table, as TypeScript types for Drizzle queries                         |
| `src/setup.ts`  | Creates the table and two sample rows; fixed statements, safe to run again |
| `src/db.ts`     | Drizzle `pg-proxy` driver over `SqlDatabase` (the whole glue)              |
| `src/index.ts`  | The app                                                                    |

## Setup

1. Bind a Database to the app under the Binding name `main`. The app never sees the connection
   details; the host resolves `SqlDatabase.open('main')`.
2. Deploy the app, then create the table once:

```sh
curl -X POST https://<your-app-url>/setup
# {"ok":true}
```

`/setup` runs the `CREATE TABLE IF NOT EXISTS` and sample-row `INSERT` in one `SqlDatabase.batch`
transaction. It takes no input, so it is safe to leave in an example; in your own app, put schema
changes behind authentication or run them from your own tooling, and do not call it from several
places at once.

## Usage

```
GET /       → 200 [{"id":1,"email":"ann@example.com","nickname":null,"created":"…+00","meta":{"plan":"pro"}}, …]
GET /?id=2  → 200 {"id":2,"email":"bob@example.com","nickname":"bobby","created":"…+00","meta":{"plan":"free"}}
GET /?id=9  → 404 {"error":"not found"}
```

## Error responses

| Condition                   | Status | Body                                                                   |
| --------------------------- | ------ | ---------------------------------------------------------------------- |
| No Database bound to `main` | 500    | `{"error":"no such database"}`                                         |
| `POST /setup` not run yet   | 500    | `{"error":"relation \"example_users\" does not exist","code":"42P01"}` |
| `GET /setup` (not POST)     | 405    | `{"error":"use POST /setup"}`                                          |

## Notes

- Tested with `drizzle-orm` 0.44.7.
- `db.transaction()` is not supported (each query is a separate request to the database). For atomic
  multi-statement work use `SqlDatabase.batch([{ sql, params }, …])`, which runs in one transaction.
- Database errors arrive as `SqlError` (Drizzle's `error.cause`) with `kind` and the PostgreSQL
  SQLSTATE in `code`.

## Build

```sh
npm run build
# Output: dist/db-sql.wasm
```
