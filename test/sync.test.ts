import { describe, expect, it } from 'vitest';
import { InMemoryAdapter, openDocument, Y } from '../index.js';

class ThrowingAdapter extends InMemoryAdapter {
    override async getStateVector(): Promise<Uint8Array> {
        throw new Error('read failed');
    }
}

describe('sync reliability', () => {
    it('tracks the remote client clock separately from local writes', async () => {
        const cloud = new InMemoryAdapter();
        const remote = await openDocument('notes', cloud);
        remote.doc.getText('cloud-low').insert(0, 'cloud');
        await remote.save();
        const local = await openDocument('notes', new InMemoryAdapter());
        local.doc.getText('local-high').insert(0, 'local');
        await local.sync(cloud);

        const clocks = Y.decodeStateVector(Y.encodeStateVector(local.doc));
        expect(clocks.get(remote.doc.clientID)).toBe('cloud'.length);
        expect(local.doc.getText('cloud-low').toString()).toBe('cloud');
    });

    it('does not skip late remote writes after upload', async () => {
        const cloud = new InMemoryAdapter();
        const local = await openDocument('notes', new InMemoryAdapter());
        local.doc.getMap('notes').set('local-high', 'local');
        await local.sync(cloud);

        const remote = await openDocument('notes', cloud);
        remote.doc.getMap('notes').set('late-remote', 'late');
        await remote.close();
        await local.sync(cloud);
        expect(local.doc.getMap('notes').get('late-remote')).toBe('late');
    });

    it('reports a failed remote read to the caller', async () => {
        const local = await openDocument('notes', new InMemoryAdapter());
        await expect(local.sync(new ThrowingAdapter())).rejects.toThrow('read failed');
    });
});
