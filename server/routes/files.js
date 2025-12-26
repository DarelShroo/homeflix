const express = require('express');
const router = express.Router();
const fs = require('fs-extra');
const path = require('path');
const multer = require('multer');
const jwt = require('jsonwebtoken');
const Video = require('../models/Video');
const Queue = require('bull');
const Redis = require('ioredis');
const {
    MENSAJES_ERROR,
    MENSAJES_EXITO,
    HTTP_STATUS,
    CONFIG,
    ESTADOS_SUBIDA,
    EXTENSIONES_VIDEO
} = require('../constants');

const { MEDIA_PATHS, resolveVirtualPath, getVirtualPath } = require('../config/paths');
const FileWatcher = require('../services/FileWatcher');

// MEDIA_DIR is no longer a single constant. We use MEDIA_PATHS.


// Redis client for upload tracking
const redisClient = new Redis({
    host: process.env.REDIS_HOST || 'redis',
    port: process.env.REDIS_PORT || 6379
});

// Upload queue
const uploadQueue = new Queue('uploads', {
    redis: {
        host: process.env.REDIS_HOST || 'redis',
        port: process.env.REDIS_PORT || 6379
    }
});

const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.sendStatus(HTTP_STATUS.UNAUTHORIZED);

    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
        if (err) return res.sendStatus(HTTP_STATUS.FORBIDDEN);
        req.user = user;
        next();
    });
};

router.use(authenticateToken);

const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        // Default to first root if no path specified, or resolve path
        let dest;
        if (req.query.path) {
            const resolved = resolveVirtualPath(req.query.path);
            if (!resolved) return cb(new Error(MENSAJES_ERROR.ARCHIVOS.RUTA_INVALIDA));
            dest = resolved.absolutePath;
        } else {
            dest = MEDIA_PATHS[0].path;
        }

        if (!fs.existsSync(dest)) {
            return cb(new Error(MENSAJES_ERROR.ARCHIVOS.DIRECTORIO_NO_EXISTE));
        }
        cb(null, dest);
    },
    filename: function (req, file, cb) {
        cb(null, file.originalname);
    }
});

const upload = multer({ storage: storage });

// List Files
router.get('/', async (req, res) => {
    try {
        const reqPath = req.query.path || '';

        // Root Level: List Virtual Roots
        if (!reqPath) {
            const virtualRoots = MEDIA_PATHS.map(mp => ({
                name: mp.name,
                isDirectory: true,
                path: mp.name // The virtual path is just the name of the root
            }));
            const version = await FileWatcher.getVersion();
            return res.json({ files: virtualRoots, version });
        }

        // Subdirectories: Resolve Virtual Path
        const resolved = resolveVirtualPath(reqPath);
        if (!resolved) return res.status(HTTP_STATUS.NOT_FOUND).json({ message: MENSAJES_ERROR.ARCHIVOS.NO_ENCONTRADO });

        const fullPath = resolved.absolutePath;
        if (!fs.existsSync(fullPath)) return res.status(HTTP_STATUS.NOT_FOUND).json({ message: MENSAJES_ERROR.ARCHIVOS.NO_ENCONTRADO });

        const items = fs.readdirSync(fullPath, { withFileTypes: true })
            .filter(item => !item.name.startsWith('.fuse_hidden'));

        const responseData = items.map(item => {
            return {
                name: item.name,
                isDirectory: item.isDirectory(),
                // Construct virtual path: current virtual path + item name
                path: path.join(reqPath, item.name)
            };
        });

        // Include version for client-side staleness detection
        const version = await FileWatcher.getVersion();
        res.json({ files: responseData, version });
    } catch (err) {
        console.error(err);
        res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ message: MENSAJES_ERROR.GENERAL.ERROR_SERVIDOR });
    }
});

// Create Folder
router.post('/folder', (req, res) => {
    try {
        const { name, parentPath } = req.body;
        if (!name) return res.status(HTTP_STATUS.BAD_REQUEST).json({ message: MENSAJES_ERROR.CARPETAS.NOMBRE_REQUERIDO });

        // Resolve parent path. If no parent path, we can't create in root of roots (virtual).
        if (!parentPath) return res.status(HTTP_STATUS.BAD_REQUEST).json({ message: "No se puede crear carpetas en la raíz virtual" });

        const resolved = resolveVirtualPath(parentPath);
        if (!resolved) return res.status(HTTP_STATUS.BAD_REQUEST).json({ message: MENSAJES_ERROR.ARCHIVOS.RUTA_INVALIDA });

        const targetPath = path.join(resolved.absolutePath, name);

        if (fs.existsSync(targetPath)) return res.status(HTTP_STATUS.BAD_REQUEST).json({ message: MENSAJES_ERROR.CARPETAS.YA_EXISTE });
        fs.mkdirSync(targetPath);
        res.json({ message: MENSAJES_EXITO.CARPETAS.CREADA, path: path.join(parentPath, name) });
    } catch (err) {
        res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ message: MENSAJES_ERROR.CARPETAS.ERROR_CREAR });
    }
});

const { convertToMp4 } = require('../utils/videoConverter');

const ChunkManager = require('../utils/ChunkManager');
const { ESTADOS_CHUNK } = require('../constants');

// Init Upload
router.post('/upload/init', async (req, res) => {
    const { filename, size, path: relativePath } = req.body;
    // relativePath here roughly corresponds to virtual path from UI

    if (!filename || !size) return res.status(HTTP_STATUS.BAD_REQUEST).json({ message: MENSAJES_ERROR.GENERAL.DATOS_FALTANTES });

    const uploadId = `upload_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    try {
        await ChunkManager.init(uploadId);

        // Initial Redis state
        await redisClient.set(
            `upload:${uploadId}`,
            JSON.stringify({
                id: uploadId,
                filename,
                size,
                path: relativePath,
                relativePath: relativePath || '', // Store relative path or empty string
                uploadedBytes: 0,
                progress: 0,
                status: ESTADOS_SUBIDA.EN_COLA,
                userId: req.user.id,
                createdAt: Date.now()
            }),
            // Note: We are storing 'path' as the received virtual path. 
            // When completing, we will resolve it again.

            'EX',
            CONFIG.EXPIRACION_REDIS
        );

        res.json({ uploadId });
    } catch (err) {
        console.error(err);
        res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ message: MENSAJES_ERROR.SUBIDAS.ERROR_COLA });
    }
});

// Upload Chunk
const chunkUpload = multer({ storage: multer.memoryStorage() });
router.post('/upload/chunk/:id', chunkUpload.single('chunk'), async (req, res) => {
    const { id } = req.params;
    const { index } = req.body;

    if (!req.file || index === undefined) return res.status(HTTP_STATUS.BAD_REQUEST).json({ message: MENSAJES_ERROR.GENERAL.DATOS_FALTANTES });

    try {
        await ChunkManager.writeChunk(id, parseInt(index), req.file.buffer);

        // Update progress in Redis (approximate)
        const uploadData = JSON.parse(await redisClient.get(`upload:${id}`) || '{}');
        if (uploadData.id) {
            // Update progress
            uploadData.uploadedBytes = (uploadData.uploadedBytes || 0) + req.file.size;
            const size = parseInt(uploadData.size) || 1;
            const progress = Math.min(99, Math.round((uploadData.uploadedBytes / size) * 100));

            uploadData.progress = progress;
            uploadData.updatedAt = Date.now();
            await redisClient.set(`upload:${id}`, JSON.stringify(uploadData), 'EX', CONFIG.EXPIRACION_REDIS);
        }

        res.json({ message: 'Chunk received' });
    } catch (err) {
        console.error(err);
        if (err.message === (MENSAJES_ERROR.SUBIDAS.SESION_EXPIRADA || 'Upload session expired')) {
            return res.status(HTTP_STATUS.NOT_FOUND).json({ message: err.message });
        }
        res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ message: MENSAJES_ERROR.GENERAL.ERROR_SERVIDOR });
    }
});

// Complete Upload
router.post('/upload/complete/:id', async (req, res) => {
    const { id } = req.params;
    const { totalChunks } = req.body;

    try {
        const uploadData = JSON.parse(await redisClient.get(`upload:${id}`));
        if (!uploadData) return res.status(HTTP_STATUS.NOT_FOUND).json({ message: MENSAJES_ERROR.SUBIDAS.NO_ENCONTRADA });

        // Resolve path for final assembly
        let finalDir;
        if (uploadData.path) { // uploadData.path is the virtual path
            const resolved = resolveVirtualPath(uploadData.path);
            if (!resolved) return res.status(HTTP_STATUS.BAD_REQUEST).json({ message: "Invalid upload path" });
            finalDir = resolved.absolutePath;
        } else {
            finalDir = MEDIA_PATHS[0].path;
        }

        const finalPath = path.join(finalDir, uploadData.filename);

        // Assemble
        await ChunkManager.assemble(id, parseInt(totalChunks), finalPath);

        // Update Redis to Processing/Done
        uploadData.status = ESTADOS_SUBIDA.PROCESANDO;
        uploadData.progress = 100;
        await redisClient.set(`upload:${id}`, JSON.stringify(uploadData), 'EX', CONFIG.EXPIRACION_REDIS);

        // Add to Queue if it's a video for potential processing
        // (Keeping existing queue logic but adapting it)
        const ext = path.extname(uploadData.filename).toLowerCase();
        const job = await uploadQueue.add({
            uploadId: id,
            filename: uploadData.filename,
            filepath: finalPath,
            size: uploadData.size,
            relativePath: uploadData.relativePath,
            ext
        });

        res.json({ message: MENSAJES_EXITO.ARCHIVOS.SUBIDO, jobId: job.id });

    } catch (err) {
        console.error(err);
        res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ message: MENSAJES_ERROR.ARCHIVOS.ERROR_PROCESAR });
    }
});

// Get all upload statuses for current user
router.get('/upload-status', async (req, res) => {
    try {
        const uploadKeys = await redisClient.keys('upload:*');
        const taskKeys = await redisClient.keys('task:*');
        const allKeys = [...uploadKeys, ...taskKeys];

        const uploads = [];

        for (const key of allKeys) {
            const data = await redisClient.get(key);
            if (data) {
                const parsed = JSON.parse(data);
                // Filter by user
                if (parsed.userId === req.user.id) {
                    uploads.push(parsed);
                }
            }
        }

        // Sort by creation time, newest first
        uploads.sort((a, b) => b.createdAt - a.createdAt);

        res.json(uploads);
    } catch (err) {
        console.error('Error fetching upload status:', err);
        res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ message: MENSAJES_ERROR.SUBIDAS.ERROR_ESTADO });
    }
});

// Get specific upload status
router.get('/upload-status/:id', async (req, res) => {
    try {
        const data = await redisClient.get(`upload:${req.params.id}`);
        if (!data) {
            return res.status(HTTP_STATUS.NOT_FOUND).json({ message: MENSAJES_ERROR.SUBIDAS.NO_ENCONTRADA });
        }
        res.json(JSON.parse(data));
    } catch (err) {
        console.error('Error fetching upload status:', err);
        res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ message: MENSAJES_ERROR.SUBIDAS.ERROR_ESTADO });
    }
});

// Cancel Upload
router.delete('/upload/:id', async (req, res) => {
    const { id } = req.params;
    try {
        let data = await redisClient.get(`upload:${id}`);
        let key = `upload:${id}`;
        let isUpload = true;

        // If not found in uploads, check generic tasks
        if (!data) {
            data = await redisClient.get(`task:${id}`);
            key = `task:${id}`;
            isUpload = false;
        }

        if (!data) return res.status(HTTP_STATUS.NOT_FOUND).json({ message: MENSAJES_ERROR.SUBIDAS.NO_ENCONTRADA });

        const parsed = JSON.parse(data);
        if (parsed.userId !== req.user.id) return res.status(HTTP_STATUS.FORBIDDEN).json({ message: MENSAJES_ERROR.AUTH.ACCESO_DENEGADO });

        // Clean temp chunks only for uploads
        if (isUpload) {
            await ChunkManager.clean(id);
        }

        // Set cancellation signal for background workers (ttl: 2 minutes)
        await redisClient.set(`cancel:${id}`, '1', 'EX', 120);

        // Remove from Redis
        await redisClient.del(key);

        // Remove from failed queue if it exists there (best effort)
        try {
            // For tasks that might be in specific queues (like conversion), we can't easily remove active jobs 
            // without the job ID, but usually user is clicking delete on finished/failed/stuck items.
            // If it's "processing", deleting from Redis effectively hides it from UI.
        } catch (e) { }

        res.json({ message: 'Task/Upload cancelled' });
    } catch (err) {
        console.error(err);
        res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ message: MENSAJES_ERROR.GENERAL.ERROR_SERVIDOR });
    }
});

// Rename
router.post('/rename', async (req, res) => {
    const { path: dirPath, oldName, newName } = req.body;
    if (!oldName || !newName) return res.status(HTTP_STATUS.BAD_REQUEST).json({ message: MENSAJES_ERROR.GENERAL.DATOS_FALTANTES });

    const resolved = resolveVirtualPath(dirPath || '');
    if (!resolved) return res.status(HTTP_STATUS.BAD_REQUEST).json({ message: MENSAJES_ERROR.ARCHIVOS.RUTA_INVALIDA });

    const oldPathFull = path.join(resolved.absolutePath, oldName);
    const newPathFull = path.join(resolved.absolutePath, newName);

    if (!fs.existsSync(oldPathFull)) return res.status(HTTP_STATUS.NOT_FOUND).json({ message: MENSAJES_ERROR.ARCHIVOS.NO_ENCONTRADO });
    if (fs.existsSync(newPathFull)) return res.status(HTTP_STATUS.BAD_REQUEST).json({ message: MENSAJES_ERROR.ARCHIVOS.ARCHIVO_YA_EXISTE });

    try {
        fs.renameSync(oldPathFull, newPathFull);
        await Video.update({ name: newName, path: newPathFull }, { where: { path: oldPathFull } });
        res.json({ message: MENSAJES_EXITO.ARCHIVOS.RENOMBRADO });
    } catch (e) {
        console.error(e);
        res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ message: MENSAJES_ERROR.ARCHIVOS.ERROR_RENOMBRAR });
    }
});

const { moveFilesBackground } = require('../utils/fileMover');

// ... imports

// Move
router.post('/move', async (req, res) => {
    const { items, destination } = req.body;
    if (!items || !Array.isArray(items)) return res.status(HTTP_STATUS.BAD_REQUEST).json({ message: MENSAJES_ERROR.GENERAL.LISTA_INVALIDA });

    const resolvedDest = resolveVirtualPath(destination);
    if (!resolvedDest) return res.status(HTTP_STATUS.BAD_REQUEST).json({ message: MENSAJES_ERROR.ARCHIVOS.DIRECTORIO_NO_EXISTE });

    // Create Task ID
    const taskId = `move_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    // Start background process
    // We don't await this, we just trigger it
    moveFilesBackground(taskId, items, destination, req.user.id)
        .catch(err => console.error("Background move start failed", err));

    res.json({ message: 'Movimiento iniciado en segundo plano', taskId });
});

const conversionQueue = require('../queues/conversionQueue');

// Manual Convert
router.post('/convert', async (req, res) => {
    const { path: relativePath, name } = req.body;
    if (!name) return res.status(HTTP_STATUS.BAD_REQUEST).json({ message: MENSAJES_ERROR.ARCHIVOS.NOMBRE_REQUERIDO });

    const resolved = resolveVirtualPath(relativePath || '');
    if (!resolved) return res.status(HTTP_STATUS.BAD_REQUEST).json({ message: MENSAJES_ERROR.ARCHIVOS.RUTA_INVALIDA });

    const inputPath = path.join(resolved.absolutePath, name);
    if (!fs.existsSync(inputPath)) return res.status(HTTP_STATUS.NOT_FOUND).json({ message: MENSAJES_ERROR.ARCHIVOS.NO_ENCONTRADO });

    const taskId = `convert_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    try {
        await conversionQueue.add({
            inputPath,
            name, // filename
            userId: req.user.id,
            taskId
        });

        // Initial Redis state to ensure immediate UI feedback
        await redisClient.set(
            `task:${taskId}`,
            JSON.stringify({
                id: taskId,
                type: 'convert',
                status: 'en_cola',
                progress: 0,
                filename: name,
                relativePath: relativePath || '',
                currentFile: name,
                userId: req.user.id,
                createdAt: Date.now(),
                updatedAt: Date.now()
            }),
            'EX',
            86400
        );

        res.json({ message: MENSAJES_EXITO.CONVERSION.INICIADA, taskId });
    } catch (err) {
        console.error('Error adding conversion to queue:', err);
        res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ message: MENSAJES_ERROR.GENERAL.ERROR_SERVIDOR });
    }
});

// Bulk Delete
router.post('/delete', async (req, res) => {
    const { files } = req.body;
    if (!files || !Array.isArray(files)) return res.status(HTTP_STATUS.BAD_REQUEST).json({ message: MENSAJES_ERROR.GENERAL.LISTA_INVALIDA });

    let deletedCount = 0;
    try {
        for (const file of files) {
            const resolvedDir = resolveVirtualPath(file.path || '');
            if (!resolvedDir) continue;

            const targetPath = path.join(resolvedDir.absolutePath, file.name);

            // recursive: true, force: true acts like 'rm -rf'
            // We don't check existsSync before rmSync necessarily if force is true, but we need to know if we should count it.
            // But existsSync is fine.
            if (await fs.pathExists(targetPath)) {
                // Terminate any active streams for this file (Fix for .fuse_hidden)
                const StreamManager = require('../services/StreamManager');
                await StreamManager.terminate(targetPath);

                // If directory, we need to clean up DB for all files inside
                if ((await fs.stat(targetPath)).isDirectory()) {
                    const { Op } = require('sequelize');
                    await Video.destroy({
                        where: {
                            path: { [Op.like]: `${targetPath}%` }
                        }
                    });
                } else {
                    await Video.destroy({ where: { path: targetPath } });
                }

                await fs.remove(targetPath);
                deletedCount++;
            }
        }
        res.json({ message: MENSAJES_EXITO.ARCHIVOS.ELIMINADO(deletedCount) });
    } catch (e) {
        console.error(e);
        res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ message: MENSAJES_ERROR.ARCHIVOS.ERROR_ELIMINAR });
    }
});

// Global Search across all volumes (Recursive)
router.get('/search', (req, res) => {
    try {
        const { query } = req.query;
        if (!query) return res.json([]);

        const searchRecursive = (dir, virtualParent) => {
            let results = [];
            if (!fs.existsSync(dir)) return results;

            const list = fs.readdirSync(dir, { withFileTypes: true });
            list.forEach(item => {
                const name = item.name;
                const virtualPath = path.join(virtualParent, name);

                if (name.toLowerCase().includes(query.toLowerCase())) {
                    results.push({
                        name: item.name,
                        isDirectory: item.isDirectory(),
                        path: virtualPath
                    });
                }

                if (item.isDirectory()) {
                    results = results.concat(searchRecursive(path.join(dir, name), virtualPath));
                }
            });
            return results;
        };

        let allResults = [];
        for (const mp of MEDIA_PATHS) {
            if (!fs.existsSync(mp.path)) continue;
            allResults = allResults.concat(searchRecursive(mp.path, mp.name));
        }

        res.json(allResults);
    } catch (err) {
        console.error('Search error:', err);
        res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ message: MENSAJES_ERROR.GENERAL.ERROR_SERVIDOR });
    }
});

// Get current file version for polling
router.get('/version', async (req, res) => {
    try {
        const version = await FileWatcher.getVersion();
        res.json({ version });
    } catch (error) {
        console.error('[FileVersion] Error:', error);
        res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ message: MENSAJES_ERROR.GENERAL.ERROR_SERVIDOR });
    }
});

module.exports = router;
