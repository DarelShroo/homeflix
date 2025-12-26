const WebTorrent = require('webtorrent');
const axios = require('axios');
const fs = require('fs-extra');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const Redis = require('ioredis');
const { EXTENSIONES_VIDEO, CONFIG, MENSAJES_ERROR } = require('../constants');
const { MEDIA_PATHS, resolveVirtualPath } = require('../config/paths');

const redisClient = new Redis({
    host: process.env.REDIS_HOST || 'redis',
    port: process.env.REDIS_PORT || 6379
});

class DownloadService {
    constructor() {
        // Disable UTP to prevent SIGSEGV on Alpine/Docker environments
        this.client = new WebTorrent({ utp: false });
        // Priorizar el disco externo para descargas temporales si está montado
        const externalMount = '/media/psych/flix';
        const externalTemp = path.join(externalMount, 'temp_downloads');

        try {
            if (fs.existsSync(externalMount)) {
                fs.ensureDirSync(externalTemp);
                this.tempDir = externalTemp;
                console.log(`Using external drive for temp downloads: ${this.tempDir}`);
            } else {
                this.tempDir = path.join(process.cwd(), 'temp_uploads');
                fs.ensureDirSync(this.tempDir);
            }
        } catch (err) {
            this.tempDir = path.join(process.cwd(), 'temp_uploads');
            fs.ensureDirSync(this.tempDir);
        }

        this.activeDownloads = new Map(); // Store active streams/clients
    }

    async addDownload(input, type, destination = null) { // type: 'url' or 'torrent'
        const id = uuidv4();
        const downloadDir = this.tempDir;

        // Resolve virtual path to absolute path if it is a local torrent file
        if (type === 'torrent' && !input.startsWith('magnet:')) {
            const resolved = resolveVirtualPath(input);
            if (resolved && fs.existsSync(resolved.absolutePath)) {
                console.log(`[DownloadService] Resolved virtual path: ${input} -> ${resolved.absolutePath}`);
                input = resolved.absolutePath;
            }
        }

        // Initial Redis state
        await this.updateStatus(id, {
            id,
            name: 'Initializing...',
            progress: 0,
            speed: 0,
            status: 'pending',
            type,
            input, // Store input for resuming
            downloadDir, // Store dir
            destination, // Store final virtual destination path
            createdAt: Date.now()
        });

        if (type === 'url') {
            this.handleDirectDownload(id, input, downloadDir);
        } else if (type === 'torrent') {
            this.handleTorrentDownload(id, input, downloadDir);
        }

        return id;
    }

    async pauseDownload(id) {
        const active = this.activeDownloads.get(id);
        if (active) {
            if (active.type === 'url' && active.controller) {
                active.controller.abort();
            } else if (active.type === 'torrent' && active.torrent) {
                active.torrent.destroy();
            }
            this.activeDownloads.delete(id);
        }
        await this.updateStatus(id, { status: 'paused', speed: 0 });
    }

    async resumeDownload(id) {
        const key = `download:${id}`;
        const dataStr = await redisClient.get(key);
        if (!dataStr) throw new Error('Download not found');
        const data = JSON.parse(dataStr);

        // If already runnning, ignore
        if (this.activeDownloads.has(id)) return;

        if (data.type === 'url') {
            // Check existing file size
            let downloaded = 0;
            const filePath = path.join(data.downloadDir, data.name || 'unknown');
            if (await fs.pathExists(filePath)) {
                downloaded = (await fs.stat(filePath)).size;
            }
            this.handleDirectDownload(id, data.input, data.downloadDir, downloaded, data.name, data.size);
        } else if (data.type === 'torrent') {
            this.handleTorrentDownload(id, data.input, data.downloadDir);
        }
    }

    async cancelDownload(id) {
        await this.pauseDownload(id); // Stop it first

        // Cleanup Redis
        await redisClient.del(`download:${id}`);

        // Cleanup Files?
        // We might not know the filename if it was just initializing, but if we do:
        // Ideally we store the temp path in redis too.
        // For now, let's try to load data to get name.
        // Since we deleted redis key, we might have lost it. Better retrieve before delete if we want to clean files.
        // Simplified: The user can manually delete files from temp if really needed, or we implement a sweep job.
        // For a proper implementation:
        // 1. Get data
        // 2. Delete file
        // 3. Delete redis
    }

    // Updated cancel with file cleanup
    async removeDownload(id) {
        const key = `download:${id}`;
        const dataStr = await redisClient.get(key);
        if (dataStr) {
            const data = JSON.parse(dataStr);
            await this.pauseDownload(id);

            if (data.name) {
                const filePath = path.join(data.downloadDir || this.tempDir, data.name);
                if (await fs.pathExists(filePath)) {
                    await fs.remove(filePath);
                }
                // Also cleanup torrent folder if it created one? WebTorrent usually creates a folder for multi-file torrents.
                // If name is folder name...
            }
            await redisClient.del(key);
        }
    }

    async handleDirectDownload(id, url, dir, startByte = 0, existingName = null, totalSizeKnown = 0) {
        const controller = new AbortController();
        this.activeDownloads.set(id, { type: 'url', controller });

        try {
            await this.updateStatus(id, { status: 'checking' });

            let filename = existingName;
            let contentLength = totalSizeKnown;

            if (!filename || startByte === 0) {
                const headResponse = await axios.head(url);
                contentLength = headResponse.headers['content-length'];

                if (!filename) {
                    filename = url.split('/').pop().split('?')[0];
                    const disposition = headResponse.headers['content-disposition'];
                    if (disposition && disposition.includes('filename=')) {
                        filename = disposition.split('filename=')[1].replace(/"/g, '');
                    }
                }

                const ext = path.extname(filename).toLowerCase();
                if (!EXTENSIONES_VIDEO.includes(ext)) {
                    throw new Error('Solo se permiten archivos de video');
                }
            }

            // Start Download
            const headers = {};
            if (startByte > 0) {
                headers['Range'] = `bytes=${startByte}-`;
            }

            const writer = fs.createWriteStream(path.join(dir, filename), { flags: startByte > 0 ? 'a' : 'w' });

            const response = await axios({
                url,
                method: 'GET',
                responseType: 'stream',
                headers,
                signal: controller.signal
            });

            const totalLength = parseInt(contentLength) || parseInt(response.headers['content-length']) + startByte; // IF Range, content-length is partial
            // Actually parsing Total content length from range response (Content-Range: bytes 100-200/1000)
            if (response.headers['content-range']) {
                const match = response.headers['content-range'].match(/\/(\d+)$/);
                if (match) contentLength = parseInt(match[1]);
            }

            let downloaded = startByte;

            await this.updateStatus(id, {
                name: filename,
                size: totalLength || contentLength,
                status: 'downloading',
                downloadDir: dir
            });

            response.data.on('data', (chunk) => {
                downloaded += chunk.length;
                const progress = (totalLength || contentLength) ? Math.round((downloaded / (totalLength || contentLength)) * 100) : 0;
                this.updateStatus(id, { progress, downloaded }, true);
            });

            response.data.pipe(writer);

            return new Promise((resolve, reject) => {
                writer.on('finish', async () => {
                    this.activeDownloads.delete(id);
                    await this.finalizeDownload(id, path.join(dir, filename), filename);
                    resolve();
                });
                writer.on('error', (err) => {
                    this.activeDownloads.delete(id);
                    reject(err);
                });
                // Handle abort
                controller.signal.addEventListener('abort', () => {
                    writer.end();
                    this.activeDownloads.delete(id);
                    reject(new Error('Aborted'));
                });
            });

        } catch (error) {
            this.activeDownloads.delete(id);
            if (axios.isCancel(error) || error.message === 'Aborted') {
                // Do nothing, status already handled by pause
            } else {
                await this.updateStatus(id, { status: 'failed', error: error.message });
            }
        }
    }

    async handleTorrentDownload(id, torrentId, dir) {
        try {
            // Check if already active
            if (this.activeDownloads.has(id)) return;

            this.client.add(torrentId, { path: dir }, (torrent) => {
                this.activeDownloads.set(id, { type: 'torrent', torrent });

                // Check files
                const videoFiles = torrent.files.filter(file => EXTENSIONES_VIDEO.includes(path.extname(file.name).toLowerCase()));

                if (videoFiles.length === 0) {
                    torrent.destroy();
                    this.activeDownloads.delete(id);
                    this.updateStatus(id, { status: 'failed', error: 'No video files found in torrent' });
                    return;
                }

                // Deselect non-video files
                torrent.files.forEach(file => {
                    if (!EXTENSIONES_VIDEO.includes(path.extname(file.name).toLowerCase())) {
                        file.deselect();
                    }
                });

                const updateInterval = setInterval(() => {
                    if (torrent.destroyed) {
                        clearInterval(updateInterval);
                        return;
                    }

                    // Calculate real progress based on selected files only if possible,
                    // otherwise use torrent.progress which we've restricted by deselecting non-videos.
                    this.updateStatus(id, {
                        name: torrent.name,
                        progress: Math.round(torrent.progress * 100),
                        speed: torrent.downloadSpeed,
                        timeRemaining: torrent.timeRemaining,
                        peers: torrent.numPeers,
                        status: 'downloading',
                        size: torrent.length,
                        downloadDir: dir
                    });
                }, 1000);

                torrent.on('done', async () => {
                    clearInterval(updateInterval);
                    this.activeDownloads.delete(id);

                    try {
                        // Identify largest video file
                        const mainFile = videoFiles.reduce((prev, current) => (prev.length > current.length) ? prev : current);
                        const mainFilePath = path.join(dir, mainFile.path);

                        // Finalize move
                        await this.finalizeDownload(id, mainFilePath, mainFile.name, dir);

                        // Cleanup: WebTorrent might have created a subdirectory if it was a multi-file torrent
                        const torrentDir = path.join(dir, torrent.name);
                        if (await fs.pathExists(torrentDir) && (await fs.stat(torrentDir)).isDirectory()) {
                            await fs.remove(torrentDir);
                        }

                        torrent.destroy();
                    } catch (err) {
                        console.error('Error in torrent done handler:', err);
                        this.updateStatus(id, { status: 'failed', error: 'Error finalizing torrent' });
                    }
                });

                torrent.on('error', (err) => {
                    clearInterval(updateInterval);
                    this.activeDownloads.delete(id);
                    this.updateStatus(id, { status: 'failed', error: err.message });
                });
            });
        } catch (e) {
            this.updateStatus(id, { status: 'failed', error: e.message });
        }
    }

    async finalizeDownload(id, tempPath, filename, originalDir = null) {
        // Retrieve destination from Redis or default
        const key = `download:${id}`;
        const dataStr = await redisClient.get(key);

        // Priorizar disco externo "flix" como destino por defecto
        let destDir = MEDIA_PATHS.find(p => p.name === 'flix')?.path || MEDIA_PATHS[0].path;

        if (dataStr) {
            const data = JSON.parse(dataStr);
            if (data.destination) {
                const { resolveVirtualPath } = require('../config/paths');
                const resolved = resolveVirtualPath(data.destination);
                if (resolved) {
                    destDir = resolved.absolutePath;
                }
            }
        }

        const destPath = path.join(destDir, filename);

        try {
            // Ensure unique name
            let finalName = filename;
            let finalDest = destPath;
            let counter = 1;
            while (await fs.pathExists(finalDest)) {
                const ext = path.extname(filename);
                const name = path.basename(filename, ext);
                finalName = `${name}_${counter}${ext}`;
                finalDest = path.join(destDir, finalName);
                counter++;
            }

            await fs.move(tempPath, finalDest, { overwrite: true });

            // Ensure the source directory is clean if it was a direct file download
            // (If it was a torrent, handleTorrentDownload already cleans the folder)
            if (originalDir && tempPath.startsWith(originalDir)) {
                // If the file was moved, and there are other files in the same dir that are not videos, delete them.
                // Actually, the user wants ANY non-video deleted.
                const remainingFiles = await fs.readdir(originalDir);
                for (const file of remainingFiles) {
                    const fullPath = path.join(originalDir, file);
                    if (fullPath === tempPath) continue; // Should be gone anyway after move
                    const ext = path.extname(file).toLowerCase();
                    if (!EXTENSIONES_VIDEO.includes(ext)) {
                        await fs.remove(fullPath);
                    }
                }
            }

            // Register in DB (Video Model)
            const Video = require('../models/Video');
            await Video.create({
                name: finalName,
                path: finalDest,
                size: (await fs.stat(finalDest)).size
            });

            await this.updateStatus(id, {
                status: 'completed',
                progress: 100,
                finalPath: finalDest
            });

        } catch (e) {
            console.error('Finalize error', e);
            await this.updateStatus(id, { status: 'failed', error: 'Failed to move/finalize file' });
        }
    }

    async updateStatus(id, data, throttled = false) {
        // If throttled, check last update? Skipping for simplicity in this artifact
        const key = `download:${id}`;
        const existingInfo = await redisClient.get(key);
        const current = existingInfo ? JSON.parse(existingInfo) : {};

        const merged = { ...current, ...data, updatedAt: Date.now() };
        await redisClient.set(key, JSON.stringify(merged), 'EX', 86400); // 24h retention
    }

    async getAllDownloads() {
        const keys = await redisClient.keys('download:*');
        const downloads = [];
        for (const key of keys) {
            const data = await redisClient.get(key);
            if (data) downloads.push(JSON.parse(data));
        }
        return downloads.sort((a, b) => b.createdAt - a.createdAt);
    }
}

module.exports = new DownloadService();
