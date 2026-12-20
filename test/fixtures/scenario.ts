export const INITIAL_LOCAL = {
    objects: {
        'object-a': { name: 'English' },
    },
    notes: {
        'note-1': { objectId: 'object-a', front: 'hello', back: '你好' },
        'note-2': { objectId: 'object-a', front: 'world', back: '世界' },
    },
};

export const REMOTE_ONLY_NOTE = { objectId: 'object-a', front: 'from cloud', back: '云端' };

export const EXPECTED_AFTER_FULL_SYNC = {
    objects: INITIAL_LOCAL.objects,
    notes: { ...INITIAL_LOCAL.notes, 'note-remote': REMOTE_ONLY_NOTE },
};
