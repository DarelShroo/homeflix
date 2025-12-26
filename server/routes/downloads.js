const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs-extra');
const DownloadService = require('../services/DownloadService');
const { HTTP_STATUS, MENSAJES_ERROR } = require('../constants');

// Configure upload storage for torrents
// Usar disco externo montado en /media/psych/flix
const uploadDir = '/media/psych/flix/torrents';
fs.ensureDirSync(uploadDir);

const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, uploadDir);
    },
    filename: function (req, file, cb) {
        // Keep original name but prepend timestamp to avoid collisions
        cb(null, Date.now() + '-' + file.originalname);
    }
});

const upload = multer({
    storage: storage,
    fileFilter: (req, file, cb) => {
        if (path.extname(file.originalname).toLowerCase() === '.torrent') {
            cb(null, true);
        } else {
            cb(new Error('Only .torrent files are allowed'));
        }
    }
});

// Add new download (supports JSON body or multipart/form-data)
router.post('/', upload.single('torrentFile'), async (req, res) => {
    try {
        console.log('[Downloads] POST / request received');
        console.log('[Downloads] Headers:', req.headers['content-type']);
        console.log('[Downloads] Body:', req.body);
        console.log('[Downloads] File:', req.file);

        let { input, type, destination } = req.body;

        // Use uploaded file path if available
        if (req.file) {
            console.log('[Downloads] Processing uploaded file:', req.file.path);
            input = req.file.path;
            type = 'torrent'; // Force type if file is uploaded
        }

        if (!input || !type) {
            console.error('[Downloads] Missing input or type');
            // Clean up file if validation fails
            if (req.file) fs.remove(req.file.path).catch(console.error);
            return res.status(HTTP_STATUS.BAD_REQUEST).json({ message: 'URL/Torrent content (or file) and type are required' });
        }

        console.log(`[Downloads] Adding download: Type=${type}, Input=${input}`);
        const downloadId = await DownloadService.addDownload(input, type, destination);
        console.log('[Downloads] Download added successfully:', downloadId);
        res.json({ message: 'Download started', downloadId });
    } catch (error) {
        console.error('[Downloads] Error processing request:', error);
        if (req.file) fs.remove(req.file.path).catch(console.error); // Clean up on error
        res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ message: error.message || MENSAJES_ERROR.GENERAL.ERROR_SERVIDOR });
    }
});

// Get all downloads
router.get('/', async (req, res) => {
    try {
        const downloads = await DownloadService.getAllDownloads();
        res.json(downloads);
    } catch (error) {
        res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ message: MENSAJES_ERROR.GENERAL.ERROR_SERVIDOR });
    }
});

// Pause download
router.post('/:id/pause', async (req, res) => {
    try {
        await DownloadService.pauseDownload(req.params.id);
        res.json({ message: 'Download paused' });
    } catch (error) {
        res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ message: error.message });
    }
});

// Resume download
router.post('/:id/resume', async (req, res) => {
    try {
        await DownloadService.resumeDownload(req.params.id);
        res.json({ message: 'Download resumed' });
    } catch (error) {
        res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ message: error.message });
    }
});

// Remove download
router.delete('/:id', async (req, res) => {
    try {
        await DownloadService.removeDownload(req.params.id);
        res.json({ message: 'Download removed' });
    } catch (error) {
        res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ message: error.message });
    }
});

module.exports = router;
