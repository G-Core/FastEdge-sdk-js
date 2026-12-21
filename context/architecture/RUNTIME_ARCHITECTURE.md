# Runtime Architecture

## Overview

The FastEdge JS SDK includes a custom JavaScript runtime built on Mozilla's SpiderMonkey engine (via the StarlingMonkey project). This runtime compiles to WebAssembly and provides the execution environment for FastEdge applications on the edge platform.

The runtime lives in `runtime/` and produces two key artifacts:
- `lib/fastedge-runtime.wasm` — the JavaScript engine + custom builtins
- `lib/preview1-adapter.wasm` — WASI preview1 compatibility adapter

## StarlingMonkey

**Location:** `runtime/StarlingMonkey/` (git submodule)
**What it is:** Mozilla SpiderMonkey (Firefox's JS engine) compiled to `wasm32-wasip1`
**What it provides:** Standard Web API implementations — `fetch`, `Request`, `Response`, `Headers`, `URL`, `crypto`, streams, timers, `TextEncoder`/`TextDecoder`, etc.

StarlingMonkey is an upstream open-source project. FastEdge extends it with custom builtins (see below) rather than modifying it directly.

## Custom Builtins (C++)

FastEdge adds these builtin modules on top of StarlingMonkey, registered via CMake's `add_builtin()` in `runtime/fastedge/CMakeLists.txt`: `fastedge`, `kv_store`, `cache`, `request_info`, `console_override`, and the vendored `embedding`.

### fastedge.cpp — FastEdge Global Object

**File:** `runtime/fastedge/builtins/fastedge.cpp`
**CMake name:** `fastedge::fastedge`

Provides three sub-objects on the `fastedge` global:

| Object | JS API | Function |
|--------|--------|----------|
| `fastedge.env` | `getEnv(name)` | Read environment variables via host API |
| `fastedge.fs` | `readFileSync(path)` | Read embedded files (INIT_ONLY — runs during Wizer pre-init) |
| `fastedge.secret` | `getSecret(name)` | Read deployment-time secrets via host API |

**Note:** `readFileSync` is marked `INIT_ONLY` — it can only be called during Wizer initialization, not at request time. This is how static assets get embedded into the WASM binary.

### kv-store.cpp — Key-Value Store

**File:** `runtime/fastedge/builtins/kv-store.cpp`
**CMake name:** `fastedge::kv_store`

Provides the `KvStore` class:

| Method | Purpose |
|--------|---------|
| `KvStore.open(name)` | Open a named KV store (static factory) |
| `.get(key)` | Get value by key |
| `.scan(cursor)` | Iterate keys |
| `.zrangeByScore(key, min, max)` | Sorted set range query |
| `.zscan(key, cursor)` | Sorted set scan |
| `.bfExists(key, item)` | Bloom filter membership test |

### cache.cpp — POP-local Cache

**File:** `runtime/fastedge/builtins/cache.cpp`
**CMake name:** `fastedge::cache`

Provides the `Cache` class (`fastedge::cache`, declarations in `types/fastedge-cache.d.ts`): a byte cache scoped to one point of presence, strongly consistent there, with fast reads and writes and atomic `incr`/`decr`. It sits beside `KvStore`, which is globally replicated and eventually consistent. Design points that are not obvious from the code:

- **Every method returns a Promise**, including `get`, `exists` and `incr`. The host calls are synchronous today (`cache-sync` in the WIT); keeping the surface async means moving to async host calls later changes nothing for user code. Argument validation errors are thrown synchronously.
- **Pure C++**, no embedded JS, like the other builtins. SpiderMonkey on WASM has no top-tier JIT, so builtin code on the request path is better native.
- **`get` returns a `CacheEntry`**, a Body-like wrapper (`text()`, `json()`, `arrayBuffer()`), unlike `KvStore.get`, which returns raw bytes.
- **`WriteOptions`**: `ttl` (seconds), `ttlMs` (milliseconds) and `expiresAt` (Unix seconds) are mutually exclusive. Multiple fields, a non-object options value (except `null`/`undefined`), or a resulting TTL that is non-finite, non-positive or not below `Number.MAX_SAFE_INTEGER` ms cause a synchronous `Error`. For `set`/`getOrSet`, omitted, null or empty options mean no expiry; `expire` requires an expiry field.
- **`getOrSet` coalesces in-process only**: concurrent callers for one key in the same WASM instance share one populator run. Other instances and other POPs race independently. The populator returns the value; the TTL comes from the call's options.
- **Values**: a `Response` is accepted as a value but only its body bytes are stored. `incr` returns a JS `Number`, so counts above 2^53 − 1 are not exact.

### request-info.cpp — `event.client`

**File:** `runtime/fastedge/builtins/request-info.cpp`
**CMake name:** `fastedge::request_info`

Adds the lazy `event.client` namespace to the fetch event: `address`, `tlsJA3MD5`, `protocol` as data properties, and `geo`, built on first access.

### console-override.cpp — Console Override

**File:** `runtime/fastedge/builtins/console-override.cpp`
**CMake name:** `fastedge::console_override`

Overrides the default `console` implementation to route logging through the FastEdge host API.

### db-sql.cpp — SQL database

**File:** `runtime/fastedge/builtins/db-sql.cpp` (shared helpers in `db-common.h`)
**CMake name:** `fastedge::db_sql`

Provides `SqlDatabase` and `SqlError` as the `fastedge::db/sql` module (declarations in `types/fastedge-db-sql.d.ts`, resolved at build time in `src/componentize/es-bundle.ts`). A Database is the one bound to the app under a Binding name; the host resolves the name, so the app never holds connection details.

- **`SqlDatabase.open(name)`** is synchronous and throws `SqlError` (`kind: 'config'`) if nothing is bound to `name`. It returns an object that holds the host handle in a reserved slot; `query` and `batch` reject a receiver without one.
- **`query` and `batch` are asynchronous.** Each starts the host call, returns a Promise, and queues an `AsyncTask` (`SqlTask`) that settles the Promise when the host future's pollable is ready. Calls therefore run concurrently with each other and with `fetch`. `batch` runs its statements in one transaction.
- **Argument errors reject the Promise** instead of throwing synchronously. Database errors arrive as `SqlError` with `kind` and, for PostgreSQL, the SQLSTATE in `code`; `SqlError` instances come only from the host (`new SqlError()` throws).
- **Values:** parameters map `null`/`undefined`, booleans, numbers, BigInt (rejected outside int64), `Uint8Array` (bytea), `Date` (ISO text) and objects (JSON text) to WIT values; `json`/`jsonb` columns come back already parsed, and object-mode rows define every column as an own property, so a column named `__proto__` survives.

### embedding/ — Component-import hooks (vendored)

**File:** `runtime/fastedge/builtins/embedding/embedding.cpp`
**CMake name:** `componentize::embedding`

Vendored from ComponentizeJS 0.23.0 (Apache-2.0 WITH LLVM-exception). Exports the `coreabi_*` hooks the ComponentizeJS splicer patches to bind user-supplied component imports at build time. It does nothing unless the splice flow sets `SOURCE_NAME` at Wizer time, so plain builds are unaffected. FastEdge host APIs stay as the C++ builtins above; splicing is only for third-party components. Two local changes, listed in the file header: the `console.log` override is removed (`console-override.cpp` owns it) and `install()` returns early without `SOURCE_NAME`. Adds ~14 KB to the engine.

## Host API (C++ → WIT Bridge)

**Location:** `runtime/fastedge/host-api/`

The host API layer bridges C++ builtins to the WIT-defined host imports. When a builtin like `getEnv()` is called, it invokes `host_api::get_env_vars()` which maps to a WIT import that the FastEdge CDN runtime (Wasmtime) fulfills.

**Key files:**
- `fastedge_host_api.cpp` — host API implementation
- `include/fastedge_host_api.h` — C++ header
- `bindings/` — auto-generated WIT bindings (cbindgen)
- `wit/` — local WIT definitions for the host API world
- `src/` — additional host API source

## WIT World Definition

**Location:** `runtime/FastEdge-wit/world.wit`

```wit
package gcore:fastedge;

world reactor {
    import http;
    import http-client;
    import dictionary;
    import secret;
    import key-value;
    import utils;
    import cache-sync;
    import gcore:db/sql-sync@0.1.0;

    export http-handler;
}

/// `reactor` plus the asynchronous `gcore:db/sql` (needs `wasi:io`).
world reactor-async {
    include reactor;
    import gcore:db/sql@0.1.0;
}
```

The runtime is built against `reactor-async` (`runtime/fastedge/host-api/wit/main.wit`). `merge-wit-bindings.js` accepts only `wasi:io@0.2.3`, because the async database interface uses `wasi:io/poll@0.2.3` and must match StarlingMonkey's own `wasi:io`.

### Imports (host provides to WASM)

| Interface | WIT File | Purpose |
|-----------|----------|---------|
| `http` | `http.wit` | HTTP request/response types |
| `http-client` | `http-client.wit` | Outbound HTTP requests (`fetch`) |
| `dictionary` | `dictionary.wit` | Environment variable dictionary |
| `secret` | `secret.wit` | Secret retrieval |
| `key-value` | `key-value.wit` | KV store operations |
| `utils` | `utils.wit` | Per-request diagnostic context |
| `cache-sync` | `cache-sync.wit` | POP-local cache |
| `gcore:db/sql` | `deps/db/sql.wit` | Database queries over a bound Database (async) |
| `gcore:db/sql-sync` | `deps/db/sql-sync.wit` | The same operations, synchronous |

### Exports (WASM provides to host)

| Interface | WIT File | Purpose |
|-----------|----------|---------|
| `http-handler` | `http-handler.wit` | Handle incoming HTTP requests |

### WIT Generation Scripts

- `runtime/fastedge/scripts/merge-wit-bindings.js` — merges WIT from multiple sources
- `runtime/fastedge/scripts/create-wit-bindings.sh` — generates C bindings from WIT
- Run via: `pnpm run generate:wit-world` (runs merge then bindings)

## Build Process

### Local Build

```sh
# Debug build (faster, larger output)
pnpm run build:monkey:dev
# → runtime/fastedge/build.sh --debug

# Release build
pnpm run build:monkey:prod
# → runtime/fastedge/build.sh
```

### What build.sh Does

1. Sets build type (`Debug` or `Release`)
2. Runs CMake configure: `HOST_API=$(realpath host-api) cmake -B build-{type}`
3. Runs CMake build: `cmake --build build-{type} --parallel 8`
4. Copies outputs:
   - `build-{type}/starling-raw.wasm/starling-raw.wasm` → `lib/fastedge-runtime.wasm`
   - `build-{type}/starling-raw.wasm/preview1-adapter.wasm` → `lib/preview1-adapter.wasm`

### Prerequisites for Runtime Build

| Dependency | Version | Install |
|------------|---------|---------|
| Rust | latest stable | `curl -so rust.sh https://sh.rustup.rs && sh rust.sh -y` |
| wasm32-wasi target | — | `rustup target add wasm32-wasi` |
| wasi-sdk | v20 | Download from GitHub, install to `/opt/wasi-sdk/` |
| binaryen | — | `sudo apt install binaryen` |
| cbindgen | — | `cargo install cbindgen` |
| build-essential | — | `sudo apt install build-essential` |
| CMake | >= 3.27 | Required by CMakeLists.txt |

### Docker Compiler

**Location:** `compiler/`

For CI/CD, a Docker image encapsulates all native build dependencies. See `compiler/README.md` for details.

## Key Directories

| Directory | Contents |
|-----------|----------|
| `runtime/StarlingMonkey/` | SpiderMonkey WASM engine (git submodule) |
| `runtime/fastedge/builtins/` | C++ builtin implementations (3 files) |
| `runtime/fastedge/host-api/` | Host API bridge (C++ → WIT) |
| `runtime/fastedge/host-api/wit/` | Local WIT definitions for host API |
| `runtime/fastedge/scripts/` | WIT binding generation scripts |
| `runtime/fastedge/build-debug/` | Debug build artifacts |
| `runtime/fastedge/build-release/` | Release build artifacts |
| `runtime/FastEdge-wit/` | Top-level WIT world definition |
| `compiler/` | Docker build environment |
