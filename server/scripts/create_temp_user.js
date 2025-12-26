#!/usr/bin/env node
const bcrypt = require('bcrypt');
const { Sequelize } = require('sequelize');
const path = require('path');

// Initialize database connection
const sequelize = new Sequelize({
    dialect: 'sqlite',
    storage: path.join(__dirname, '../database.sqlite'),
    logging: false
});

// Define User model inline
const User = sequelize.define('User', {
    username: {
        type: Sequelize.STRING,
        unique: true,
        allowNull: false
    },
    password: {
        type: Sequelize.STRING,
        allowNull: false
    }
}, {
    hooks: {
        beforeCreate: async (user) => {
            if (user.password) {
                const salt = await bcrypt.genSalt(10);
                user.password = await bcrypt.hash(user.password, salt);
            }
        }
    }
});

async function createTempUser() {
    try {
        await sequelize.sync();

        // Check if user already exists
        const existing = await User.findOne({ where: { username: 'a' } });

        if (existing) {
            console.log('✓ User "a" already exists');
            process.exit(0);
        }

        // Create user with password 'b'
        await User.create({
            username: 'a',
            password: 'b'
        });

        console.log('✓ Temporary user created successfully');
        console.log('  Username: a');
        console.log('  Password: b');

        process.exit(0);
    } catch (error) {
        console.error('✗ Error creating user:', error.message);
        process.exit(1);
    }
}

createTempUser();
