const Redis = require('ioredis');

class TaskCleaner {
    constructor() {
        this.redis = new Redis({
            host: process.env.REDIS_HOST || 'redis',
            port: process.env.REDIS_PORT || 6379
        });

        // Timeout threshold: 5 minutes without updates
        this.STALE_THRESHOLD_MS = 5 * 60 * 1000;
    }

    /**
     * Checks for tasks that were legally 'processing' but the server restarted.
     * Should be called on server startup.
     */
    async cleanOnStartup() {
        console.log('🧹 [TaskCleaner] Checking for interrupted tasks due to restart...');
        try {
            // Task cleanup
            const keys = await this.redis.keys('task:*');
            let cleanedCount = 0;

            for (const key of keys) {
                const dataStr = await this.redis.get(key);
                if (!dataStr) continue;

                try {
                    const task = JSON.parse(dataStr);
                    if (['processing', 'en_cola'].includes(task.status)) {
                        task.status = 'failed';
                        task.error = 'Servidor reiniciado inesperadamente';
                        task.updatedAt = Date.now();
                        await this.redis.set(key, JSON.stringify(task), 'EX', 86400);
                        console.log(`🧹 [TaskCleaner] Marked interrupted task as failed: ${task.id}`);
                        cleanedCount++;
                    }
                } catch (parseErr) {
                    console.error(`Error parsing task ${key}:`, parseErr);
                }
            }
            console.log(`🧹 [TaskCleaner] Cleanup complete. Fixed ${cleanedCount} interrupted tasks.`);

            // FIX: Clean obsolete .fuse_hidden files
            // These files are leftovers from deletions that happened while files were open.
            // On a new startup, we assume old handles are dead, so we can try to wipe them.
            const { MEDIA_PATHS } = require('../config/paths');
            const fs = require('fs-extra');
            const path = require('path');

            const removeFuseHidden = async (dir) => {
                if (!fs.existsSync(dir)) return;
                const items = await fs.readdir(dir);
                for (const item of items) {
                    const fullPath = path.join(dir, item);
                    const stat = await fs.stat(fullPath);
                    if (stat.isDirectory()) {
                        await removeFuseHidden(fullPath);
                    } else if (item.startsWith('.fuse_hidden')) {
                        console.log(`🧹 [TaskCleaner] Removing stale fuse file: ${fullPath}`);
                        await fs.remove(fullPath).catch(err => console.error('Failed to remove fuse file:', err));
                    }
                }
            };

            for (const mp of MEDIA_PATHS) {
                console.log(`🧹 [TaskCleaner] Scanning for fuse garbage in: ${mp.path}`);
                await removeFuseHidden(mp.path);
            }

        } catch (err) {
            console.error('🧹 [TaskCleaner] Error during startup cleanup:', err);
        }
    }

    /**
     * Periodically checks for stale tasks that stopped updating
     */
    async checkStaleTasks() {
        try {
            const keys = await this.redis.keys('task:*');
            const now = Date.now();
            let staleCount = 0;

            for (const key of keys) {
                const dataStr = await this.redis.get(key);
                if (!dataStr) continue;

                try {
                    const task = JSON.parse(dataStr);

                    // Only check active tasks
                    if (['processing', 'en_cola'].includes(task.status)) {
                        const lastUpdate = task.updatedAt || task.createdAt;

                        if (now - lastUpdate > this.STALE_THRESHOLD_MS) {
                            task.status = 'failed';
                            task.error = 'Tiempo de espera agotado (Proceso estancado)';
                            task.updatedAt = now;

                            await this.redis.set(key, JSON.stringify(task), 'EX', 86400);
                            console.log(`🧟 [TaskCleaner] Marked stale task as failed: ${task.id}`);
                            staleCount++;
                        }
                    }
                } catch (e) {
                    // ignore
                }
            }
            if (staleCount > 0) {
                console.log(`🧟 [TaskCleaner] Cleaned ${staleCount} stale tasks.`);
            }
        } catch (err) {
            console.error('Error checking stale tasks:', err);
        }
    }

    startPeriodicCleanup(intervalMs = 60000) { // Default: check every 1 minute
        console.log('⏱️ [TaskCleaner] Starting periodic stale task check...');
        // Run immediately once, then interval
        // Actually, maybe don't run immediately to avoid conflict with startup cleanup
        setInterval(() => this.checkStaleTasks(), intervalMs);
    }
}

module.exports = new TaskCleaner();
