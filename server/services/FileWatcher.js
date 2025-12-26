const chokidar = require('chokidar');
const Redis = require('ioredis');
const { MEDIA_PATHS } = require('../config/paths');
const path = require('path');

const redisClient = new Redis({
    host: process.env.REDIS_HOST || 'redis',
    port: process.env.REDIS_PORT || 6379
});

class FileWatcher {
    constructor() {
        this.watcher = null;
        this.initialized = false;
    }

    async incrementVersion() {
        await redisClient.incr('files:version');
        const currentVersion = await redisClient.get('files:version');
        console.log(`[FileWatcher] Files changed, version: ${currentVersion}`);
    }

    async init() {
        if (this.initialized) return;

        try {
            // Paths to watch
            const pathsToWatch = MEDIA_PATHS.map(mp => mp.path).filter(p => p);

            if (pathsToWatch.length === 0) {
                console.log('[FileWatcher] No media paths to watch');
                return;
            }

            console.log('[FileWatcher] Starting file watcher for:', pathsToWatch);

            // Initialize version counter if not exists
            const exists = await redisClient.exists('files:version');
            if (!exists) {
                await redisClient.set('files:version', '0');
            }

            this.watcher = chokidar.watch(pathsToWatch, {
                persistent: true,
                ignoreInitial: true, // Don't trigger on startup
                ignored: [
                    '**/temp_downloads/**',
                    '**/temp_uploads/**',
                    '**/.git/**',
                    '**/node_modules/**',
                    '**/.chunks/**',
                    '**/.fuse_hidden*'
                ],
                awaitWriteFinish: {
                    stabilityThreshold: 2000,
                    pollInterval: 100
                }
            });

            this.watcher
                .on('add', (filePath) => {
                    console.log(`[FileWatcher] File added: ${filePath}`);
                    this.incrementVersion();
                })
                .on('unlink', (filePath) => {
                    console.log(`[FileWatcher] File removed: ${filePath}`);
                    this.incrementVersion();
                })
                .on('addDir', (dirPath) => {
                    console.log(`[FileWatcher] Directory added: ${dirPath}`);
                    this.incrementVersion();
                })
                .on('unlinkDir', (dirPath) => {
                    console.log(`[FileWatcher] Directory removed: ${dirPath}`);
                    this.incrementVersion();
                })
                .on('error', (error) => {
                    console.error(`[FileWatcher] Error:`, error);
                });

            this.initialized = true;
            console.log('[FileWatcher] Initialized successfully');

        } catch (error) {
            console.error('[FileWatcher] Failed to initialize:', error);
        }
    }

    async getVersion() {
        const version = await redisClient.get('files:version');
        return parseInt(version) || 0;
    }

    close() {
        if (this.watcher) {
            this.watcher.close();
            this.initialized = false;
            console.log('[FileWatcher] Closed');
        }
    }
}

module.exports = new FileWatcher();
