# FastEdge JS SDK Documentation

The FastEdge JS SDK (`@gcoredev/fastedge-sdk-js`) is the JavaScript/TypeScript development toolkit
for building serverless edge applications on Gcore's FastEdge platform. It compiles your code into
WebAssembly components that run across global edge data centers.

## Package

| Field       | Value                                                                                  |
| ----------- | -------------------------------------------------------------------------------------- |
| **npm**     | [`@gcoredev/fastedge-sdk-js`](https://www.npmjs.com/package/@gcoredev/fastedge-sdk-js) |
| **License** | `Apache-2.0`                                                                           |

The current version is listed on the npm page. The minimum supported Node.js version is declared in
the package's `engines` field.

## CLI Tools

| Tool                | Command                                | Purpose                         |
| ------------------- | -------------------------------------- | ------------------------------- |
| **fastedge-build**  | `npx fastedge-build <input> <output>`  | Compile JS/TS to WebAssembly    |
| **fastedge-init**   | `npx fastedge-init`                    | Interactive project scaffolding |
| **fastedge-assets** | `npx fastedge-assets <input> <output>` | Generate static asset manifest  |

## Documentation

| Document                                      | Description                                         |
| --------------------------------------------- | --------------------------------------------------- |
| [Quickstart](quickstart.md)                   | Installation and first build                        |
| [SDK Runtime API](SDK_API.md)                 | Environment, KV Store, Cache, Secrets, and Web APIs |
| [Databases](DATABASE.md)                      | Query a bound Database with `fastedge::db/sql`      |
| [fastedge-build CLI](BUILD_CLI.md)            | Compile JavaScript to WebAssembly                   |
| [fastedge-init CLI](INIT_CLI.md)              | Scaffold a new FastEdge project                     |
| [fastedge-assets CLI](ASSETS_CLI.md)          | Generate static asset manifests                     |
| [Static Sites](STATIC_SITES.md)               | Serve static websites from WASM                     |
| [Component Imports](COMPONENT_IMPORTS.md)     | Import WebAssembly components into an application   |
| [Runtime Constraints](RUNTIME_CONSTRAINTS.md) | What the runtime cannot do and what to use instead  |
| [Authentication Patterns](AUTH_PATTERNS.md)   | Authentication patterns                             |
| [Hono Patterns](HONO_PATTERNS.md)             | Using the Hono framework                            |
| [Proxy Patterns](PROXY_PATTERNS.md)           | Proxying and modifying upstream requests            |

## Application Model

FastEdge apps use the Service Worker API pattern. Register a listener for the `"fetch"` event with
`addEventListener`. The listener passes a `Response` or `Promise<Response>` to `event.respondWith()`.
Use `event.waitUntil()` to keep the service alive for additional asynchronous work after the
response is sent.

```js
/// <reference types="@gcoredev/fastedge-sdk-js" />

async function handler(event) {
  const request = event.request;
  return new Response(`Hello from the edge! You requested: ${request.url}`);
}

addEventListener('fetch', (event) => {
  event.respondWith(handler(event));
});
```

## Build Types

| Type       | Description                         |
| ---------- | ----------------------------------- |
| **HTTP**   | Standard request handler            |
| **Static** | Serve static files embedded in WASM |

See [BUILD_CLI.md](BUILD_CLI.md) for build commands and [STATIC_SITES.md](STATIC_SITES.md) for
static site builds.

## Runtime APIs

Runtime APIs are available via `fastedge::` module specifiers inside your application code. These
imports are resolved at compile time by the SDK.

### FastEdge APIs

| Import             | Export                 | Signature                                             |
| ------------------ | ---------------------- | ----------------------------------------------------- |
| `fastedge::env`    | `getEnv`               | `(name: string): string \| null`                      |
| `fastedge::secret` | `getSecret`            | `(name: string): string \| null`                      |
| `fastedge::secret` | `getSecretEffectiveAt` | `(name: string, effectiveAt: number): string \| null` |
| `fastedge::kv`     | `KvStore.open`         | `(name: string): KvStoreInstance`                     |
| `fastedge::cache`  | `Cache`                | static class — see Cache Methods                      |
| `fastedge::db/sql` | `SqlDatabase.open`     | `(name: string): SqlDatabase`                         |

### SqlDatabase Methods

Import `SqlDatabase` and `SqlError` from `fastedge::db/sql`. `SqlDatabase.open(name)` opens the
Database bound to the application under the Binding name `name`. It throws `SqlError` with
`kind: 'config'` if no Database is bound to `name`. See [DATABASE.md](DATABASE.md) for the full
reference, types, and error handling.

| Method  | Signature                                                                            | Description                                                |
| ------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| `query` | `(sql: string, params?: SqlParam[], options?: SqlQueryOptions): Promise<SqlResult<T>>` | Run one statement with positional parameters; auto-commits |
| `batch` | `(statements: SqlStatement[], options?: SqlQueryOptions): Promise<SqlResult[]>`        | Run several statements in one transaction                  |

```js
/// <reference types="@gcoredev/fastedge-sdk-js" />

import { SqlDatabase, SqlError } from 'fastedge::db/sql';

async function app(event) {
  const db = SqlDatabase.open('main');
  try {
    const { rows } = await db.query('select id, email from users where id = $1', [42]);
    return Response.json(rows[0] ?? null);
  } catch (error) {
    if (error instanceof SqlError) {
      return Response.json({ kind: error.kind, code: error.code ?? null }, { status: 500 });
    }
    throw error;
  }
}

addEventListener('fetch', (event) => event.respondWith(app(event)));
```

### KvStoreInstance Methods

| Method                 | Signature                                                                         | Description                                           |
| ---------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `get`                  | `(key: string): ArrayBuffer \| null`                                              | Retrieve a value by key                               |
| `getEntry`             | `(key: string): Promise<KvStoreEntry \| null>`                                    | Retrieve a value as a `KvStoreEntry`                  |
| `scan`                 | `(pattern: string): Array<string>`                                                | Retrieve keys matching a prefix pattern (e.g. `foo*`) |
| `zrangeByScore`        | `(key: string, min: number, max: number): Array<[ArrayBuffer, number]>`           | Retrieve sorted set entries by score range            |
| `zrangeByScoreEntries` | `(key: string, min: number, max: number): Promise<Array<[KvStoreEntry, number]>>` | `zrangeByScore` returning `KvStoreEntry` wrappers     |
| `zscan`                | `(key: string, pattern: string): Array<[ArrayBuffer, number]>`                    | Retrieve sorted set entries matching a prefix pattern |
| `zscanEntries`         | `(key: string, pattern: string): Promise<Array<[KvStoreEntry, number]>>`          | `zscan` returning `KvStoreEntry` wrappers             |
| `bfExists`             | `(key: string, value: string): boolean`                                           | Check if a value exists in a Bloom Filter             |

### KvStoreEntry Methods

The `getEntry`, `zrangeByScoreEntries`, and `zscanEntries` methods return `KvStoreEntry` objects
with the following accessors. The bytes are already in memory when the entry is returned; the
`Promise`-returning methods resolve immediately.

| Method        | Signature                  | Description                              |
| ------------- | -------------------------- | ---------------------------------------- |
| `arrayBuffer` | `(): Promise<ArrayBuffer>` | Read the entry as an `ArrayBuffer`       |
| `text`        | `(): Promise<string>`      | Read the entry as a UTF-8 decoded string |
| `json`        | `(): Promise<unknown>`     | Read the entry as parsed JSON            |

### Cache Methods

Import the `Cache` class from `fastedge::cache`. All methods are static; `Cache` is never
instantiated. The cache is POP-local: values written in one data center are not visible to another.
Use `fastedge::kv` for globally-replicated storage.

```js
/// <reference types="@gcoredev/fastedge-sdk-js" />

import { Cache } from 'fastedge::cache';

async function app(event) {
  const ip = event.client.address || 'unknown';
  const count = await Cache.incr(`rl:${ip}`);
  if (count === 1) await Cache.expire(`rl:${ip}`, { ttl: 60 });
  if (count > 100) return new Response('Too Many Requests', { status: 429 });

  const entry = await Cache.getOrSet('result', async () => JSON.stringify({ at: Date.now() }), {
    ttl: 300,
  });
  return new Response(await entry.text(), {
    headers: { 'content-type': 'application/json' },
  });
}

addEventListener('fetch', (event) => event.respondWith(app(event)));
```

| Method        | Signature                                                                                                                               | Description                                                                  |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `get`         | `(key: string): Promise<CacheEntry \| null>`                                                                                            | Get entry or `null` if absent or expired                                     |
| `exists`      | `(key: string): Promise<boolean>`                                                                                                       | Check key presence without transferring value                                |
| `set`         | `(key: string, value: CacheValue, options?: WriteOptions): Promise<void>`                                                               | Store a value, optionally with expiry                                        |
| `delete`      | `(key: string): Promise<void>`                                                                                                          | Remove a key; no-op if absent                                                |
| `expire`      | `(key: string, options: WriteOptions): Promise<boolean>`                                                                                | Update expiry; `true` if key exists, `false` if not                          |
| `incr`        | `(key: string, delta?: number): Promise<number>`                                                                                        | Atomically increment an integer; returns new value                           |
| `decr`        | `(key: string, delta?: number): Promise<number>`                                                                                        | Atomically decrement an integer; returns new value                           |
| `getOrSet`    | `(key: string, populate: () => CacheValue \| Promise<CacheValue>, options?: WriteOptions): Promise<CacheEntry>`                         | Get entry or populate, cache, and return the result                          |
| `getOrSet`    | `(key: string, populate: () => CacheValue \| null \| Promise<CacheValue \| null>, options?: WriteOptions): Promise<CacheEntry \| null>` | As above; a `null` populator result skips the write and resolves with `null` |
| `purge`       | `(): Promise<number>`                                                                                                                   | Delete all cache entries for this application; returns count deleted         |
| `purgePrefix` | `(prefix: string): Promise<number>`                                                                                                     | Delete all entries whose keys begin with `prefix`; returns count deleted     |

### CacheValue

`CacheValue` is the union of types accepted by `Cache.set`, `Cache.getOrSet`, and the `populate`
callback. All forms are coerced to raw bytes before storage.

```ts
type CacheValue = string | ArrayBuffer | ArrayBufferView | ReadableStream | Response;
```

### WriteOptions

Controls how long a cache entry lives. Pass exactly one field. Omit the options bag entirely to
store with no expiry.

| Field       | Type     | Description                                                                           |
| ----------- | -------- | ------------------------------------------------------------------------------------- |
| `ttl`       | `number` | Relative TTL in seconds from now. Mutually exclusive with `ttlMs` and `expiresAt`.    |
| `ttlMs`     | `number` | Relative TTL in milliseconds from now. Mutually exclusive with `ttl` and `expiresAt`. |
| `expiresAt` | `number` | Absolute expiry, Unix epoch seconds. Mutually exclusive with `ttl` and `ttlMs`.       |

### CacheEntry Methods

`Cache.get` and `Cache.getOrSet` return `CacheEntry` objects. The bytes are already in memory; the
`Promise`-returning methods resolve immediately.

| Method        | Signature                  | Description                              |
| ------------- | -------------------------- | ---------------------------------------- |
| `arrayBuffer` | `(): Promise<ArrayBuffer>` | Read the entry as an `ArrayBuffer`       |
| `text`        | `(): Promise<string>`      | Read the entry as a UTF-8 decoded string |
| `json`        | `(): Promise<unknown>`     | Read the entry as parsed JSON            |

### Web APIs

Standard Web APIs available globally:

- `fetch`, `Request`, `Response`, `Headers`
- `URL`, `URLSearchParams`
- `ReadableStream`, `WritableStream`, `TransformStream`
- `ByteLengthQueuingStrategy`, `CountQueuingStrategy`
- `CompressionStream`, `DecompressionStream`
- `TextEncoder`, `TextDecoder`
- `Blob`, `File`, `FormData`
- `crypto` (SubtleCrypto: `digest`, `importKey`, `sign`, `verify`; also `getRandomValues`, `randomUUID`)
- `AbortController`, `AbortSignal`
- `Event`, `EventTarget`, `CustomEvent`
- `setTimeout`, `clearTimeout`, `setInterval`, `clearInterval`
- `queueMicrotask`, `structuredClone`
- `performance`, `location`, `console`
- `atob`, `btoa`

## See Also

- [SDK_API.md](SDK_API.md) — Full runtime API reference
- [DATABASE.md](DATABASE.md) — `fastedge::db/sql` module reference
- [COMPONENT_IMPORTS.md](COMPONENT_IMPORTS.md) — Importing WebAssembly components
- [RUNTIME_CONSTRAINTS.md](RUNTIME_CONSTRAINTS.md) — Runtime limitations and alternatives
- [GitHub Repository](https://github.com/G-Core/FastEdge-sdk-js)
- [npm Package](https://www.npmjs.com/package/@gcoredev/fastedge-sdk-js)
- [FastEdge Platform](https://gcore.com/fastedge)
- [Deployment Guide](https://gcore.com/docs/fastedge/getting-started/create-fastedge-apps#stage-2-deploy-an-app)
