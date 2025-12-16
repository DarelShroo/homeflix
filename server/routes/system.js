const express = require('express');
const router = express.Router();
const path = require('path');
const jwt = require('jsonwebtoken');

const MEDIA_DIR = process.env.MEDIA_PATH || path.join(__dirname, '../media');

// Config endpoint
router.get('/config', (req, res) => {
    // Return safe info
    res.json({
        mediaPath: path.resolve(MEDIA_DIR)
    });
});

module.exports = router;
