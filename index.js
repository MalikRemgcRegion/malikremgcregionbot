const http = require('http');
const { Client, GatewayIntentBits, Partials, REST, Routes } = require('discord.js');
const fs = require('fs');
const path = require('path');

require('dotenv').config({
    path: path.join(__dirname, '.env'),
});

const client = new Client({
    intents: [GatewayIntentBits.Guilds],
    partials: [Partials.Channel],
});

const commandsDir = path.join(__dirname, 'commands');
const commands = fs
    .readdirSync(commandsDir)
    .filter((file) => file.endsWith('.js'))
    .map((file) => {
        const commandModule = require(path.join(commandsDir, file));
        return {
            name: file.split('.')[0],
            description: commandModule.description,
            init: commandModule.init,
            options: commandModule.options,
        };
    });

let token;
const replit = Boolean(process.env['TOKEN_DEV']);

if (replit) {
    token = process.env['TOKEN_DEV'];
    console.log('Running with TOKEN_DEV');
} else {
    token = process.env.NODE_ENV === 'development'
        ? process.env.TOKEN_DEV
        : process.env.TOKEN_PROD;
}

let botStatus = token ? 'connecting' : 'token_missing';
let botError = null;

client.once('ready', () => {
    botStatus = 'ready';
    botError = null;
    console.log('Bot Ready!');

    const rest = new REST({ version: '10' }).setToken(token);
    const commandPayload = commands.map(({ name, description, options }) => ({
        name,
        description,
        options,
    }));

    rest.put(Routes.applicationCommands(client.application.id), {
        body: commandPayload,
    })
        .then(() => {
            console.log('Commands registered!');
        })
        .catch((err) => {
            console.error('Failed to register commands:', err);
        });
});

client.on('interactionCreate', async (interaction) => {
    if (!interaction.isCommand()) return;
    const { commandName } = interaction;
    const selectedCommand = commands.find((c) => commandName === c.name);
    if (selectedCommand) {
        await selectedCommand.init(interaction, client);
    }
});

client.on('error', (err) => {
    botStatus = 'error';
    botError = err.message;
    console.error('Discord client error:', err);
});

if (!token) {
    console.warn('Discord token not found. Set TOKEN_DEV or TOKEN_PROD to connect the bot.');
} else {
    client.login(token).catch((err) => {
        botStatus = 'error';
        botError = err.message;
        console.error('Discord login failed:', err.message);
    });
}

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const escapeHtml = (str) =>
    String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

const server = http.createServer((req, res) => {
    const reqUrl = req.url ? req.url.split('?')[0] : '/';

    if (reqUrl === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(
            JSON.stringify({
                status: 'ok',
                botStatus,
                botUser: client.user ? client.user.tag : null,
                tokenConfigured: Boolean(token),
                error: botError,
                commands: commands.map((c) => c.name),
            })
        );
        return;
    }

    const commandItems = commands
        .map(
            (c) =>
                `<li><code>/${escapeHtml(c.name)}</code> — ${escapeHtml(c.description)}</li>`
        )
        .join('');

    const statusLabel =
        botStatus === 'ready'
            ? `Connected as ${escapeHtml(client.user ? client.user.tag : 'Discord Bot')}`
            : botStatus === 'token_missing'
                ? 'Waiting for Discord token (set TOKEN_DEV or TOKEN_PROD in environment)'
                : botStatus === 'connecting'
                    ? 'Connecting to Discord...'
                    : `Error: ${escapeHtml(botError || 'Connection failed')}`;

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>malikremgcregionbot</title>
</head>
<body>
  <main>
    <h1>malikremgcregionbot</h1>
    <p><strong>Bot Status:</strong> ${statusLabel}</p>
    <h2>Slash Commands (${commands.length})</h2>
    <ul>${commandItems}</ul>
  </main>
</body>
</html>`);
});

server.listen(PORT, HOST, () => {
    console.log(`HTTP server listening on http://${HOST}:${PORT}`);
});
