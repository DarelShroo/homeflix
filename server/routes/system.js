const express = require('express');
const router = express.Router();
const path = require('path');
const jwt = require('jsonwebtoken');

const { MEDIA_PATHS } = require('../config/paths');

// Config endpoint
router.get('/config', (req, res) => {
    // Return safe info
    res.json({
        mediaPaths: MEDIA_PATHS.map(mp => ({
            name: mp.name,
            path: mp.path
        }))
    });
});

module.exports = router;
