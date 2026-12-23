import {
    COMMAND_DEFINITIONS,
    extractInteractionOptions,
    runSlashCommand,
    verifyDiscordSignature,
} from './lib/trackerCore.mjs';

async function sendFollowupPatch(interaction, payload) {
    const url = `https://discord.com/api/v10/webhooks/${encodeURIComponent(
        interaction.application_id
    )}/${encodeURIComponent(interaction.token)}/messages/@original`;

    const res = await fetch(url, {
        method: 'PATCH',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
    });

    if (!res.ok) {
        const errText = await res.text().catch(() => '');
        console.error(`Discord followup PATCH failed (${res.status}): ${errText}`);
    }
}

async function handleDeferredCommand(interaction, env) {
    const commandName = interaction && interaction.data ? interaction.data.name : '';
    const optionsMap = extractInteractionOptions(interaction);

    try {
        const result = await runSlashCommand(commandName, optionsMap, env);
        await sendFollowupPatch(interaction, result);
    } catch (error) {
        console.error(`Error running /${commandName}:`, error);
        await sendFollowupPatch(interaction, {
            content: 'An error occurred while fetching data from the tracker API.',
        });
    }
}

export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);

        if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
            return Response.json({
                status: 'ok',
                runtime: 'cloudflare-worker',
                publicKeyConfigured: Boolean(env && env.DISCORD_PUBLIC_KEY),
                commands: COMMAND_DEFINITIONS.map((c) => c.name),
            });
        }

        if (
            request.method === 'POST' &&
            (url.pathname === '/' || url.pathname === '/interactions')
        ) {
            const publicKey = env && env.DISCORD_PUBLIC_KEY;
            if (!publicKey) {
                return Response.json(
                    { error: 'DISCORD_PUBLIC_KEY secret is not configured.' },
                    { status: 500 }
                );
            }

            const signature = request.headers.get('X-Signature-Ed25519');
            const timestamp = request.headers.get('X-Signature-Timestamp');
            const rawBody = await request.text();

            const valid = await verifyDiscordSignature(rawBody, signature, timestamp, publicKey);
            if (!valid) {
                return new Response('Invalid request signature', { status: 401 });
            }

            let interaction;
            try {
                interaction = JSON.parse(rawBody);
            } catch {
                return new Response('Invalid JSON body', { status: 400 });
            }

            // Type 1: Discord PING
            if (interaction.type === 1) {
                return Response.json({ type: 1 });
            }

            // Type 2: Slash command -> defer immediately (<3s), compute in ctx.waitUntil
            if (interaction.type === 2) {
                const promise = handleDeferredCommand(interaction, env);
                if (ctx && typeof ctx.waitUntil === 'function') {
                    ctx.waitUntil(promise);
                } else {
                    await promise;
                }
                return Response.json({ type: 5 });
            }

            return Response.json({ error: 'Unsupported interaction type' }, { status: 400 });
        }

        return new Response('Not found', { status: 404 });
    },
};
