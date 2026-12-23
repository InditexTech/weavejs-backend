'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {

  async up(queryInterface, Sequelize) {
    // Some databases already have these columns without the migration being
    // recorded, so only add what is missing.
    const template = await queryInterface.describeTable('weavejs_template');

    if (!template.kind) {
      await queryInterface.addColumn('weavejs_template', 'kind', {
        type: Sequelize.STRING,
        allowNull: false,
        defaultValue: 'template',
      });
    }

    if (!template.imageSlots) {
      await queryInterface.addColumn('weavejs_template', 'imageSlots', {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      });
    }
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('weavejs_template', 'kind');
    await queryInterface.removeColumn('weavejs_template', 'imageSlots');
  },
};
