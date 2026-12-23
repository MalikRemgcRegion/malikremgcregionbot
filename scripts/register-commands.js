const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { REST, Routes } = require('discord.js');
const { COMMAND_DEFINITIONS } = require('../lib/trackerCore.mjs');

const token =
    process.env.DISCORD_TOKEN ||
    (process.env.NODE_ENV === 'production' ? process.env.TOKEN_PROD : process.env.TOKEN_DEV) ||
    process.env.TOKEN_PROD ||
    process.env.TOKEN_DEV;

const applicationId = process.env.DISCORD_APPLICATION_ID;

if (!token) {
    console.error('Missing bot token. Set DISCORD_TOKEN, TOKEN_DEV, or TOKEN_PROD.');
    process.exit(1);
}

if (!applicationId) {
    console.error('Missing DISCORD_APPLICATION_ID. Find it in Discord Developer Portal -> General Information.');
    process.exit(1);
}

const body = COMMAND_DEFINITIONS.map(({ name, description, options }) => ({
    name,
    description,
    options,
}));

const rest = new REST({ version: '10' }).setToken(token);

rest.put(Routes.applicationCommands(applicationId), { body })
    .then(() => {
        console.log(`Registered ${body.length} global slash commands: ${body.map((c) => '/' + c.name).join(', ')}`);
    })
    .catch((err) => {
        console.error('Failed to register commands:', err);
        process.exit(1);
    });
