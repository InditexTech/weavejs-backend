// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
const path = require('path');

// ENV_FILE selects another env file (for example .env.dev or .env.pro) so a
// migration can target that environment without editing .env.
const envFile = process.env.ENV_FILE;
if (envFile && !fs.existsSync(path.resolve(envFile))) {
  throw new Error(`ENV_FILE points to a file that does not exist: ${envFile}`);
}
// eslint-disable-next-line @typescript-eslint/no-require-imports
require('dotenv').config(envFile ? { path: path.resolve(envFile) } : undefined);

// Printed on stderr so it is clear which database a migration command targets.
// Never print the password.
console.error(
  `Target database: ${process.env.DATABASE_NAME}@${process.env.DATABASE_HOST}:${process.env.DATABASE_PORT} (user ${process.env.DATABASE_USERNAME})`,
);

module.exports = {
  development: {
    username: process.env.DATABASE_USERNAME,
    password: process.env.DATABASE_PASSWORD,
    database: process.env.DATABASE_NAME,
    host: process.env.DATABASE_HOST,
    port: process.env.DATABASE_PORT,
    dialect: "postgres",
    ...(process.env.DATABASE_SSL === "true" && ({
      dialectOptions: {
        ssl: {
          require: true,
          rejectUnauthorized: false,
        },
      },
    }))
  },
  production: {
    username: process.env.DATABASE_USERNAME,
    password: process.env.DATABASE_PASSWORD,
    database: process.env.DATABASE_NAME,
    host: process.env.DATABASE_HOST,
    port: process.env.DATABASE_PORT,
    dialect: "postgres",
    ...(process.env.DATABASE_SSL === "true" && ({
      dialectOptions: {
        ssl: {
          require: true,
          rejectUnauthorized: false,
        },
      },
    }))
  }
};

