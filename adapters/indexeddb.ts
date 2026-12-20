import { DocumentStore, type StoreUpdate } from '../core/store.js';

const STORE = 'yjsDocuments';

export class IndexedDBAdapter extends DocumentStore {
    private readonly dbName: string;
    private opening?: Promise<IDBDatabase>;

    constructor({ dbName = 'deltaSyncYjs' }: { dbName?: string } = {}) {
        super();
        this.dbName = dbName;
    }

    private open(): Promise<IDBDatabase> {
        return this.opening ??= new Promise<IDBDatabase>((resolve, reject) => {
            const request = indexedDB.open(this.dbName);
            request.onupgradeneeded = () => request.result.createObjectStore(STORE);
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                const db = request.result;
                if (!db.objectStoreNames.contains(STORE)) {
                    db.close();
                    reject(new Error('Incompatible IndexedDB schema. Choose a separate dbName.'));
                    return;
                }
                db.onversionchange = db.onclose = () => {
                    db.close();
                    this.opening = undefined;
                };
                resolve(db);
            };
        }).catch(error => {
            this.opening = undefined;
            throw error;
        });
    }

    async close(): Promise<void> {
        const db = await this.opening;
        db?.close();
        this.opening = undefined;
    }

    private async run<T>(
        id: string,
        mode: IDBTransactionMode,
        read: (current: Uint8Array | undefined, store: IDBObjectStore) => T,
    ): Promise<T> {
        const db = await this.open();
        return new Promise<T>((resolve, reject) => {
            const tx = db.transaction(STORE, mode);
            const store = tx.objectStore(STORE);
            const request = store.get(id);
            let result: T;
            tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
            tx.oncomplete = () => resolve(result);
            request.onsuccess = () => {
                try {
                    // Merge synchronously while the read-write transaction is active.
                    result = read(request.result, store);
                } catch (error) {
                    tx.abort();
                    reject(error);
                }
            };
        });
    }

    load(id: string): Promise<Uint8Array | undefined> {
        return this.run(id, 'readonly', current => current);
    }

    protected transact(id: string, apply: StoreUpdate): Promise<Uint8Array> {
        return this.run(id, 'readwrite', (current, store) => {
            const { snapshot, reply } = apply(current);
            if (snapshot) store.put(snapshot, id);
            return reply;
        });
    }
}
