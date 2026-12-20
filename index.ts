export * as Y from 'yjs';
export { openDocument, type SyncedDocument } from './core/document.js';
export { DocumentStore, type SyncPeer, type StoreUpdate } from './core/store.js';
export { InMemoryAdapter } from './adapters/memory.js';
export { IndexedDBAdapter } from './adapters/indexeddb.js';
