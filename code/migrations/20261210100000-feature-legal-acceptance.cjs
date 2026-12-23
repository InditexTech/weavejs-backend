'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // No foreign keys on purpose: acceptance records outlive users.
    await queryInterface.createTable('weavejs_legal_acceptance', {
      id: {
        type: Sequelize.STRING,
        allowNull: false,
        primaryKey: true,
      },
      userId: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      documentSlug: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      documentVersion: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      action: {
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

    await queryInterface.addIndex('weavejs_legal_acceptance', ['userId'], {
      name: 'weavejs_legal_acceptance_userid_index',
    });

    await queryInterface.addConstraint('weavejs_legal_acceptance', {
      type: 'unique',
      fields: ['userId', 'documentSlug', 'documentVersion'],
      name: 'weavejs_legal_acceptance_user_document_unique',
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('weavejs_legal_acceptance');
  },
};
