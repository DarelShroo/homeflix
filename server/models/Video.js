const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Video = sequelize.define('Video', {
    name: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true
    },
    path: {
        type: DataTypes.STRING,
        allowNull: false
    },
    size: {
        type: DataTypes.INTEGER,
        allowNull: true
    }
});

module.exports = Video;
