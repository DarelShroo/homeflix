const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const User = require('../models/User');
const RefreshToken = require('../models/RefreshToken');
const { v4: uuidv4 } = require('uuid');

const SECRET_KEY = process.env.JWT_SECRET;
const REFRESH_SECRET_KEY = process.env.REFRESH_SECRET;

// Token Helpers
const generateAccessToken = (user) => {
    return jwt.sign({ id: user.id, username: user.username }, SECRET_KEY, { expiresIn: '7d' }); // Long lived for home use
};

const createRefreshToken = async (user) => {
    const expiredAt = new Date();
    expiredAt.setSeconds(expiredAt.getSeconds() + 86400 * 7); // 7 days

    const _token = uuidv4();

    // Remove old tokens? For single session per user:
    await RefreshToken.destroy({ where: { userId: user.id } });

    const refreshToken = await RefreshToken.create({
        token: _token,
        userId: user.id,
        expiryDate: expiredAt.getTime(),
    });

    return refreshToken.token;
};

// Register
// Register - DISABLED
// router.post('/register', async (req, res) => {
//     const { username, password } = req.body;
//     try {
//         const existing = await User.findOne({ where: { username } });
//         if (existing) return res.status(400).json({ message: 'User already exists' });
//
//         await User.create({ username, password });
//         res.status(201).json({ message: 'User created' });
//     } catch (err) {
//         res.status(500).json({ message: 'Error registering user' });
//     }
// });

// Login
router.post('/login', async (req, res) => {
    const { username, password } = req.body;

    try {
        const user = await User.findOne({ where: { username } });

        if (user) {
            const validPassword = await bcrypt.compare(password, user.password);
            if (!validPassword) {
                return res.status(401).json({ message: 'Invalid credentials' });
            }

            const accessToken = generateAccessToken(user);
            const refreshToken = await createRefreshToken(user);

            res.json({
                accessToken,
                refreshToken,
                user: { id: user.id, username: user.username }
            });
        } else {
            res.status(401).json({ message: 'Invalid credentials' });
        }
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Server error' });
    }
});

// Refresh Token
router.post('/refresh', async (req, res) => {
    const requestToken = req.body.refreshToken;

    if (!requestToken) {
        return res.status(403).json({ message: 'Refresh token is required' });
    }

    try {
        const refreshToken = await RefreshToken.findOne({ where: { token: requestToken } });

        if (!refreshToken) {
            return res.status(403).json({ message: 'Refresh token is not in database!' });
        }

        if (refreshToken.expiryDate < new Date()) {
            await RefreshToken.destroy({ where: { id: refreshToken.id } });
            return res.status(403).json({ message: 'Refresh token was expired. Please make a new signin request' });
        }

        const user = await User.findByPk(refreshToken.userId);
        const newAccessToken = generateAccessToken(user);

        res.json({
            accessToken: newAccessToken,
            refreshToken: refreshToken.token,
        });
    } catch (err) {
        console.log(err);
        res.status(500).json({ message: 'Internal Server Error' });
    }
});

// Logout (Revoke)
router.post('/logout', async (req, res) => {
    try {
        // Optional: delete by refresh token if sent, or delete all for user if user id known
        // Simplest: require refresh token to revoke it
        const { refreshToken } = req.body;
        if (refreshToken) {
            await RefreshToken.destroy({ where: { token: refreshToken } });
        }
        res.status(200).send({ message: "Logged out successfully" });
    } catch (err) {
        res.status(500).send({ message: err.message });
    }
});

module.exports = router;
