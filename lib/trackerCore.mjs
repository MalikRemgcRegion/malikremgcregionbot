const DEFAULT_API_BASE = 'https://malikremgcregion.github.io';
const CACHE_TTL_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15000;

export const GROUP_LABELS = {
    club7000: 'Club 7000',
    gamescollectors: 'GamesCollectors',
    remgc: 'RemGC',
    remgcn: 'RemGCN',
    steamdb1000: 'SteamDB 1000',
};

const PROFILE_OPTIONS = [
    {
        name: 'vanityurl',
        description: 'Steam vanity URL, profile name, or search query',
        required: false,
        type: 3, // ApplicationCommandOptionType.String
    },
    {
        name: 'steamid',
        description: '17-digit SteamID64',
        required: false,
        type: 3,
    },
];

export const COMMAND_DEFINITIONS = [
    {
        name: 'club7000',
        group: 'club7000',
        description: 'Get Club 7000 profile data.',
        options: PROFILE_OPTIONS,
    },
    {
        name: 'gamescollectors',
        group: 'gamescollectors',
        description: 'Get GamesCollectors profile data.',
        options: PROFILE_OPTIONS,
    },
    {
        name: 'remgc',
        group: 'remgc',
        description: 'Get RemGC profile data.',
        options: PROFILE_OPTIONS,
    },
    {
        name: 'remgcn',
        group: 'remgcn',
        description: 'Get RemGCN profile data.',
        options: PROFILE_OPTIONS,
    },
    {
        name: 'steamdb1000',
        group: 'steamdb1000',
        description: 'Get SteamDB 1000 profile data.',
        options: PROFILE_OPTIONS,
    },
    {
        name: 'profile',
        group: null,
        description: 'Get profile data across all tracked groups.',
        options: PROFILE_OPTIONS,
    },
    {
        name: 'summary',
        group: null,
        description: 'Get live tracker summary stats and group breakdown.',
        options: [],
    },
];

const cache = new Map();

export function getApiBase(env) {
    const raw =
        (env && env.TRACKER_API_BASE) ||
        (typeof process !== 'undefined' && process.env && process.env.TRACKER_API_BASE) ||
        DEFAULT_API_BASE;
    return String(raw).replace(/\/+$/, '');
}

async function fetchJson(url) {
    const fetchInit = {
        headers: {
            Accept: 'application/json',
            'User-Agent': 'malikremgcregionbot/2.0',
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    };

    // Enable Cloudflare edge caching when running inside a Cloudflare Worker
    if (typeof caches !== 'undefined') {
        fetchInit.cf = { cacheTtl: 300, cacheEverything: true };
    }

    const res = await fetch(url, fetchInit);
    if (!res.ok) {
        throw new Error(`HTTP ${res.status} fetching ${url}`);
    }
    return res.json();
}

async function fetchCached(key, path, env) {
    const now = Date.now();
    const entry = cache.get(key);
    if (entry && entry.expiresAt > now) {
        return entry.data;
    }

    if (entry && entry.promise) {
        return entry.promise;
    }

    const url = `${getApiBase(env)}/${path.replace(/^\/+/, '')}`;
    const promise = fetchJson(url)
        .then((data) => {
            cache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
            return data;
        })
        .catch((err) => {
            if (entry && entry.data) {
                cache.set(key, { data: entry.data, expiresAt: Date.now() + 30 * 1000 });
                return entry.data;
            }
            cache.delete(key);
            throw err;
        });

    cache.set(key, { data: entry ? entry.data : null, expiresAt: 0, promise });
    return promise;
}

export async function getAccountsData(env) {
    return fetchCached('accounts', 'api/accounts.json', env);
}

export async function getSummaryData(env) {
    return fetchCached('summary', 'api/summary.json', env);
}

export async function getRegionsData(env) {
    return fetchCached('regions', 'api/regions.json', env);
}

export async function getActivityData(env) {
    return fetchCached('activity', 'api/activity.json', env);
}

export function isValidSteamID(value) {
    return typeof value === 'string' && /^\d{15,20}$/.test(value.trim());
}

export function extractSteamLookup(value) {
    const trimmed = String(value || '').trim();
    const profileMatch = trimmed.match(/steamcommunity\.com\/profiles\/(\d{15,20})/i);
    if (profileMatch) return { steamid: profileMatch[1], text: '' };
    const vanityMatch = trimmed.match(/steamcommunity\.com\/id\/([^/?#]+)/i);
    if (vanityMatch) return { steamid: null, text: vanityMatch[1] };
    return { steamid: isValidSteamID(trimmed) ? trimmed : null, text: trimmed };
}

export async function findAccount({ group, steamid, vanityurl, query, env }) {
    const accountsPayload = await getAccountsData(env);
    const accounts = Array.isArray(accountsPayload.accounts) ? accountsPayload.accounts : [];

    let candidateId = steamid ? steamid.trim() : null;
    let rawLookup = (vanityurl || query || '').trim();

    if (!candidateId && rawLookup) {
        const extracted = extractSteamLookup(rawLookup);
        candidateId = extracted.steamid;
        rawLookup = extracted.text;
    }

    let account = null;

    if (candidateId) {
        account = accounts.find((a) => String(a.id) === candidateId) || null;
    } else if (rawLookup) {
        const needle = rawLookup.toLowerCase();
        account =
            accounts.find((a) => String(a.profile_url || '').toLowerCase() === needle) ||
            accounts.find((a) => String(a.persona_name || '').toLowerCase() === needle) ||
            accounts.find(
                (a) =>
                    String(a.profile_url || '').toLowerCase().includes(needle) ||
                    String(a.persona_name || '').toLowerCase().includes(needle)
            ) ||
            null;
    }

    if (!account) {
        return { account: null, inGroup: false, meta: accountsPayload };
    }

    const inGroup = !group || (Array.isArray(account.groups) && account.groups.includes(group));
    return { account, inGroup, meta: accountsPayload };
}

function formatUnixDate(ts) {
    const n = Number(ts);
    if (!n) return '?';
    const d = new Date(n * 1000);
    if (Number.isNaN(d.getTime())) return '?';
    return d.toISOString().split('T')[0];
}

function buildChartUrl(account) {
    const regions = Array.isArray(account.regions) ? account.regions : [];
    const timestamps = Array.isArray(account.timestamps) ? account.timestamps : [];
    const gameCounts = Array.isArray(account.game_counts) ? account.game_counts : [];

    if (regions.length === 0 || gameCounts.length === 0) {
        return null;
    }

    const labels = regions.map((region, idx) =>
        timestamps[idx] ? `${region} (${formatUnixDate(timestamps[idx])})` : region
    );

    const chartConfig = {
        type: 'line',
        data: {
            labels,
            datasets: [
                {
                    label: 'App Count',
                    data: gameCounts,
                    backgroundColor: 'rgba(56, 189, 248, 0.25)',
                    borderColor: 'rgb(56, 189, 248)',
                    borderWidth: 2,
                    fill: true,
                    tension: 0.25,
                },
            ],
        },
        options: {
            plugins: {
                legend: { display: true },
            },
        },
    };

    return `https://quickchart.io/chart?c=${encodeURIComponent(JSON.stringify(chartConfig))}`;
}

function parseColor(hex) {
    if (typeof hex !== 'string') return 0x38bdf8;
    const cleaned = hex.replace('#', '');
    const parsed = Number.parseInt(cleaned, 16);
    return Number.isNaN(parsed) ? 0x38bdf8 : parsed;
}

function formatTimeline(account) {
    const regions = Array.isArray(account.regions) ? account.regions : [];
    const timestamps = Array.isArray(account.timestamps) ? account.timestamps : [];
    const gameCounts = Array.isArray(account.game_counts) ? account.game_counts : [];

    if (regions.length === 0) return 'No region snapshots recorded';

    const lines = regions.map((region, i) => {
        const date = timestamps[i] ? formatUnixDate(timestamps[i]) : 'unknown';
        const apps =
            typeof gameCounts[i] === 'number' ? ` (${gameCounts[i].toLocaleString()} apps)` : '';
        return `• **${region}** — ${date}${apps}`;
    });

    const recent = lines.slice(-10);
    let text = recent.join('\n');
    if (lines.length > 10) {
        text = `_(showing latest 10 of ${lines.length})_\n${text}`;
    }
    return text.slice(0, 1020);
}

export function buildProfileEmbedJson(account, groupKey, env) {
    const base = getApiBase(env);
    const title = account.persona_name || account.profile_url || account.id;
    const appsOwned = account.owned_games_count ?? account.game_count ?? 0;
    const groupsText =
        Array.isArray(account.groups) && account.groups.length > 0
            ? account.groups.map((g) => GROUP_LABELS[g] || g).join(', ')
            : 'None';

    const embed = {
        title: String(title).slice(0, 256),
        url: `${base}/profile.html?id=${encodeURIComponent(account.id)}`,
        color: parseColor(account.behaviour && account.behaviour.color),
        fields: [
            { name: 'SteamID64', value: `\`${account.id}\``, inline: true },
            { name: 'Current Region', value: account.current_region || 'Unknown', inline: true },
            { name: 'Apps Owned', value: Number(appsOwned).toLocaleString(), inline: true },
            {
                name: 'Region Changes',
                value: String(account.region_changes ?? (account.regions ? account.regions.length : 0)),
                inline: true,
            },
            {
                name: 'Behaviour',
                value:
                    (account.behaviour && (account.behaviour.shortLabel || account.behaviour.label)) ||
                    'Unknown',
                inline: true,
            },
            {
                name: 'Account Status',
                value: (account.lock_status && account.lock_status.label) || 'Unlocked',
                inline: true,
            },
            {
                name: 'Ladder Rank',
                value: account.ladder_rank ? `#${Number(account.ladder_rank).toLocaleString()}` : 'N/A',
                inline: true,
            },
            { name: 'Groups', value: groupsText, inline: true },
            { name: 'Region History', value: formatTimeline(account), inline: false },
        ],
        footer: {
            text: `${
                groupKey ? `${GROUP_LABELS[groupKey] || groupKey} • ` : ''
            }malikremgcregion.github.io`,
        },
    };

    if (account.avatar_url) {
        embed.thumbnail = { url: account.avatar_url };
    }

    if (account.last_updated) {
        embed.timestamp = new Date(Number(account.last_updated) * 1000).toISOString();
    }

    const chartUrl = buildChartUrl(account);
    if (chartUrl) {
        embed.image = { url: chartUrl };
    }

    return embed;
}

export function buildSummaryEmbedJson(summary, env) {
    const base = getApiBase(env);
    const groupLines = Array.isArray(summary.group_stats)
        ? summary.group_stats
              .map(
                  (g) =>
                      `• **${g.label}**: ${Number(g.count || 0).toLocaleString()} accounts (median ${Number(
                          g.median_games || 0
                      ).toLocaleString()} apps, ${g.multi_region_pct}% multi-region)`
              )
              .join('\n')
        : 'Unavailable';

    const topRegions = Array.isArray(summary.top_regions)
        ? summary.top_regions
              .slice(0, 8)
              .map((r) => `**${r.code}**: ${Number(r.count || 0).toLocaleString()}`)
              .join(' · ')
        : 'Unavailable';

    const embed = {
        title: 'MalikRemgcRegion Tracker Summary',
        url: base,
        color: 0x38bdf8,
        fields: [
            {
                name: 'Total Accounts',
                value: Number(summary.total_accounts || 0).toLocaleString(),
                inline: true,
            },
            {
                name: 'Multi-Region',
                value: Number(summary.multi_region_accounts || 0).toLocaleString(),
                inline: true,
            },
            {
                name: 'Confirmed Hoppers',
                value: Number(summary.confirmed_hoppers || 0).toLocaleString(),
                inline: true,
            },
            {
                name: 'Warnings',
                value: Number(summary.warning_accounts || 0).toLocaleString(),
                inline: true,
            },
            {
                name: 'Locked Accounts',
                value: Number(summary.locked_accounts || 0).toLocaleString(),
                inline: true,
            },
            {
                name: 'Distinct Regions',
                value: Number(summary.distinct_regions || 0).toLocaleString(),
                inline: true,
            },
            { name: 'Groups', value: groupLines.slice(0, 1024), inline: false },
            { name: 'Top Regions', value: topRegions.slice(0, 1024), inline: false },
        ],
        footer: { text: 'malikremgcregion.github.io/api/summary.json' },
    };

    if (summary.last_refresh_at) {
        embed.timestamp = new Date(summary.last_refresh_at).toISOString();
    }

    return embed;
}

export async function runSlashCommand(commandName, optionsMap, env) {
    if (commandName === 'summary') {
        const summary = await getSummaryData(env);
        return { embeds: [buildSummaryEmbedJson(summary, env)] };
    }

    const def = COMMAND_DEFINITIONS.find((c) => c.name === commandName);
    if (!def) {
        return { content: `Unknown command: ${commandName}` };
    }

    const vanityurl = optionsMap.vanityurl || null;
    const steamid = optionsMap.steamid || null;

    if (!vanityurl && !steamid) {
        return { content: "Please provide either 'vanityurl' or 'steamid'." };
    }

    if (steamid && !isValidSteamID(steamid)) {
        return {
            content: 'Invalid SteamID64 format. Please provide a valid numeric Steam ID.',
        };
    }

    const { account, inGroup } = await findAccount({
        group: def.group,
        vanityurl,
        steamid,
        env,
    });

    if (!account) {
        return { content: 'User data not found in the tracker API.' };
    }

    if (!inGroup) {
        const actualGroups =
            Array.isArray(account.groups) && account.groups.length > 0
                ? account.groups.map((g) => GROUP_LABELS[g] || g).join(', ')
                : 'none';
        return {
            content: `Account \`${account.id}\` (${account.persona_name || account.id}) is not in **${
                GROUP_LABELS[def.group] || def.group
            }** (tracked under: ${actualGroups}). Try \`/profile\` to view it.`,
        };
    }

    return { embeds: [buildProfileEmbedJson(account, def.group, env)] };
}

function hexToUint8Array(hex) {
    if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
        return null;
    }
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < hex.length; i += 2) {
        bytes[i / 2] = Number.parseInt(hex.slice(i, i + 2), 16);
    }
    return bytes;
}

export async function verifyDiscordSignature(rawBody, signatureHex, timestamp, publicKeyHex) {
    if (!rawBody || !signatureHex || !timestamp || !publicKeyHex) {
        return false;
    }

    const sigBytes = hexToUint8Array(signatureHex);
    const keyBytes = hexToUint8Array(publicKeyHex);
    if (!sigBytes || !keyBytes || keyBytes.length !== 32 || sigBytes.length !== 64) {
        return false;
    }

    try {
        const cryptoKey = await crypto.subtle.importKey(
            'raw',
            keyBytes,
            { name: 'Ed25519' },
            false,
            ['verify']
        );
        const messageBytes = new TextEncoder().encode(timestamp + rawBody);
        return await crypto.subtle.verify('Ed25519', cryptoKey, sigBytes, messageBytes);
    } catch {
        return false;
    }
}

export function extractInteractionOptions(interaction) {
    const map = {};
    const list =
        interaction && interaction.data && Array.isArray(interaction.data.options)
            ? interaction.data.options
            : [];
    for (const opt of list) {
        if (opt && opt.name && opt.value !== undefined) {
            map[opt.name] = String(opt.value);
        }
    }
    return map;
}
