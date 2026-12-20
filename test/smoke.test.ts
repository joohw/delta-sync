import { describe, expect, it } from 'vitest';
import { InMemoryAdapter, openDocument } from '../index.js';
import { EXPECTED_AFTER_FULL_SYNC, INITIAL_LOCAL, REMOTE_ONLY_NOTE } from './fixtures/scenario.js';

describe('delta-sync smoke', () => {
    it('pushes local fixtures to cloud then syncs on a second device', async () => {
        const cloud = new InMemoryAdapter();
        const seed = await openDocument('library', cloud);
        seed.doc.getMap('notes').set('note-remote', REMOTE_ONLY_NOTE);
        await seed.close();

        const a = await openDocument('library', new InMemoryAdapter());
        const b = await openDocument('library', new InMemoryAdapter());
        for (const [store, entries] of Object.entries(INITIAL_LOCAL)) {
            for (const [key, value] of Object.entries(entries)) a.doc.getMap(store).set(key, value);
        }
        await a.sync(cloud);
        await b.sync(cloud);

        for (const [store, entries] of Object.entries(EXPECTED_AFTER_FULL_SYNC)) {
            expect(b.doc.getMap(store).toJSON()).toEqual(entries);
        }
    });

    it('converges two devices after concurrent edits', async () => {
        const cloud = new InMemoryAdapter();
        const a = await openDocument('note-1', new InMemoryAdapter());
        const b = await openDocument('note-1', new InMemoryAdapter());
        const left = a.doc.getText('front');
        const right = b.doc.getText('front');
        left.insert(0, 'hello');
        right.insert(0, 'world');
        await Promise.all([a.sync(cloud), b.sync(cloud)]);
        await Promise.all([a.sync(cloud), b.sync(cloud)]);

        expect(left.toString()).toEqual(right.toString());
        expect(['helloworld', 'worldhello']).toContain(left.toString());
    });

    it('propagates a delete on device A to device B via sync', async () => {
        const cloud = new InMemoryAdapter();
        const a = await openDocument('library', new InMemoryAdapter());
        const b = await openDocument('library', new InMemoryAdapter());
        const notes = a.doc.getMap('notes');
        for (const [id, note] of Object.entries(INITIAL_LOCAL.notes)) notes.set(id, note);
        await a.sync(cloud);
        await b.sync(cloud);

        notes.delete('note-1');
        await a.sync(cloud);
        await b.sync(cloud);
        expect(b.doc.getMap('notes').has('note-1')).toBe(false);
        expect(b.doc.getMap('notes').has('note-2')).toBe(true);
    });

    it('restores the document after a local wipe', async () => {
        const cloud = new InMemoryAdapter();
        const device = await openDocument('library', new InMemoryAdapter());
        device.doc.getMap('notes').set('note-1', INITIAL_LOCAL.notes['note-1']);
        await device.sync(cloud);
        await device.close();

        const restored = await openDocument('library', new InMemoryAdapter());
        await restored.sync(cloud);
        expect(restored.doc.getMap('notes').get('note-1')).toEqual(INITIAL_LOCAL.notes['note-1']);
    });

    it('converges when both sides edited the same map key', async () => {
        const cloud = new InMemoryAdapter();
        const a = await openDocument('note-1', new InMemoryAdapter());
        const b = await openDocument('note-1', new InMemoryAdapter());
        a.doc.getMap('note').set('front', 'local');
        b.doc.getMap('note').set('front', 'cloud');
        await a.sync(cloud);
        await b.sync(cloud);
        await a.sync(cloud);

        const value = a.doc.getMap('note').get('front');
        expect(['local', 'cloud']).toContain(value);
        expect(b.doc.getMap('note').get('front')).toBe(value);
    });
});
