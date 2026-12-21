# Databases

Use a Database bound to your FastEdge application from JavaScript with `fastedge::db/sql`.

## Overview

A Database is a PostgreSQL database bound to the application by a Binding name (for example `"main"`). The binding is part of the application's configuration, outside the code. The host holds the connection details; the application only knows the Binding name and never sees credentials or connection strings.

The `fastedge::db/sql` module exposes the Database through `SqlDatabase`. The interface is dialect-neutral: SQL text, placeholders and error codes are those of the bound Database. Because the Database is PostgreSQL, this document shows PostgreSQL placeholders (`$1`, `$2`, ...) and PostgreSQL type mapping.

```js
/// <reference types="@gcoredev/fastedge-sdk-js" />

import { SqlDatabase, SqlError } from 'fastedge::db/sql';
```

## SqlDatabase

### `SqlDatabase.open`

```ts
static open(name: string): SqlDatabase;
```

| Parameter | Type     | Description                                 |
| --------- | -------- | ------------------------------------------- |
| `name`    | `string` | The Binding name of the Database to open.   |

`open` is synchronous. It throws `SqlError` with `kind: 'config'` if no Database is bound to `name`.

### `query`

```ts
query<T = Record<string, SqlValue>>(
  sql: string,
  params?: SqlParam[],
  options?: SqlQueryOptions,
): Promise<SqlResult<T>>;
```

Runs one statement with positional parameters (`$1`, `$2`, ...). The statement auto-commits. `T` is not checked at runtime.

| Parameter | Type              | Description                                  |
| --------- | ----------------- | -------------------------------------------- |
| `sql`     | `string`          | The SQL text, using `$1`, `$2`, ... placeholders. |
| `params`  | `SqlParam[]`      | Values for the placeholders. Optional.       |
| `options` | `SqlQueryOptions` | Result options. Optional.                    |

### `batch`

```ts
batch(statements: SqlStatement[], options?: SqlQueryOptions): Promise<SqlResult[]>;
```

Runs several statements in one transaction: all commit or none do. Returns one `SqlResult` per statement, in order.

| Parameter    | Type              | Description                          |
| ------------ | ----------------- | ------------------------------------ |
| `statements` | `SqlStatement[]`  | The statements to run, in order.     |
| `options`    | `SqlQueryOptions` | Result options. Optional.            |

### Ordering and concurrency

`query` and `batch` start immediately and run concurrently with each other and with `fetch`, so `Promise.all` of several queries takes about one round trip. Calls that are not awaited may run in any order. Await a write before relying on it, and use `batch` for ordered or atomic work.

## Types

### `SqlQueryOptions`

```ts
interface SqlQueryOptions {
  rowMode?: 'object' | 'array';
}
```

| Field     | Type                   | Description                                                                   |
| --------- | ---------------------- | ----------------------------------------------------------------------------- |
| `rowMode` | `'object' \| 'array'`  | `'array'` returns each row as an array in column order. Default: objects.     |

### `SqlStatement`

```ts
interface SqlStatement {
  sql: string;
  params?: SqlParam[];
}
```

| Field    | Type         | Description                                   |
| -------- | ------------ | --------------------------------------------- |
| `sql`    | `string`     | The SQL text.                                 |
| `params` | `SqlParam[]` | Values for the placeholders. Optional.        |

### `SqlResult`

```ts
interface SqlResult<T = Record<string, SqlValue>> {
  rows: T[];
  rowCount: number;
  columns: SqlColumn[];
}
```

| Field      | Type          | Description                                                                                         |
| ---------- | ------------- | --------------------------------------------------------------------------------------------------- |
| `rows`     | `T[]`         | Rows keyed by column name, or arrays in column order with `rowMode: 'array'`.                       |
| `rowCount` | `number`      | Rows returned (`SELECT`) or affected (`INSERT`, `UPDATE`, `DELETE`).                                |
| `columns`  | `SqlColumn[]` | Column descriptions, in column order.                                                               |

### `SqlColumn`

```ts
interface SqlColumn {
  name: string;
  typeName: string;
}
```

| Field      | Type     | Description                                                                                                                                  |
| ---------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`     | `string` | Column name or alias.                                                                                                                        |
| `typeName` | `string` | The database's name for the column type, lower case (for example `'int4'`, `'timestamptz'`, `'int4[]'`). Empty when the host cannot name it, such as for user-defined types. |

### `SqlParam`

```ts
type SqlParam = null | undefined | boolean | number | bigint | string | Uint8Array | Date | object;
```

A parameter for a `$1`, `$2`, ... placeholder.

| JavaScript value | Sent as                                      |
| ---------------- | -------------------------------------------- |
| `bigint`         | `int8`                                       |
| `Uint8Array`     | `bytea`                                      |
| `Date`           | ISO-8601 text                                |
| other `object`   | JSON text                                    |
| everything else  | Text, cast by the database                   |

### `SqlValue`

```ts
type SqlValue = SqlJson | Uint8Array;
```

A result value. PostgreSQL types map to JavaScript as follows:

| PostgreSQL                                   | JavaScript                                    |
| -------------------------------------------- | --------------------------------------------- |
| `int2`, `int4`, `float4`, `float8`           | `number`                                      |
| `int8`, `numeric`                            | `string` (no precision loss)                  |
| `bool`                                       | `boolean`                                     |
| `json`, `jsonb`                              | Parsed value                                  |
| `bytea`                                      | `Uint8Array`                                  |
| `timestamptz`                                | `string`, PostgreSQL text format in UTC       |
| Anything else (dates, uuid, arrays, ...)     | `string`, PostgreSQL text format              |
| `NULL`                                       | `null`                                        |

### `SqlJson`

```ts
type SqlJson = null | boolean | number | string | SqlJson[] | { [key: string]: SqlJson };
```

A parsed JSON value, as returned for `json` and `jsonb` columns.

## Errors

### `SqlError`

```ts
class SqlError extends Error {
  readonly name: 'SqlError';
  readonly kind: SqlErrorKind;
  readonly code?: string;
  readonly detail?: string;
  readonly hint?: string;
  readonly constraint?: string;
}
```

`open` throws `SqlError`. `query` and `batch` reject with it.

| Field        | Type           | Description                                                                                                  |
| ------------ | -------------- | ------------------------------------------------------------------------------------------------------------ |
| `kind`       | `SqlErrorKind` | The category of the error. See the table below.                                                              |
| `code`       | `string`       | The database's error code: the `SQLSTATE` for PostgreSQL (for example `'23505'`, unique violation). Set for most `query` errors. Optional. |
| `detail`     | `string`       | Additional detail from the database. Optional.                                                               |
| `hint`       | `string`       | A hint from the database. Optional.                                                                          |
| `constraint` | `string`       | Name of the violated constraint, for constraint errors. Optional.                                            |

### `SqlErrorKind`

```ts
type SqlErrorKind =
  | 'config'
  | 'access-denied'
  | 'connection'
  | 'timeout'
  | 'limit'
  | 'query'
  | 'internal';
```

| Kind              | Meaning                                                                                              |
| ----------------- | ---------------------------------------------------------------------------------------------------- |
| `'config'`        | Unknown Binding, bad credentials or database name.                                                   |
| `'access-denied'` | Access to the Database was denied.                                                                   |
| `'connection'`    | The Database could not be reached.                                                                   |
| `'timeout'`       | The call exceeded the host's time limit. The statement may or may not have been applied.             |
| `'limit'`         | A host or backend limit was exceeded (response size, statements per batch, sub-requests).            |
| `'query'`         | The Database rejected the statement. See `code`.                                                     |
| `'internal'`      | An internal error.                                                                                   |

### Reading the SQLSTATE

For a PostgreSQL Database, `SqlError.code` is the `SQLSTATE`. Check the error with `instanceof SqlError`, then compare `code`. There is no module of `SQLSTATE` constants; compare against the string codes.

```js
/// <reference types="@gcoredev/fastedge-sdk-js" />

import { SqlDatabase, SqlError } from 'fastedge::db/sql';

async function app(event) {
  const db = SqlDatabase.open('main');
  try {
    const { rows } = await db.query('select id, email from users where id = $1', [42]);
    return Response.json(rows[0] ?? null);
  } catch (error) {
    if (error instanceof SqlError && error.code === '42P01') {
      return new Response('Table missing', { status: 500 });
    }
    throw error;
  }
}

addEventListener('fetch', (event) => event.respondWith(app(event)));
```

## Example

The following application reads a user, then uses `batch` to insert a row and update a counter atomically, and maps a unique violation (`23505`) to a `409` response.

```js
/// <reference types="@gcoredev/fastedge-sdk-js" />

import { SqlDatabase, SqlError } from 'fastedge::db/sql';

async function app(event) {
  const db = SqlDatabase.open('main');
  const url = new URL(event.request.url);
  const email = url.searchParams.get('email');

  try {
    if (email === null) {
      const { rows, rowCount } = await db.query(
        'select id, email, created from users order by id limit $1',
        [10],
      );
      return Response.json({ rowCount, rows });
    }

    const results = await db.batch([
      { sql: 'insert into users (email) values ($1) returning id', params: [email] },
      { sql: 'update stats set value = value + 1 where name = $1', params: ['signups'] },
    ]);

    return Response.json({ id: results[0].rows[0].id }, { status: 201 });
  } catch (error) {
    if (error instanceof SqlError) {
      if (error.code === '23505') {
        return Response.json({ error: 'email already registered' }, { status: 409 });
      }
      return Response.json({ kind: error.kind, code: error.code ?? null }, { status: 500 });
    }
    throw error;
  }
}

addEventListener('fetch', (event) => event.respondWith(app(event)));
```

Use `rowMode: 'array'` to receive rows as arrays in column order:

```js
/// <reference types="@gcoredev/fastedge-sdk-js" />

import { SqlDatabase, type SqlValue } from 'fastedge::db/sql';

async function app(event) {
  const db = SqlDatabase.open('main');
  const { rows, columns } = await db.query('select id, email from users order by id', [], {
    rowMode: 'array',
  });
  return Response.json({ columns: columns.map((c) => c.name), rows });
}

addEventListener('fetch', (event) => event.respondWith(app(event)));
```

## Using Drizzle

The `examples/db-sql` example shows [Drizzle](https://orm.drizzle.team) over `fastedge::db/sql`. It uses the Drizzle `pg-proxy` driver, with `SqlDatabase.query` as the proxy callback. Drizzle requests rows as arrays for `method === 'all'`, so the callback maps that to `rowMode: 'array'`:

```ts
import { drizzle } from 'drizzle-orm/pg-proxy';
import { SqlDatabase } from 'fastedge::db/sql';

export function openDb(name: string) {
  const sqlDb = SqlDatabase.open(name);
  return drizzle(async (sql, params, method) => {
    if (method !== 'all') {
      const result = await sqlDb.query(sql, params, { rowMode: 'object' });
      return { rows: result.rows };
    }
    const { rows, columns } = await sqlDb.query<SqlValue[]>(sql, params, { rowMode: 'array' });
    // The SDK already parses json/jsonb cells; Drizzle parses string cells again, which would turn
    // a JSON string such as "123" into a number. Re-encode those so Drizzle's parse restores them.
    const isJson = columns.map((c) => c.typeName === 'json' || c.typeName === 'jsonb');
    return {
      rows: rows.map((row) =>
        row.map((cell, i) => (isJson[i] && typeof cell === 'string' ? JSON.stringify(cell) : cell)),
      ),
    };
  });
}
```

Points to note:

- The example creates its table with a `POST /setup` route that runs fixed statements in one `SqlDatabase.batch`. Schema changes in your own app need the same care: put such a route behind authentication, or run the statements from your own tooling.
- `db.transaction()` is not supported, because each query is a separate request to the Database. Use `SqlDatabase.batch` for atomic multi-statement work.
- Database errors arrive as `SqlError` in Drizzle's `error.cause`, with `kind` and the `SQLSTATE` in `code`:

```ts
import { SqlError } from 'fastedge::db/sql';

function toSqlError(error: unknown): SqlError | undefined {
  const cause = (error as { cause?: unknown }).cause ?? error;
  return cause instanceof SqlError ? cause : undefined;
}
```

## See Also

- [SDK_API.md](SDK_API.md) — SDK API reference
- [INDEX.md](INDEX.md) — Documentation index
