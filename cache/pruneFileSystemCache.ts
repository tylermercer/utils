import { promises as fs } from 'fs';
import * as path from 'path';

/**
 * Records that a cache file was just used by setting its modification time
 * to now. The file system caches call this on every hit, so a file's mtime
 * is the last time anything read it, and `pruneFileSystemCache` can drop
 * entries nothing has used in a while.
 */
export async function markUsed(filePath: string): Promise<void> {
    const now = new Date();
    try {
        await fs.utimes(filePath, now, now);
    } catch (error) {
        // A file removed between the read and the touch is fine to ignore.
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
}

export interface PruneOptions {
    /** Delete entries last used before this time. */
    unusedSince: Date;
    /** Report what would be deleted without deleting it. */
    dryRun?: boolean;
}

export interface PruneResult {
    /** Paths deleted (or, in a dry run, that would be). */
    removed: string[];
    bytesRemoved: number;
    kept: number;
}

async function listFiles(dir: string): Promise<string[]> {
    let entries;
    try {
        entries = await fs.readdir(dir, { withFileTypes: true });
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw error;
    }
    const nested = await Promise.all(entries.map(async (entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return listFiles(full);
        return entry.isFile() ? [full] : [];
    }));
    return nested.flat();
}

/**
 * Deletes file system cache entries (in every namespace under `basePath`)
 * that haven't been used since `unusedSince`. Pick a window longer than the
 * gap between builds that use every entry, so entries for content that's
 * still published are never pruned.
 */
export async function pruneFileSystemCache(basePath: string, options: PruneOptions): Promise<PruneResult> {
    const result: PruneResult = { removed: [], bytesRemoved: 0, kept: 0 };
    const cutoff = options.unusedSince.getTime();

    for (const file of await listFiles(basePath)) {
        const stats = await fs.stat(file);
        if (stats.mtimeMs >= cutoff) {
            result.kept++;
            continue;
        }
        if (!options.dryRun) await fs.unlink(file);
        result.removed.push(file);
        result.bytesRemoved += stats.size;
    }

    return result;
}
