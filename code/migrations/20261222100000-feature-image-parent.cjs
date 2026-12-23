'use strict';

const TABLE = 'weavejs_image';
const COLUMN = 'parentImageId';
const INDEX = 'weavejs_image_room_parent_index';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Some databases already have the column without the migration being
    // recorded, so only add what is missing.
    const image = await queryInterface.describeTable(TABLE);

    if (!image[COLUMN]) {
      await queryInterface.addColumn(TABLE, COLUMN, {
        type: Sequelize.STRING,
        allowNull: true,
      });
    }

    const indexes = await queryInterface.showIndex(TABLE);
    if (!indexes.some((index) => index.name === INDEX)) {
      await queryInterface.addIndex(TABLE, ['roomId', COLUMN], {
        name: INDEX,
      });
    }
  },

  async down(queryInterface) {
    const indexes = await queryInterface.showIndex(TABLE);
    if (indexes.some((index) => index.name === INDEX)) {
      await queryInterface.removeIndex(TABLE, INDEX);
    }

    const image = await queryInterface.describeTable(TABLE);
    if (image[COLUMN]) {
      await queryInterface.removeColumn(TABLE, COLUMN);
    }
  },
};
