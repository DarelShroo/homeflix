const fs = require('fs-extra');
const path = require('path');
const Redis = require('ioredis');
// Use require without relative path if possible, or relative to this file
// Ideally we should inject Video model or require it dynamically to avoid circular dependencies if any
// But for now relative path is verified to work
const Video = require('../models/Video');
const { resolveVirtualPath } = require('../config/paths');

const redisClient = new Redis({
    host: process.env.REDIS_HOST || 'redis',
    port: process.env.REDIS_PORT || 6379
});

// Expiration for task status in Redis (24 hours)
const TASK_EXPIRATION = 86400;

/**
 * Updates task progress in Redis
 */
async function updateProgress(taskId, progress, currentFile, status = 'processing', error = null, uploadedBytes = 0, totalBytes = 0) {
    const key = `task:${taskId}`;
    const dataStr = await redisClient.get(key);
    if (!dataStr) return; // Task might have been cancelled or expired

    const data = JSON.parse(dataStr);
    data.progress = progress;
    data.status = status;
    if (currentFile) data.currentFile = currentFile;
    if (error) data.error = error;
    if (uploadedBytes) data.uploadedBytes = uploadedBytes;
    if (totalBytes) data.size = totalBytes;
    data.updatedAt = Date.now();

    await redisClient.set(key, JSON.stringify(data), 'EX', TASK_EXPIRATION);
}

/**
 * Moves files in background
 * 
 * @param {string} taskId - Unique task ID
 * @param {Array} items - List of items { path, name } (virtual paths)
 * @param {string} destination - Virtual destination path
 * @param {string} userId - User ID initiating the task
 */
async function moveFilesBackground(taskId, items, destination, userId) {
    console.log(`Starting background move task ${taskId} for user ${userId}`);

    // Initial State in Redis
    const title = items.length === 1 ? items[0].name : `${items.length} elementos`;

    const initialData = {
        id: taskId,
        type: 'move',
        status: 'processing',
        progress: 0,
        totalItems: items.length,
        processedItems: 0,
        items: items,
        currentFile: items[0]?.name,
        filename: title, // Used as main label
        destination: destination,
        userId: userId,
        createdAt: Date.now(),
        updatedAt: Date.now()
    };

    await redisClient.set(`task:${taskId}`, JSON.stringify(initialData), 'EX', TASK_EXPIRATION);

    try {
        const resolvedDest = resolveVirtualPath(destination);
        if (!resolvedDest) throw new Error("Invalid destination path");
        const destFull = resolvedDest.absolutePath;

        if (!fs.existsSync(destFull)) {
            fs.mkdirSync(destFull, { recursive: true });
        }

        let processedCount = 0;



        for (const item of items) {
            // Check cancellation
            const currentTask = await redisClient.get(`task:${taskId}`);
            if (!currentTask) {
                console.log(`Task ${taskId} cancelled or lost.`);
                return;
            }

            try {
                const resolvedSourceDir = resolveVirtualPath(item.path || '');
                if (!resolvedSourceDir) {
                    console.error(`Invalid source for ${item.name}`);
                    continue;
                }

                const sourceFull = path.join(resolvedSourceDir.absolutePath, item.name);
                const targetFull = path.join(destFull, item.name);

                if (!await fs.pathExists(sourceFull)) {
                    console.error(`Source not found: ${sourceFull}`);
                    continue;
                }

                // Check if target exists. fs.move with overwrite will replace it.
                if (await fs.pathExists(targetFull)) {
                    console.log(`Target exists: ${targetFull}, overwriting.`);
                }

                // Calculate size for progress
                const stats = await fs.stat(sourceFull);
                const fileSize = stats.isDirectory() ? 0 : stats.size; // detailed size for dirs is expensive

                await updateProgress(taskId, Math.round((processedCount / items.length) * 100), item.name, 'processing', null, 0, fileSize);

                // Use fs-extra move
                await fs.move(sourceFull, targetFull, { overwrite: true });

                // Database Update
                // If we moved a directory, the paths of all videos inside changed.
                const oldPathLike = sourceFull + '%';
                const { Op } = require('sequelize');

                // Update all potential children video records
                const videos = await Video.findAll({
                    where: {
                        path: { [Op.like]: `${sourceFull}%` }
                    }
                });

                for (const video of videos) {
                    const newVideoPath = video.path.replace(sourceFull, targetFull);
                    await video.update({ path: newVideoPath });
                }

                // Also update the item itself if it's a file record
                await Video.update({ path: targetFull }, { where: { path: sourceFull } });

                processedCount++;
                await updateProgress(taskId, Math.round((processedCount / items.length) * 100), item.name, 'processing');

            } catch (itemErr) {
                console.error(`Error moving item ${item.name}:`, itemErr);
                // Continue with next item
            }
        }

        // Complete
        await updateProgress(taskId, 100, null, 'completed');

    } catch (err) {
        console.error(`Task ${taskId} failed:`, err);
        await updateProgress(taskId, 0, null, 'failed', err.message);
    }
}

module.exports = {
    moveFilesBackground
};
