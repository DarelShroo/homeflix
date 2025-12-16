const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');
const User = require('./User');

const RefreshToken = sequelize.define('RefreshToken', {
    token: {
        type: DataTypes.STRING,
        allowNull: false
    },
    expiryDate: {
        type: DataTypes.DATE,
        allowNull: false
    }
});

RefreshToken.belongsTo(User, { foreignKey: 'userId', targetKey: 'id' });
User.hasOne(RefreshToken, { foreignKey: 'userId', targetKey: 'id' });

module.exports = RefreshToken;
