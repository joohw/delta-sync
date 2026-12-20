import { describe, expect, it } from 'vitest';
import { InMemoryAdapter, openDocument } from '../index.js';

class FailOnceCloudAdapter extends InMemoryAdapter {
    attempts = 0;

    override async exchange(id: string, vector: Uint8Array, update: Uint8Array) {
        this.attempts += 1;
        if (this.attempts === 1) throw new Error('temporary upload failure');
        return super.exchange(id, vector, update);
    }
}

describe('offline persistence', () => {
    it('persists offline edits across restarts', async () => {
        const local = new InMemoryAdapter();
        const first = await openDocument('note-1', local);
        first.doc.getText('front').insert(0, 'offline edit');
        await first.save();

        const second = await openDocument('note-1', local);
        const cloud = new InMemoryAdapter();
        await second.sync(cloud);
        const remote = await openDocument('note-1', cloud);
        expect(remote.doc.getText('front').toString()).toBe('offline edit');
    });

    it('retries a failed upload on the next sync without duplicate writes', async () => {
        const local = new InMemoryAdapter();
        const cloud = new FailOnceCloudAdapter();
        const device = await openDocument('note-1', local);
        device.doc.getText('front').insert(0, 'pending retry');
        await expect(device.sync(cloud)).rejects.toThrow('temporary upload failure');
        expect(await cloud.load('note-1')).toBeUndefined();

        await device.sync(cloud);
        expect(cloud.attempts).toBe(2);
        const remote = await openDocument('note-1', cloud);
        expect(remote.doc.getText('front').toString()).toBe('pending retry');
    });

    it('merges multiple saves for the same document', async () => {
        const local = new InMemoryAdapter();
        const device = await openDocument('note-1', local);
        const note = device.doc.getMap('note');
        note.set('front', 'v1');
        await device.save();
        note.set('front', 'v2');
        await device.close();

        const reopened = await openDocument('note-1', local);
        expect(reopened.doc.getMap('note').get('front')).toBe('v2');
    });

    it('applies a deletion after an offline write before upload', async () => {
        const local = new InMemoryAdapter();
        const device = await openDocument('notes', local);
        const cloud = new InMemoryAdapter();
        const notes = device.doc.getMap('notes');
        notes.set('note-1', 'pending');
        await device.save();
        notes.delete('note-1');
        await device.sync(cloud);

        const remote = await openDocument('notes', cloud);
        expect(remote.doc.getMap('notes').has('note-1')).toBe(false);
    });
});
