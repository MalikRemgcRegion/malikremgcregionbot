const { ApplicationCommandOptionType, EmbedBuilder } = require('discord.js');
const core = require('./trackerCore.mjs');

const PROFILE_COMMAND_OPTIONS = [
    {
        name: 'vanityurl',
        description: 'Steam vanity URL, profile name, or search query',
        required: false,
        type: ApplicationCommandOptionType.String,
    },
    {
        name: 'steamid',
        description: '17-digit SteamID64',
        required: false,
        type: ApplicationCommandOptionType.String,
    },
];

function buildProfileEmbed(account, groupKey) {
    return new EmbedBuilder(core.buildProfileEmbedJson(account, groupKey));
}

function createGroupCommand(groupKey, descriptionText) {
    const commandName = groupKey || 'profile';
    return {
        description: descriptionText,
        options: PROFILE_COMMAND_OPTIONS,
        async init(interaction) {
            await interaction.deferReply();
            try {
                const vanityurl = interaction.options.getString('vanityurl');
                const steamid = interaction.options.getString('steamid');
                const result = await core.runSlashCommand(commandName, {
                    vanityurl,
                    steamid,
                });
                await interaction.editReply(result);
            } catch (error) {
                console.error(`Error in /${commandName}:`, error);
                await interaction.editReply('An error occurred while fetching data from the tracker API.');
            }
        },
    };
}

module.exports = {
    GROUP_LABELS: core.GROUP_LABELS,
    getApiBase: () => core.getApiBase(),
    getAccountsData: () => core.getAccountsData(),
    getSummaryData: () => core.getSummaryData(),
    getRegionsData: () => core.getRegionsData(),
    getActivityData: () => core.getActivityData(),
    findAccount: (params) => core.findAccount(params),
    buildProfileEmbed,
    createGroupCommand,
    isValidSteamID: core.isValidSteamID,
    runSlashCommand: core.runSlashCommand,
};
