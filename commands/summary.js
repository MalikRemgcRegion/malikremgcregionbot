const { runSlashCommand } = require('../lib/trackerApi');

module.exports = {
    description: 'Get live tracker summary stats and group breakdown.',
    options: [],
    async init(interaction) {
        await interaction.deferReply();
        try {
            const result = await runSlashCommand('summary', {});
            await interaction.editReply(result);
        } catch (error) {
            console.error('Error in /summary:', error);
            await interaction.editReply('An error occurred while fetching tracker summary.');
        }
    },
};
