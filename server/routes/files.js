const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const jwt = require('jsonwebtoken');
const Video = require('../models/Video');

const MEDIA_DIR = process.env.MEDIA_PATH || path.join(__dirname, '../media');

// Ensure media dir exists
if (!fs.existsSync(MEDIA_DIR)) {
    fs.mkdirSync(MEDIA_DIR, { recursive: true });
}

// Auth Middleware (Reused logic, better to extract to middleware/auth.js)
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.sendStatus(401);

    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
        if (err) return res.sendStatus(403);
        req.user = user;
        next();
    });
};

router.use(authenticateToken);

// Configure Multer
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        // Determine destination folder
        let dest = MEDIA_DIR;
        if (req.query.path) {
            // Prevent directory traversal
            const safePath = path.normalize(req.query.path).replace(/^(\.\.[\/\\])+/, '');
            dest = path.join(MEDIA_DIR, safePath);
        }

        if (!fs.existsSync(dest)) {
            // fs.mkdirSync(dest, { recursive: true }); // Optional: auto-create? Better to error if not exists.
            return cb(new Error('Directory does not exist'));
        }
        cb(null, dest);
    },
    filename: function (req, file, cb) {
        // Keep original name but prevent overwrites or unsafe chars?
        // For simplicity, keep original.
        cb(null, file.originalname);
    }
});

const upload = multer({ storage: storage });

// List Files/Folders
router.get('/', (req, res) => {
    try {
        const reqPath = req.query.path || '';
        // Security check
        if (reqPath.includes('..')) return res.status(400).json({ message: 'Invalid path' });

        const fullPath = path.join(MEDIA_DIR, reqPath);

        if (!fs.existsSync(fullPath)) return res.status(404).json({ message: 'Path not found' });

        const items = fs.readdirSync(fullPath, { withFileTypes: true });

        const responseData = items.map(item => {
            return {
                name: item.name,
                isDirectory: item.isDirectory(),
                path: path.join(reqPath, item.name)
            };
        });

        res.json(responseData);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Server error' });
    }
});

// Create Folder
router.post('/folder', (req, res) => {
    try {
        const { name, parentPath } = req.body;
        if (!name) return res.status(400).json({ message: 'Folder name required' });

        const safeParent = (parentPath || '').replace(/\.\./g, '');
        const targetPath = path.join(MEDIA_DIR, safeParent, name);

        if (fs.existsSync(targetPath)) return res.status(400).json({ message: 'Folder already exists' });

        fs.mkdirSync(targetPath);
        res.json({ message: 'Folder created', path: path.join(safeParent, name) });
    } catch (err) {
        res.status(500).json({ message: 'Error creating folder' });
    }
});

// Upload File
router.post('/upload', upload.single('file'), async (req, res) => {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });

    // If it's a video, maybe add to DB?
    // For now, we rely on the implementation where listing just reads FS or syncs.
    // If we want instant sync:
    const ext = path.extname(req.file.filename).toLowerCase();
    if (['.mp4', '.mkv', '.avi', '.mov', '.webm'].includes(ext)) {
        try {
            // Basic DB Sync entry
            await Video.findOrCreate({
                where: { name: req.file.filename }, // Note: unique constraint might fail if diff folder same name. Model needs update if we support folders fully in DB.
                defaults: {
                    path: req.file.path,
                    size: req.file.size
                }
            });
        } catch (e) {
            console.error('DB Sync optional error:', e);
        }
    }

    res.json({ message: 'File uploaded successfully' });
});

// Bulk Delete
router.post('/delete', async (req, res) => {
    // Expected body: { files: [{ path, name }] }
    // We expect absolute paths or relative?
    // Frontend sends relative path context + name.

    const { files } = req.body;
    if (!files || !Array.isArray(files)) return res.status(400).json({ message: 'Invalid list' });

    let deletedCount = 0;

    try {
        for (const file of files) {
            // Security check: path traversal
            if (file.name.includes('..') || (file.path && file.path.includes('..'))) {
                continue; // Skip unsafe
            }

            const targetPath = path.join(MEDIA_DIR, file.path || '', file.name);

            if (fs.existsSync(targetPath)) {
                // Determine if directory or file
                // fs.rmSync works for both with recursive: true
                fs.rmSync(targetPath, { recursive: true, force: true });

                // Also clean up DB if it's a video file?
                // Ideally yes.
                await Video.destroy({ where: { path: targetPath } }); // might fail if path formatting differs, but worth a try

                deletedCount++;
            }
        }
        res.json({ message: `Deleted ${deletedCount} items` });
    } catch (e) {
        console.error(e);
        res.status(500).json({ message: 'Error deleting files' });
    }
});

module.exports = router;
