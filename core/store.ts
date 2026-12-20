import * as Y from 'yjs';

const EMPTY_UPDATE = Y.mergeUpdates([]);

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
    if (left.length !== right.length) return false;
    for (let i = 0; i < left.length; i++) {
        if (left[i] !== right[i]) return false;
    }
    return true;
}

/** Each method addresses one document. Use native Yjs state vectors and V1 updates. */
export interface SyncPeer {
    getStateVector(id: string): Promise<Uint8Array>;
    /** Commit the incoming update, then return what the caller's vector is missing. */
    exchange(id: string, vector: Uint8Array, update: Uint8Array): Promise<Uint8Array>;
}

/** Run exactly once against the latest snapshot, in the same transaction as the write. */
export type StoreUpdate = (current?: Uint8Array) => {
    snapshot?: Uint8Array;
    reply: Uint8Array;
};

/** Storage adapters handle atomic I/O. Yjs owns conflict resolution and deletion. */
export abstract class DocumentStore implements SyncPeer {
    abstract load(id: string): Promise<Uint8Array | undefined>;
    protected abstract transact(id: string, apply: StoreUpdate): Promise<Uint8Array>;

    async getStateVector(id: string): Promise<Uint8Array> {
        const snapshot = await this.load(id);
        return snapshot ? Y.encodeStateVectorFromUpdate(snapshot) : Y.encodeStateVector(new Map());
    }

    exchange(id: string, vector: Uint8Array, update: Uint8Array): Promise<Uint8Array> {
        return this.transact(id, current => {
            // A pull with no incoming structs or deletions only needs a binary diff.
            if (sameBytes(update, EMPTY_UPDATE)) {
                return { reply: Y.diffUpdate(current ?? EMPTY_UPDATE, vector) };
            }
            // Materializing a Doc lets Yjs garbage-collect deleted content on each commit.
            const doc = new Y.Doc({ guid: id });
            try {
                if (current) Y.applyUpdate(doc, current);
                Y.applyUpdate(doc, update);
                const reply = Y.encodeStateAsUpdate(doc, vector);
                const snapshot = Y.encodeStateAsUpdate(doc);
                // Replayed updates (including delete sets) need no disk write.
                if (current && sameBytes(current, snapshot)) {
                    return { reply };
                }
                return { snapshot, reply };
            } finally {
                doc.destroy();
            }
        });
    }
}
