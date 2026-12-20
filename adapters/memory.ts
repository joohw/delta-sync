import { DocumentStore, type StoreUpdate } from '../core/store.js';

export class InMemoryAdapter extends DocumentStore {
    private readonly documents = new Map<string, Uint8Array>();

    async load(id: string): Promise<Uint8Array | undefined> {
        return this.documents.get(id)?.slice();
    }

    protected async transact(id: string, apply: StoreUpdate): Promise<Uint8Array> {
        const { snapshot, reply } = apply(this.documents.get(id));
        if (snapshot) this.documents.set(id, snapshot);
        return reply;
    }
}
