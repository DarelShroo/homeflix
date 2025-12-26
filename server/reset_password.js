const User = require('./models/User');
const bcrypt = require('bcrypt');
const sequelize = require('./config/database');

async function resetPassword() {
    try {
        await sequelize.authenticate();
        console.log('Connection established successfully.');

        const user = await User.findOne({ where: { username: 'darel' } });
        if (user) {
            console.log('User found. Updating password...');
            // The User model has a beforeUpdate hook that hashes the password!
            // Do NOT hash it here, otherwise it gets hashed twice.
            user.password = process.env.NEW_ADMIN_PASSWORD;
            await user.save();
            console.log('Password updated successfully for darel');
        } else {
            console.log('User darel not found! Creating...');
            await User.create({ username: 'darel', password: process.env.NEW_ADMIN_PASSWORD });
            console.log('User darel created');
        }
    } catch (error) {
        console.error('Unable to connect to the database:', error);
    } finally {
        await sequelize.close();
    }
}

resetPassword();
