import { describe, expect, it } from 'vitest';
import { InMemoryAdapter, openDocument } from '../index.js';

describe('bidirectional sync', () => {
    it('uploads local changes and merges cloud when behind', async () => {
        const cloud = new InMemoryAdapter();
        const seed = await openDocument('library', cloud);
        seed.doc.getMap('notes').set('note-cloud', 'from cloud');
        await seed.close();

        const device = await openDocument('library', new InMemoryAdapter());
        const notes = device.doc.getMap('notes');
        notes.set('note-local', 'local only');
        await device.sync(cloud);

        const remote = await openDocument('library', cloud);
        expect(remote.doc.getMap('notes').get('note-local')).toBe('local only');
        expect(notes.get('note-cloud')).toBe('from cloud');
        expect(notes.get('note-local')).toBe('local only');
    });

    it('preserves pending local changes while pulling other fields', async () => {
        const cloud = new InMemoryAdapter();
        const remote = await openDocument('note-1', cloud);
        remote.doc.getMap('note').set('back', 'cloud');
        await remote.close();
        const local = await openDocument('note-1', new InMemoryAdapter());
        local.doc.getMap('note').set('front', 'pending edit');
        await local.sync(cloud);
        expect(local.doc.getMap('note').toJSON()).toEqual({ front: 'pending edit', back: 'cloud' });
    });
});
