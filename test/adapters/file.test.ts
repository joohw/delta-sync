import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { InMemoryAdapter, openDocument } from '../../index.js';
import { FileAdapter } from '../../adapters/file.js';
import { EXPECTED_AFTER_FULL_SYNC, INITIAL_LOCAL, REMOTE_ONLY_NOTE } from '../fixtures/scenario.js';

async function tempRoot(prefix: string): Promise<string> {
    return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

describe('FileAdapter', () => {
    let rootDir: string;

    afterEach(async () => {
        if (rootDir) {
            await fs.rm(rootDir, { recursive: true, force: true });
        }
    });

    it('persists documents across adapter instances', async () => {
        rootDir = await tempRoot('delta-sync-file-');
        const a = await openDocument('note-1', new FileAdapter(rootDir));
        a.doc.getText('front').insert(0, 'hello');
        await a.close();

        const b = await openDocument('note-1', new FileAdapter(rootDir));
        expect(b.doc.getText('front').toString()).toBe('hello');
    });

    it('supports sync smoke with file-backed local storage', async () => {
        rootDir = await tempRoot('delta-sync-file-');
        const cloud = new InMemoryAdapter();
        const remote = await openDocument('library', cloud);
        remote.doc.getMap('notes').set('note-remote', REMOTE_ONLY_NOTE);
        await remote.close();

        const dirB = path.join(rootDir, 'device-b');
        const a = await openDocument('library', new FileAdapter(path.join(rootDir, 'device-a')));
        const b = await openDocument('library', new FileAdapter(dirB));
        for (const [store, entries] of Object.entries(INITIAL_LOCAL)) {
            for (const [key, value] of Object.entries(entries)) a.doc.getMap(store).set(key, value);
        }
        await a.sync(cloud);
        await b.sync(cloud);

        const reloaded = await openDocument('library', new FileAdapter(dirB));
        for (const [store, entries] of Object.entries(EXPECTED_AFTER_FULL_SYNC)) {
            expect(b.doc.getMap(store).toJSON()).toEqual(entries);
            expect(reloaded.doc.getMap(store).toJSON()).toEqual(entries);
        }
    });

    it('handles ids with special characters in filenames', async () => {
        rootDir = await tempRoot('delta-sync-file-');
        const adapter = new FileAdapter(rootDir);
        const id = 'note/with spaces';
        const device = await openDocument(id, adapter);
        device.doc.getText('front').insert(0, 'x');
        await device.close();

        const reopened = await openDocument(id, adapter);
        expect(reopened.doc.getText('front').toString()).toBe('x');
        const files = await fs.readdir(path.join(rootDir, 'yjs'));
        expect(files.some(name => name.endsWith('.yjs'))).toBe(true);
        expect(files.some(name => name.includes('/'))).toBe(false);
    });
});

describe('InMemoryAdapter export', () => {
    it('matches FileAdapter semantics for basic storage', async () => {
        const memory = new InMemoryAdapter();
        const first = await openDocument('notes', memory);
        first.doc.getMap('notes').set('note-1', 'hello');
        await first.close();
        const second = await openDocument('notes', memory);
        expect(second.doc.getMap('notes').get('note-1')).toBe('hello');
    });
});
