const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');
const User = require('./User');

const PlaybackProgress = sequelize.define('PlaybackProgress', {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },
    userId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
            model: User,
            key: 'id'
        }
    },
    itemPath: {
        type: DataTypes.STRING,
        allowNull: false
        // Unique index should be combination of userId + itemPath
    },
    timestamp: {
        type: DataTypes.FLOAT,
        defaultValue: 0
    },
    totalDuration: {
        type: DataTypes.FLOAT,
        defaultValue: 0
    }
}, {
    indexes: [
        {
            unique: true,
            fields: ['userId', 'itemPath']
        }
    ]
});

// Associations
User.hasMany(PlaybackProgress, { foreignKey: 'userId' });
PlaybackProgress.belongsTo(User, { foreignKey: 'userId' });

module.exports = PlaybackProgress;
