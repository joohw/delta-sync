import * as Y from 'yjs';
import type { DocumentStore, SyncPeer } from './store.js';

export interface SyncedDocument {
    readonly doc: Y.Doc;
    /** Persist local edits without contacting a remote peer. */
    save(): Promise<void>;
    /** Save, exchange Yjs deltas with the peer and persist the result. */
    sync(peer: SyncPeer): Promise<void>;
    /** Flush edits and destroy the Doc. The storage adapter remains reusable. */
    close(): Promise<void>;
}

function serial() {
    let tail = Promise.resolve();
    return (operation: () => Promise<void>) => {
        // A failed operation rejects its own caller without poisoning future retries.
        tail = tail.then(operation, operation);
        return tail;
    };
}

export async function openDocument(id: string, storage: DocumentStore): Promise<SyncedDocument> {
    if (!id) throw new Error('A document ID is required');
    const snapshot = await storage.load(id);
    const doc = new Y.Doc({ guid: id });
    try {
        if (snapshot) Y.applyUpdate(doc, snapshot);
    } catch (error) {
        doc.destroy();
        throw error;
    }

    const localOrigin = Symbol('storage');
    let savedVector = Y.encodeStateVector(doc);
    let dirty = false;
    doc.on('update', (_update, origin) => {
        if (origin !== localOrigin) dirty = true;
    });

    function ensureOpen() {
        if (doc.isDestroyed) throw new Error('Document is closed');
    }

    // A slow network must never block an explicit local save.
    const local = serial();
    const rounds = serial();

    async function persist() {
        ensureOpen();
        if (!dirty) return;
        const vector = Y.encodeStateVector(doc);
        const update = Y.encodeStateAsUpdate(doc, savedVector);
        dirty = false;
        try {
            const reply = await storage.exchange(id, vector, update);
            ensureOpen();
            Y.applyUpdate(doc, reply, localOrigin);
            // Edits made during I/O still need to be included in the next save.
            savedVector = dirty ? vector : Y.encodeStateVector(doc);
        } catch (error) {
            dirty = true;
            throw error;
        }
    }

    const save = () => local(persist);

    return {
        doc,
        save,
        sync: peer => rounds(async () => {
            await save();
            const remoteVector = await peer.getStateVector(id);
            ensureOpen();
            // Capture both sides of the request before yielding. Equal vectors
            // can still carry different delete sets, so always exchange updates.
            const vector = Y.encodeStateVector(doc);
            const update = Y.encodeStateAsUpdate(doc, remoteVector);
            // Include edits made while fetching the vector, even if a save is already in flight.
            await save();
            const reply = await peer.exchange(id, vector, update);
            ensureOpen();
            Y.applyUpdate(doc, reply, peer);
            await save();
        }),
        close: () => rounds(() => local(async () => {
            if (doc.isDestroyed) return;
            do {
                await persist();
            } while (dirty);
            doc.destroy();
        })),
    };
}
