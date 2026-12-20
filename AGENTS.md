# DeltaSync contributor guide

DeltaSync is a TypeScript ESM wrapper for Yjs. The native Y.Doc is the document model. Yjs is a required runtime dependency. Keep one merge algorithm and one protocol for all storage adapters.

## Layout

- `index.ts` exposes Yjs as `Y`, document lifecycle, the peer and storage contracts, and browser-safe adapters. Load the Node.js file adapter through `delta-sync/adapters/file`.
- `core/document.ts` opens one Y.Doc per handle, serializes local saves independently of network rounds and flushes on close. Preserve edits made during I/O and propagate failures to the caller.
- `core/store.ts` defines SyncPeer and DocumentStore. Exchange Yjs state vectors and binary V1 updates. Equal vectors can hide deletions. Keep the exchange step even when no new structs are missing.
- `adapters/` implements atomic read, merge and write for memory, IndexedDB and Node files. The transaction callback runs synchronously against the latest snapshot. Resolve only after commit. Never replace a concurrent writer's edits with a stale snapshot.
- `test/` contains the existing sync, offline persistence and adapter scenarios.
- `readme.md` and `README.zh-CN.md` describe the same API in English and Chinese. Update both with public behavior changes.

## Boundaries

Use strict TypeScript and relative ESM imports ending in .js. Preserve the package's browser-safe entry point. Keep app schema, endpoints, credentials, access policies and scheduling in the host. Avoid duplicate versions, clocks, conflict policies and pending queues. Existing record stores use an incompatible format and must remain untouched.

## Commands

- Install with `npm ci`.
- Run `npm run typecheck` to include tests and `npm test -- --run` for Vitest.
- Run `npm run clean` and `npm run build` to regenerate dist. `npm run dev` watches TypeScript.
- Run `npm pack` to clean, build and inspect the local distributable.
