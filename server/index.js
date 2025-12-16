const express = require('express');
const cors = require('cors');
const path = require('path');
const dotenv = require('dotenv');
const fs = require('fs');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;
const MEDIA_DIR = process.env.MEDIA_PATH || path.join(__dirname, 'media'); // Default to local media folder if not set

// Middleware
app.use(cors());
app.use(express.json());

const sequelize = require('./config/database');
const User = require('./models/User');
const Video = require('./models/Video');
const RefreshToken = require('./models/RefreshToken');

// Sync Database
sequelize.sync().then(async () => {
    console.log('Database synced');
    // Create default admin if not exists
    const admin = await User.findOne({ where: { username: 'admin' } });
    if (!admin) {
        await User.create({ username: 'admin', password: process.env.NEW_ADMIN_PASSWORD });
        console.log('Admin user created');
    }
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

// Helper to scan directory and add videos to DB (Optional, as we scan on demand now)
// We keep it if needed, or rely on file browser.
// Keeping it simple: File Browser is the main way now.

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`Network access: http://0.0.0.0:${PORT}`);
});
