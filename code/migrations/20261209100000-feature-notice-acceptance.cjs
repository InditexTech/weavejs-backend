'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // No foreign keys on purpose: acceptance records outlive rooms and users.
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

  async down(queryInterface) {
    await queryInterface.dropTable('weavejs_notice_acceptance');
  },
};
