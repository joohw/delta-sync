import { describe, expect, it } from 'vitest';
import { InMemoryAdapter, openDocument, Y } from '../index.js';

describe('remote delete propagation', () => {
    it('sends device A deletes to device B through a shared cloud', async () => {
        const cloud = new InMemoryAdapter();
        const a = await openDocument('note-1', new InMemoryAdapter());
        const b = await openDocument('note-1', new InMemoryAdapter());
        const text = a.doc.getText('front');
        text.insert(0, 'hello');
        await a.sync(cloud);
        await b.sync(cloud);

        text.delete(0, 5);
        expect(Y.encodeStateVector(a.doc)).toEqual(Y.encodeStateVector(b.doc));
        await a.sync(cloud);
        await b.sync(cloud);
        expect(b.doc.getText('front').toString()).toBe('');
        const remote = await openDocument('note-1', cloud);
        expect(remote.doc.getText('front').toString()).toBe('');
    });

    it('pulls a delete over a stale local copy', async () => {
        const cloud = new InMemoryAdapter();
        const remote = await openDocument('notes', cloud);
        remote.doc.getArray('ids').push(['note-1', 'note-2']);
        await remote.save();
        const storage = new InMemoryAdapter();
        const device = await openDocument('notes', storage);
        await device.sync(cloud);
        await device.close();

        remote.doc.getArray('ids').delete(0, 1);
        await remote.close();
        const reopened = await openDocument('notes', storage);
        await reopened.sync(cloud);
        expect(reopened.doc.getArray('ids').toArray()).toEqual(['note-2']);
    });
});
