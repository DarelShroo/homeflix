const Queue = require('bull');
const Redis = require('ioredis');
const { convertToMp4 } = require('../utils/videoConverter');
const Video = require('../models/Video');
const path = require('path');
const fs = require('fs');
const { CONFIG } = require('../constants');

const redisConfig = {
    host: process.env.REDIS_HOST || 'redis',
    port: process.env.REDIS_PORT || 6379
};

const redisClient = new Redis(redisConfig);
const conversionQueue = new Queue('conversions', { redis: redisConfig });

// Expiration for task status in Redis (24 hours)
const TASK_EXPIRATION = 86400;

conversionQueue.process(async (job) => {
    const { inputPath, name, userId, taskId } = job.data;

    console.log(`Starting conversion job for ${name} (Task: ${taskId})`);

    // Helper to update progress
    const updateProgress = async (percent) => {
        const rounded = Math.round(percent);
        await redisClient.set(
            `task:${taskId}`,
            JSON.stringify({
                id: taskId,
                type: 'convert', // Identify as conversion task
                status: 'processing',
                progress: rounded,
                filename: name,
                currentFile: name, // For generic file list UI
                userId,
                createdAt: job.timestamp,
                updatedAt: Date.now()
            }),
            'EX',
            TASK_EXPIRATION
        );
        job.progress(rounded);
    };

    try {
        // Initial state
        await updateProgress(0);

        const outputPath = await convertToMp4(
            inputPath,
            null,
            (percent) => {
                updateProgress(percent).catch(console.error);
            },
            async () => {
                // Check if cancellation flag exists
                const isCancelled = await redisClient.exists(`cancel:${taskId}`);
                return isCancelled === 1;
            }
        );

        // Sync with DB
        try {
            await Video.create({
                name: path.basename(outputPath),
                path: outputPath,
                size: fs.statSync(outputPath).size
            });
        } catch (e) {
            console.error('DB Sync error after conversion:', e);
        }

        // Final state
        await redisClient.set(
            `task:${taskId}`,
            JSON.stringify({
                id: taskId,
                type: 'convert',
                status: 'completed',
                progress: 100,
                filename: name,
                currentFile: name,
                userId,
                createdAt: job.timestamp,
                updatedAt: Date.now(),
                completedAt: Date.now(),
                outputPath
            }),
            'EX',
            TASK_EXPIRATION
        );

        return { success: true, outputPath };

    } catch (err) {
        console.error(`Conversion job failed for ${name}:`, err);
        if (err.stack) console.error(err.stack);

        await redisClient.set(
            `task:${taskId}`,
            JSON.stringify({
                id: taskId,
                type: 'convert',
                status: 'failed',
                progress: 0,
                filename: name,
                currentFile: name,
                userId,
                error: err.message,
                createdAt: job.timestamp,
                updatedAt: Date.now(),
                failedAt: Date.now()
            }),
            'EX',
            TASK_EXPIRATION
        );
        throw err;
    }
});

module.exports = conversionQueue;
