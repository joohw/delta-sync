# DeltaSync

[简体中文](./README.zh-CN.md)

DeltaSync wraps [Yjs](https://docs.yjs.dev/) with local persistence and explicit two-way sync. Work directly with a native `Y.Doc`. Yjs owns shared types, concurrent merges and deletion semantics. Installing DeltaSync brings in `yjs` as a runtime dependency. Import `Y` from `delta-sync` to use the same runtime.

## Edit offline on two devices

This ESM example gives each device its own local store. A third memory adapter acts as the shared peer.

```js
import { InMemoryAdapter, openDocument } from 'delta-sync'

const shared = new InMemoryAdapter()
const a = await openDocument('draft', new InMemoryAdapter())
const b = await openDocument('draft', new InMemoryAdapter())

const left = a.doc.getText('body')
const right = b.doc.getText('body')
left.insert(0, 'Hello')
await a.sync(shared)
await b.sync(shared)

left.insert(0, '👋 ')
right.insert(right.length, '!')
await a.sync(shared)
await b.sync(shared)
await a.sync(shared)
console.log(left.toString(), right.toString()) // 👋 Hello! 👋 Hello!

await a.close()
await b.close()
```

Both devices start with the same Yjs history, then edit offline. The final `a.sync(shared)` picks up the exclamation mark from B. Seed initial text once. Inserting it separately on each device creates two distinct Yjs operations.

Use `doc.getText(name)` for text, `doc.getMap(name)` for keyed values and `doc.getArray(name)` for lists. Concurrent assignments of plain JSON to a single map key resolve to one value. Use nested shared types to merge individual fields. Group related edits with `doc.transact()`.

## Lifecycle

| Call | Behavior |
| --- | --- |
| `await openDocument(id, storage)` | Restore local state or create an empty document. The ID is also the document GUID. |
| `await handle.save()` | Persist local edits. Edits made during the write remain available for the next save. |
| `await handle.sync(peer)` | Save locally, exchange deltas and persist the merged result. Sync rounds run in order per handle. |
| `await handle.close()` | Wait for queued sync rounds, flush remaining changes and destroy the document. Storage remains reusable. |

The application chooses when to save and sync, including after reconnecting. Edits made during an exchange may require another sync. Network I/O does not block local saves. Errors reject the operation and callers can retry. A failed final save leaves the document open. Use `handle.close()` for cleanup. Calling `doc.destroy()` directly bypasses the final save.

## Storage

Each ID maps to a binary Yjs snapshot. Writes merge updates against the latest stored state to preserve concurrent changes. Each adapter can act as local storage or as a shared peer. An in-memory adapter retains data only for the lifetime of the instance.

### Browser IndexedDB

```js
import { IndexedDBAdapter, openDocument } from 'delta-sync'

const storage = new IndexedDBAdapter({ dbName: 'my-yjs-drafts' })
const draft = await openDocument('draft', storage)
draft.doc.getMap('meta').set('title', 'Offline')
await draft.close()

const reopened = await openDocument('draft', storage)
console.log(reopened.doc.getMap('meta').get('title')) // Offline
await reopened.close()
await storage.close()
```

The defaults are database `deltaSyncYjs` and object store `yjsDocuments`. A single read-write transaction covers the read, merge and write. Tabs do not automatically broadcast changes.

### Node.js files

```js
import { openDocument } from 'delta-sync'
import { FileAdapter } from 'delta-sync/adapters/file'

const storage = new FileAdapter('./data')
const draft = await openDocument('draft', storage)
draft.doc.getMap('meta').set('title', 'First draft')
await draft.save()
await draft.close()
```

Files live under `yjs/` inside the supplied directory. Each filename derives from a digest of the document ID. Writes replace snapshots via a temporary file and rename. Writes to the same path are serialized within one Node.js runtime. Use a single writer when sharing a directory across processes or worker threads.

## Connect a server

Implement `SyncPeer` on the client and forward both methods to a store on the server. Transmit vectors and updates as native `Uint8Array` bytes.

1. `getStateVector(id)` returns the current Yjs state vector for that document.
2. `exchange(id, vector, update)` merges the incoming update into the latest snapshot and returns the delta missing from the caller's vector after commit. Both sides use Yjs V1 updates. Always exchange updates even if state vectors match. Deletions alone can leave state vectors unchanged.

For a custom store, extend `DocumentStore` and implement `load(id)` and `transact(id, apply)`. Within one atomic transaction, pass the latest snapshot or `undefined` to `apply` once. Write the returned `snapshot` if present and return `reply` after commit. The host owns transport, authorization, account isolation and live notifications. The package does not run a server or poll in the background.

<!--
## Upgrading from 0.1.x

0.2 is a breaking rewrite. The record-based `SyncEngine`, its protocols and the optional binding have been removed. DeltaSync does not read, convert or clear legacy records. Back up the existing store, export the data with the previous version, seed each new Yjs document once and sync other clients from that history. Existing binary Yjs updates can be restored with `Y.applyUpdate(handle.doc, bytes)` followed by a save. Use a separate database name or directory and move both sides to the same protocol.
-->

## Development

```sh
npm ci
npm run typecheck
npm test -- --run
npm run build
npm pack
```

[MIT license](./LICENSE)
