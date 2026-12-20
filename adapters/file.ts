import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { DocumentStore, type StoreUpdate } from '../core/store.js';

// Serialize writers across adapter instances in the same Node.js process.
const writes = new Map<string, Promise<Uint8Array>>();

export class FileAdapter extends DocumentStore {
    private readonly directory: string;

    constructor(rootDir: string) {
        super();
        this.directory = resolve(rootDir, 'yjs');
    }

    private filename(id: string): string {
        const key = createHash('sha256').update(id, 'utf16le').digest('hex');
        return resolve(this.directory, key + '.yjs');
    }

    async load(id: string): Promise<Uint8Array | undefined> {
        try {
            return await readFile(this.filename(id));
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
            throw error;
        }
    }

    protected async transact(id: string, apply: StoreUpdate): Promise<Uint8Array> {
        const filename = this.filename(id);
        const key = process.platform === 'win32' ? filename.toLowerCase() : filename;
        const commit = async () => {
            const { snapshot, reply } = apply(await this.load(id));
            if (snapshot) {
                await mkdir(this.directory, { recursive: true });
                const temp = filename + '.' + randomUUID() + '.tmp';
                try {
                    await writeFile(temp, snapshot, { flag: 'wx' });
                    await rename(temp, filename);
                } catch (error) {
                    await rm(temp, { force: true });
                    throw error;
                }
            }
            return reply;
        };

        const previous = writes.get(key);
        const pending = previous ? previous.then(commit, commit) : commit();
        writes.set(key, pending);
        try {
            return await pending;
        } finally {
            if (writes.get(key) === pending) writes.delete(key);
        }
    }
}
