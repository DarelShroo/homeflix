const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const Video = require('../models/Video');
const { Op } = require('sequelize');
const PlaybackProgress = require('../models/PlaybackProgress'); // Make sure to import this

const { MEDIA_PATHS, resolveVirtualPath } = require('../config/paths');

// Helper to find file across all roots if not in DB (Recursive)
const findFileInRoots = (filename) => {
    const getAllFilesRecursive = (dir) => {
        let results = [];
        const list = fs.readdirSync(dir);
        list.forEach(file => {
            const filePath = path.join(dir, file);
            const stat = fs.statSync(filePath);
            if (stat && stat.isDirectory()) {
                results = results.concat(getAllFilesRecursive(filePath));
            } else if (file === filename) {
                results.push(filePath);
            }
        });
        return results;
    };

    for (const mp of MEDIA_PATHS) {
        if (!fs.existsSync(mp.path)) continue;
        const matches = getAllFilesRecursive(mp.path);
        if (matches.length > 0) return matches[0];
    }
    return null;
};

// Middleware to verify JWT
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = (authHeader && authHeader.split(' ')[1]) || req.query.token;

    if (!token) return res.sendStatus(401);
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.user = decoded;
        next();
    } catch (err) {
        return res.status(401).json({ message: 'Invalid token' });
    }
};

// Sync Videos from Disk to DB (Recursive)
const syncVideos = async () => {
    const getVideosRecursive = (dir) => {
        let results = [];
        if (!fs.existsSync(dir)) return results;

        const list = fs.readdirSync(dir);
        list.forEach(file => {
            const filePath = path.join(dir, file);
            const stat = fs.statSync(filePath);
            if (stat && stat.isDirectory()) {
                results = results.concat(getVideosRecursive(filePath));
            } else {
                const ext = path.extname(file).toLowerCase();
                if (['.mp4', '.mkv', '.avi', '.mov', '.webm'].includes(ext)) {
                    results.push({ name: file, path: filePath, size: stat.size });
                }
            }
        });
        return results;
    };

    try {
        for (const mp of MEDIA_PATHS) {
            if (!fs.existsSync(mp.path)) continue;

            const videoFiles = getVideosRecursive(mp.path);

            for (const videoInfo of videoFiles) {
                const { name, path: filePath, size } = videoInfo;

                const exists = await Video.findOne({ where: { path: filePath } });
                if (!exists) {
                    // Check if it exists by name but different path (moved?)
                    const existingByName = await Video.findOne({ where: { name: name } });
                    if (!existingByName) {
                        await Video.create({
                            name: name,
                            path: filePath,
                            size: size
                        });
                    } else {
                        // If it exists by name, verify if physical file exists at old path
                        if (!fs.existsSync(existingByName.path)) {
                            await existingByName.update({ path: filePath, size: size });
                        } else {
                            // It's a duplicate name in a different folder/disk.
                            // To support multiple paths, we SHOULD probably allow this if path is different.
                            // But original schema might have name as unique? Check model.
                            // For now, let's just create it if the PATH is different and name is NOT unique index.
                            try {
                                await Video.create({
                                    name: name,
                                    path: filePath,
                                    size: size
                                });
                            } catch (e) {
                                // Probably unique constraint on name. 
                                // In that case, we skip or handle as duplicate.
                            }
                        }
                    }
                }
            }
        }
    } catch (err) {
        console.error('Sync error:', err);
    }
};

// --- Progress Routes ---

// Get Progress
router.get('/progress', authenticateToken, async (req, res) => {
    try {
        const { itemPath } = req.query;
        if (!itemPath) return res.status(400).json({ message: 'Item path required' });

        const progress = await PlaybackProgress.findOne({
            where: {
                userId: req.user.id,
                itemPath: itemPath
            }
        });

        if (progress) {
            res.json({ timestamp: progress.timestamp, totalDuration: progress.totalDuration });
        } else {
            res.json({ timestamp: 0 });
        }
    } catch (error) {
        console.error('Error fetching progress:', error);
        res.status(500).json({ message: 'Error fetching progress' });
    }
});

// Update Progress
router.post('/progress', authenticateToken, async (req, res) => {
    try {
        const { itemPath, timestamp, totalDuration } = req.body;
        if (!itemPath || timestamp === undefined) {
            return res.status(400).json({ message: 'Missing required fields' });
        }

        const userId = req.user.id;

        // Smart Logic:
        // 1. If timestamp > 95% of total -> Mark as watched / Delete progress (reset to 0)
        // 2. If timestamp < 10s -> Ignore (don't act like we started if we just peeked) -> actually, maybe just save it, usually UI handles "Resume" threshold.
        // Let's stick to saving whatever comes, but maybe delete if finished.

        const isFinished = totalDuration && (timestamp / totalDuration > 0.95);

        if (isFinished) {
            await PlaybackProgress.destroy({
                where: { userId, itemPath }
            });
            return res.json({ message: 'Progress cleared (finished)' });
        }

        // Upsert
        const [progress, created] = await PlaybackProgress.findOrCreate({
            where: { userId, itemPath },
            defaults: { timestamp, totalDuration }
        });

        if (!created) {
            progress.timestamp = timestamp;
            progress.totalDuration = totalDuration || progress.totalDuration;
            progress.changed('updatedAt', true); // Update timestamp
            await progress.save();
        }

        res.json({ message: 'Progress saved' });
    } catch (error) {
        console.error('Error saving progress:', error);
        res.status(500).json({ message: 'Error saving progress' });
    }
});

// --- Video Routes ---

// List Videos
router.get('/', authenticateToken, async (req, res) => {
    await syncVideos();

    try {
        const { search } = req.query;
        let whereClause = {};

        if (search) {
            whereClause = {
                name: {
                    [Op.like]: `%${search}%`
                }
            };
        }

        const videos = await Video.findAll({ where: whereClause });

        res.json(videos.map(v => ({
            id: v.id,
            name: v.name,
            path: v.path
        })));
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Error fetching videos' });
    }
});

// Stream Video with Smart Transcoding (Direct Play / Remux / Transcode)
router.get('/stream/:filename(*)', async (req, res) => {
    const startTime = req.query.startTime ? parseFloat(req.query.startTime) : 0;
    const quality = req.query.quality || 'auto'; // '1080p', '720p', '480p', '360p', 'auto'
    const token = req.query.token;

    if (!token) return res.sendStatus(401);
    try {
        jwt.verify(token, process.env.JWT_SECRET || 'supersecretkey_change_me_in_prod');
    } catch (e) {
        return res.sendStatus(403);
    }

    const filename = decodeURIComponent(req.params.filename);
    const video = await Video.findOne({ where: { name: filename } });

    // Virtual path resolution for streaming
    console.log(`[Stream Request] Filename: "${filename}"`);
    const resolved = resolveVirtualPath(filename);
    const filePath = resolved ? resolved.absolutePath : (video ? video.path : findFileInRoots(filename));

    console.log(`[Stream Resolve] Virtual Path object:`, resolved);
    console.log(`[Stream Resolve] Resolved absolute path: "${filePath}"`);
    console.log(`[Stream Resolve] Exists: ${fs.existsSync(filePath)}`);

    if (!fs.existsSync(filePath)) {
        return res.status(404).json({ message: 'Video not found', path: filePath, debug: 'Path check failed' });
    }

    const range = req.headers.range;
    const ffmpeg = require('fluent-ffmpeg');

    // Probe file to decide strategy
    ffmpeg.ffprobe(filePath, (err, metadata) => {
        if (err) {
            console.error('Probe error:', err);
            // Fallback to direct stream safe-mode
            return directStream(req, res, filePath);
        }

        const videoStream = metadata.streams.find(s => s.codec_type === 'video');
        const audioStream = metadata.streams.find(s => s.codec_type === 'audio');
        const container = path.extname(filePath).toLowerCase();

        const isVideoCompatible = videoStream && ['h264'].includes(videoStream.codec_name);
        // IOS FIX: Force transcoding for MP3 or others, only trust AAC native
        const isAudioCompatible = !audioStream || ['aac'].includes(audioStream.codec_name);
        const isContainerCompatible = container === '.mp4';

        // 1. DIRECT PLAY: Everything is compatible. Zero CPU.
        // Only if quality is auto or not specified
        if (quality === 'auto' && isVideoCompatible && isAudioCompatible && isContainerCompatible && startTime === 0) {
            console.log(`[Direct Play] ${filename}`);
            return directStream(req, res, filePath);
        }

        // 2. REMUX: Compatible codecs, wrong container, auto/original quality
        // Only if quality is auto
        if (quality === 'auto' && isVideoCompatible && isAudioCompatible) {
            console.log(`[Remux] ${filename} (Start: ${startTime}s)`);

            const head = { 'Content-Type': 'video/mp4' };
            res.writeHead(200, head);

            let command = ffmpeg(filePath);
            if (startTime > 0) command.seekInput(startTime);

            // Register with StreamManager
            const streamId = StreamManager.register(filePath, command, 'ffmpeg');

            command
                .outputOptions([
                    '-c:v copy', // Copy video stream (no transcoding)
                    '-c:a copy', // Copy audio stream
                    '-movflags frag_keyframe+empty_moov',
                    '-f mp4'
                ])
                .on('end', () => StreamManager.unregister(filePath, streamId))
                .on('error', (err) => {
                    StreamManager.unregister(filePath, streamId);
                    if (err.message !== 'Output stream closed') console.error('Remux error:', err);
                })
                .pipe(res, { end: true });

            // Clean up if client disconnects
            res.on('close', () => {
                command.kill();
                StreamManager.unregister(filePath, streamId);
            });
            return;
        }

        // 3. TRANSCODE: Incompatible codecs OR specific quality requested
        console.log(`[Transcode] ${filename} (Start: ${startTime}s, Quality: ${quality})`);

        const head = { 'Content-Type': 'video/mp4' };
        res.writeHead(200, head);

        let command = ffmpeg(filePath);
        if (startTime > 0) command.seekInput(startTime);

        // Register with StreamManager
        const streamId = StreamManager.register(filePath, command, 'ffmpeg');

        // Quality presets configuration
        let scaleFilter = [];
        let crf = '23'; // Default high quality
        let maxRate = '5000k';
        let bufSize = '10000k';
        let preset = 'superfast'; // Better than ultrafast, still fast enough

        switch (quality) {
            case '1080p':
                scaleFilter = ['-vf scale=-2:1080'];
                crf = '23';
                maxRate = '5000k';
                bufSize = '10000k';
                break;
            case '720p':
                scaleFilter = ['-vf scale=-2:720'];
                crf = '24';
                maxRate = '3000k';
                bufSize = '6000k';
                break;
            case '480p':
                scaleFilter = ['-vf scale=-2:480'];
                crf = '26';
                maxRate = '1500k';
                bufSize = '3000k';
                break;
            case '360p':
                scaleFilter = ['-vf scale=-2:360'];
                crf = '28';
                maxRate = '800k';
                bufSize = '1600k';
                break;
            case 'auto':
            default:
                // Default high quality logic if transcoding needed
                // Don't force scale, keep original resolution but ensure compatibility
                scaleFilter = [];
                crf = '23';
                maxRate = '5000k';
                bufSize = '10000k';
                break;
        }

        command
            .videoCodec('libx264')
            .audioCodec('aac')
            .audioChannels(2)
            .format('mp4')
            .outputOptions([
                `-preset ${preset}`,
                `-crf ${crf}`,
                `-maxrate ${maxRate}`,
                `-bufsize ${bufSize}`,
                '-movflags frag_keyframe+empty_moov',
                '-threads 0',
                '-pix_fmt yuv420p',
                ...scaleFilter // Spread scale options if they exist
            ])
            .on('end', () => StreamManager.unregister(filePath, streamId))
            .on('error', (err) => {
                StreamManager.unregister(filePath, streamId);
                if (err.message !== 'Output stream closed') console.error('Transcode error:', err);
            })
            .pipe(res, { end: true });

        // Clean up if client disconnects
        res.on('close', () => {
            command.kill();
            StreamManager.unregister(filePath, streamId);
        });
    });

    const StreamManager = require('../services/StreamManager');

    function directStream(req, res, filePath) {
        const stat = fs.statSync(filePath);
        const fileSize = stat.size;

        if (range) {
            const parts = range.replace(/bytes=/, "").split("-");
            const start = parseInt(parts[0], 10);
            const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
            const chunksize = (end - start) + 1;
            const file = fs.createReadStream(filePath, { start, end });

            // Register with StreamManager
            const streamId = StreamManager.register(filePath, file, 'stream');

            const head = {
                'Content-Range': `bytes ${start}-${end}/${fileSize}`,
                'Accept-Ranges': 'bytes',
                'Content-Length': chunksize,
                'Content-Type': 'video/mp4',
            };

            res.writeHead(206, head);
            file.pipe(res);

            // Cleanup on close is handled by StreamManager hooks or below
            res.on('close', () => {
                file.destroy();
                StreamManager.unregister(filePath, streamId);
            });

        } else {
            const head = {
                'Content-Length': fileSize,
                'Content-Type': 'video/mp4',
            };
            res.writeHead(200, head);
            const file = fs.createReadStream(filePath);
            const streamId = StreamManager.register(filePath, file, 'stream');

            file.pipe(res);
            res.on('close', () => {
                file.destroy();
                StreamManager.unregister(filePath, streamId);
            });
        }
    }
});

// Get Video Metadata (Duration)
router.get('/metadata/:filename(*)', authenticateToken, async (req, res) => {
    const filename = decodeURIComponent(req.params.filename);
    const video = await Video.findOne({ where: { name: filename } });

    // Virtual path resolution for metadata
    const resolved = resolveVirtualPath(filename);
    const filePath = resolved ? resolved.absolutePath : (video ? video.path : findFileInRoots(filename));

    if (!fs.existsSync(filePath)) {
        return res.status(404).json({ message: 'Video not found' });
    }

    const ffmpeg = require('fluent-ffmpeg');
    ffmpeg.ffprobe(filePath, (err, metadata) => {
        if (err) {
            console.error('Probe error:', err);
            return res.status(500).json({ message: 'Error probing file' });
        }
        res.json({
            duration: metadata.format.duration,
            format: metadata.format
        });
    });
});


// Get Video Thumbnail (for seeking preview)
router.get('/thumbnail/:filename(*)', authenticateToken, async (req, res) => {
    const filename = decodeURIComponent(req.params.filename);
    const time = req.query.time || 0;

    const video = await Video.findOne({ where: { name: filename } });

    // Virtual path resolution for thumbnail
    const resolved = resolveVirtualPath(filename);
    const filePath = resolved ? resolved.absolutePath : (video ? video.path : findFileInRoots(filename));

    if (!fs.existsSync(filePath)) {
        return res.status(404).json({ message: 'Video not found' });
    }

    const ffmpeg = require('fluent-ffmpeg');

    // Output to a stream (pipe to res)
    res.contentType('image/jpeg');

    ffmpeg(filePath)
        .seekInput(time)
        .frames(1)
        .format('image2')
        .videoCodec('mjpeg')
        .outputOptions(['-vframes 1', '-q:v 5', '-s 320x180']) // Low quality, small size for speed
        .on('error', (err) => {
            console.error('Thumbnail error:', err);
            if (!res.headersSent) res.status(500).end();
        })
        .pipe(res, { end: true });
});

module.exports = router;
