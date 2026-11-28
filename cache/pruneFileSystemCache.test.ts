import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getFileSystemBufferCache } from './BufferCache';
import { pruneFileSystemCache } from './pruneFileSystemCache';
import { getFileSystemStringCache } from './StringCache';

const DAY = 24 * 60 * 60 * 1000;
let base: string;

beforeEach(async () => {
    base = await fs.mkdtemp(path.join(os.tmpdir(), 'cache-test-'));
});

afterEach(async () => {
    await fs.rm(base, { recursive: true, force: true });
});

/** Backdates a file, as if it was last used `days` ago. */
async function age(file: string, days: number) {
    const then = new Date(Date.now() - days * DAY);
    await fs.utimes(file, then, then);
}

async function mtime(file: string) {
    return (await fs.stat(file)).mtimeMs;
}

describe('file system caches mark entries as used', () => {
    it.each([
        ['getOrCreate', async () => {
            const cache = getFileSystemBufferCache('images', base);
            await cache.set('a', Buffer.from('x'));
            return async () => { await cache.getOrCreate('a', () => Buffer.from('new')); };
        }],
        ['has', async () => {
            const cache = getFileSystemBufferCache('images', base);
            await cache.set('a', Buffer.from('x'));
            return async () => { await cache.has('a'); };
        }],
        ['a string cache get', async () => {
            const cache = getFileSystemStringCache('images', base);
            await cache.set('a', 'x');
            return async () => { await cache.get('a'); };
        }],
    ])('on %s', async (_, setup) => {
        const read = await setup();
        const file = path.join(base, 'images', 'a.cache');
        await age(file, 30);
        const before = await mtime(file);

        await read();

        expect(await mtime(file)).toBeGreaterThan(before + 29 * DAY);
    });

    it('do not create anything on a miss', async () => {
        const cache = getFileSystemBufferCache('images', base);
        expect(await cache.has('missing')).toBe(false);
        expect((await cache.get('missing')).length).toBe(0);
        await expect(fs.readdir(base)).resolves.toEqual([]);
    });

    it('keep the string cache file extension optional', async () => {
        const cache = getFileSystemStringCache('notes', base);
        await cache.set('a', 'x');
        await expect(fs.access(path.join(base, 'notes', 'a.cache'))).resolves.toBeUndefined();
    });
});

describe('pruneFileSystemCache', () => {
    async function seed() {
        const images = getFileSystemBufferCache('images', base);
        const covers = getFileSystemBufferCache('covers', base);
        await images.set('fresh', Buffer.from('12345'));
        await images.set('stale', Buffer.from('1234567890'));
        await covers.set('stale', Buffer.from('123'));
        await age(path.join(base, 'images', 'stale.cache'), 40);
        await age(path.join(base, 'covers', 'stale.cache'), 40);
    }

    it('deletes entries in every namespace unused since the cutoff', async () => {
        await seed();
        const result = await pruneFileSystemCache(base, { unusedSince: new Date(Date.now() - 30 * DAY) });

        expect(result.removed.map((f) => path.relative(base, f)).sort()).toEqual([
            path.join('covers', 'stale.cache'),
            path.join('images', 'stale.cache'),
        ]);
        expect(result.bytesRemoved).toBe(13);
        expect(result.kept).toBe(1);
        expect(await fs.readdir(path.join(base, 'images'))).toEqual(['fresh.cache']);
    });

    it('keeps an old entry that a build has read since', async () => {
        await seed();
        await getFileSystemBufferCache('images', base).getOrCreate('stale', () => Buffer.from('regenerated'));

        const result = await pruneFileSystemCache(base, { unusedSince: new Date(Date.now() - 30 * DAY) });

        expect(result.removed.map((f) => path.basename(path.dirname(f)))).toEqual(['covers']);
    });

    it('deletes nothing in a dry run', async () => {
        await seed();
        const result = await pruneFileSystemCache(base, { unusedSince: new Date(Date.now() - 30 * DAY), dryRun: true });

        expect(result.removed).toHaveLength(2);
        expect((await fs.readdir(path.join(base, 'images'))).sort()).toEqual(['fresh.cache', 'stale.cache']);
    });

    it('handles a cache directory that does not exist yet', async () => {
        const result = await pruneFileSystemCache(path.join(base, 'missing'), { unusedSince: new Date() });
        expect(result).toEqual({ removed: [], bytesRemoved: 0, kept: 0 });
    });
});
