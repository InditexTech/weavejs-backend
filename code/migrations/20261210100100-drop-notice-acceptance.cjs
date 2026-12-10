'use strict';

// Replaced by weavejs_legal_acceptance (per user and document version, recorded
// at sign-in). Back up weavejs_notice_acceptance before running this migration:
// the rows are not carried over and `down` only recreates the empty table.

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.dropTable('weavejs_notice_acceptance');
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.createTable('weavejs_notice_acceptance', {
      id: {
        type: Sequelize.STRING,
        allowNull: false,
        primaryKey: true,
      },
      userId: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      roomId: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      action: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      noticeVersion: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      acceptedAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn('NOW'),
      },
      createdAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn('NOW'),
      },
      updatedAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn('NOW'),
      },
    });

    await queryInterface.addIndex('weavejs_notice_acceptance', ['userId'], {
      name: 'weavejs_notice_acceptance_userid_index',
    });
  },
};
