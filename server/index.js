const express = require('express');
const cors = require('cors');
const path = require('path');
const dotenv = require('dotenv');
const fs = require('fs');
const Queue = require('bull');
const Redis = require('ioredis');

dotenv.config();
console.log('ENV LOADED. REDIS_HOST:', process.env.REDIS_HOST);
console.log('ENV MEDIA_PATH:', process.env.MEDIA_PATH);

const app = express();
const PORT = process.env.PORT || 3001;
// Media paths are initialized in config/paths
const { MEDIA_PATHS } = require('./config/paths');
console.log('Active media paths:', MEDIA_PATHS.map(p => p.path).join(', '));

// Redis clients
const redisConfig = {
    host: process.env.REDIS_HOST || 'redis',
    port: process.env.REDIS_PORT || 6379
};

const redisClient = new Redis(redisConfig);
const uploadQueue = new Queue('uploads', { redis: redisConfig });

const { ESTADOS_SUBIDA, EXTENSIONES_VIDEO, CONFIG } = require('./constants');

// Upload Queue Processor
uploadQueue.process(async (job) => {
    const { uploadId, filename, filepath, size, ext } = job.data;

    try {
        // Update status to processing
        await redisClient.set(
            `upload:${uploadId}`,
            JSON.stringify({
                id: uploadId,
                filename,
                size,
                progress: 50,
                status: ESTADOS_SUBIDA.PROCESANDO,
                createdAt: job.timestamp
            }),
            'EX',
            CONFIG.EXPIRACION_REDIS
        );

        console.log(`Processing upload: ${filename}`);

        // Sync with database if it's a video
        if (EXTENSIONES_VIDEO.includes(ext)) {
            const Video = require('./models/Video');
            await Video.findOrCreate({
                where: { name: filename },
                defaults: { path: filepath, size }
            });
        }

        // Mark as complete
        await redisClient.set(
            `upload:${uploadId}`,
            JSON.stringify({
                id: uploadId,
                filename,
                size,
                progress: 100,
                status: ESTADOS_SUBIDA.COMPLETADO,
                createdAt: job.timestamp,
                completedAt: Date.now()
            }),
            'EX',
            CONFIG.EXPIRACION_REDIS
        );

        console.log(`Upload completed: ${filename}`);
        return { success: true, filename };
    } catch (error) {
        console.error(`Upload failed for ${filename}:`, error);

        // Mark as failed
        await redisClient.set(
            `upload:${uploadId}`,
            JSON.stringify({
                id: uploadId,
                filename,
                size,
                progress: 0,
                status: ESTADOS_SUBIDA.FALLIDO,
                error: error.message,
                createdAt: job.timestamp,
                failedAt: Date.now()
            }),
            'EX',
            CONFIG.EXPIRACION_REDIS
        );

        throw error;
    }
});

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

const sequelize = require('./config/database');
const User = require('./models/User');
const PlaybackProgress = require('./models/PlaybackProgress');

// Sync Database
sequelize.sync(/* { force: true } */).then(async () => {
    console.log('Database synced');

    // Ensure default user exists
    const defaultUser = process.env.DEFAULT_ADMIN_USER || 'darel';
    const defaultPass = process.env.DEFAULT_ADMIN_PASSWORD;

    const user = await User.findOne({ where: { username: defaultUser } });
    if (!user) {
        await User.create({ username: defaultUser, password: defaultPass });
        console.log(`User ${defaultUser} created`);
    }

    // Optional: Remove 'admin' if exists, ensuring only darel exists as per request "el usuario será darel"
    await User.destroy({ where: { username: 'admin' } });

}).catch(err => console.error('Database sync error:', err));

// Routes
const authRoutes = require('./routes/auth');
const videoRoutes = require('./routes/videos');
const fileRoutes = require('./routes/files');
const systemRoutes = require('./routes/system');

app.use('/api/auth', authRoutes);
app.use('/api/videos', videoRoutes);
app.use('/api/files', fileRoutes);
app.use('/api/system', systemRoutes);
app.use('/api/downloads', require('./routes/downloads'));

// Global Error Handlers
process.on('uncaughtException', (err) => {
    console.error('UNCAUGHT EXCEPTION:', err);
    // Keep running if possible, but ideally restart
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('UNHANDLED REJECTION:', reason);
});

// Task Cleaner
const TaskCleaner = require('./services/TaskCleaner');
const FileWatcher = require('./services/FileWatcher');


// Store server instance for graceful shutdown
let server;

const startServer = async () => {
    try {
        server = app.listen(PORT, '0.0.0.0', async () => {
            console.log(`Server running on http://0.0.0.0:${PORT}`);

            // Clean interrupted tasks on startup
            await TaskCleaner.cleanOnStartup();

            // Start periodic check
            TaskCleaner.startPeriodicCleanup();

            // Initialize file watcher
            await FileWatcher.init();
        });
    } catch (err) {
        console.error('Failed to start server:', err);
        process.exit(1);
    }
};

startServer();

// Global Error Handlers & Graceful Shutdown
const gracefulShutdown = async (signal) => {
    console.log(`${signal} received. Starting graceful shutdown...`);

    // 1. Stop accepting new connections
    if (server) {
        server.close(() => {
            console.log('HTTP server closed.');
        });
    }

    try {
        // 2. Close Redis/Queue connections
        console.log('Closing Redis connections...');
        await uploadQueue.close();
        await redisClient.quit();

        // 3. Close Database connection
        console.log('Closing Database connection...');
        await sequelize.close();

        console.log('Graceful shutdown completed.');
        process.exit(0);
    } catch (err) {
        console.error('Error during graceful shutdown:', err);
        process.exit(1);
    }
};

// Handle termination signals
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

process.on('uncaughtException', (err) => {
    console.error('UNCAUGHT EXCEPTION! Shutting down...', err);
    // Exit to let Docker restart the container in a clean state
    process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('UNHANDLED REJECTION:', reason);
    // Log it, but maybe not exit immediately depending on severity
    // For now, logging effectively allows us to monitor it.
});

