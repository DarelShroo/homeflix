const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const Video = require('../models/Video');
const { Op } = require('sequelize');

// In Docker, we map to /app/media. In local dev, it's ../../media relative to this file.
// We can use an environment variable or check paths.
const MEDIA_DIR = process.env.MEDIA_PATH || path.join(__dirname, '../media');

// Middleware to verify JWT
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = (authHeader && authHeader.split(' ')[1]) || req.query.token;

    if (!token) return res.sendStatus(401);

    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
        if (err) return res.sendStatus(403);
        req.user = user;
        next();
    });
};

// Sync Videos from Disk to DB (Helper/Endpoint)
const syncVideos = async () => {
    try {
        if (!fs.existsSync(MEDIA_DIR)) return;

        const files = fs.readdirSync(MEDIA_DIR);
        const videoFiles = files.filter(file => {
            const ext = path.extname(file).toLowerCase();
            return ['.mp4', '.mkv', '.avi', '.mov', '.webm'].includes(ext);
        });

        for (const file of videoFiles) {
            const exists = await Video.findOne({ where: { name: file } });
            if (!exists) {
                const filePath = path.join(MEDIA_DIR, file);
                const stat = fs.statSync(filePath);
                await Video.create({
                    name: file,
                    path: filePath,
                    size: stat.size
                });
            }
        }
    } catch (err) {
        console.error('Sync error:', err);
    }
};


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
router.get('/stream/:filename', async (req, res) => {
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
    const filePath = video ? video.path : path.join(MEDIA_DIR, filename);

    if (!fs.existsSync(filePath)) {
        return res.status(404).json({ message: 'Video not found' });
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
        const isAudioCompatible = !audioStream || ['aac', 'mp3'].includes(audioStream.codec_name);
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

            command
                .outputOptions([
                    '-c:v copy', // Copy video stream (no transcoding)
                    '-c:a copy', // Copy audio stream
                    '-movflags frag_keyframe+empty_moov',
                    '-f mp4'
                ])
                .on('error', (err) => {
                    if (err.message !== 'Output stream closed') console.error('Remux error:', err);
                })
                .pipe(res, { end: true });
            return;
        }

        // 3. TRANSCODE: Incompatible codecs OR specific quality requested
        console.log(`[Transcode] ${filename} (Start: ${startTime}s, Quality: ${quality})`);

        const head = { 'Content-Type': 'video/mp4' };
        res.writeHead(200, head);

        let command = ffmpeg(filePath);
        if (startTime > 0) command.seekInput(startTime);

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
            .on('error', (err) => {
                if (err.message !== 'Output stream closed') console.error('Transcode error:', err);
            })
            .pipe(res, { end: true });
    });

    function directStream(req, res, filePath) {
        const stat = fs.statSync(filePath);
        const fileSize = stat.size;

        if (range) {
            const parts = range.replace(/bytes=/, "").split("-");
            const start = parseInt(parts[0], 10);
            const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
            const chunksize = (end - start) + 1;
            const file = fs.createReadStream(filePath, { start, end });

            const head = {
                'Content-Range': `bytes ${start}-${end}/${fileSize}`,
                'Accept-Ranges': 'bytes',
                'Content-Length': chunksize,
                'Content-Type': 'video/mp4',
            };

            res.writeHead(206, head);
            file.pipe(res);
        } else {
            const head = {
                'Content-Length': fileSize,
                'Content-Type': 'video/mp4',
            };
            res.writeHead(200, head);
            fs.createReadStream(filePath).pipe(res);
        }
    }
});

// Get Video Metadata (Duration)
router.get('/metadata/:filename', authenticateToken, async (req, res) => {
    const filename = decodeURIComponent(req.params.filename);
    const video = await Video.findOne({ where: { name: filename } });
    const filePath = video ? video.path : path.join(MEDIA_DIR, filename);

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
router.get('/thumbnail/:filename', authenticateToken, async (req, res) => {
    const filename = decodeURIComponent(req.params.filename);
    const time = req.query.time || 0;

    const video = await Video.findOne({ where: { name: filename } });
    const filePath = video ? video.path : path.join(MEDIA_DIR, filename);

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
