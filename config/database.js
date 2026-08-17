import { Sequelize } from 'sequelize';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dbHost = process.env.DB_HOST || 'localhost';
const dbPort = process.env.DB_PORT || 3306;
const dbName = process.env.DB_NAME || 'gold_tracker';
const dbUser = process.env.DB_USER || 'root';
const dbPassword = process.env.DB_PASSWORD || '';
const dbDialect = process.env.DB_DIALECT || 'sqlite';

const sqliteStorage = path.join(__dirname, '../database.sqlite');

let sequelize;

if (dbDialect === 'mysql') {
  sequelize = new Sequelize(dbName, dbUser, dbPassword, {
    host: dbHost,
    port: dbPort,
    dialect: 'mysql',
    logging: false,
    pool: {
      max: 5,
      min: 0,
      acquire: 10000,
      idle: 10000,
    },
  });
} else {
  sequelize = new Sequelize({
    dialect: 'sqlite',
    storage: sqliteStorage,
    logging: false,
  });
}

export const initializeDatabase = async () => {
  try {
    await sequelize.authenticate();
    console.log(`Database connected successfully using ${sequelize.getDialect().toUpperCase()}.`);
    return sequelize;
  } catch (error) {
    console.warn(`MySQL connection error: ${error.message}`);
    console.log('Falling back to SQLite (database.sqlite) for instant runnable demo.');
    
    // In case of MySQL auth failure, dynamically switch dialect configuration
    sequelize = new Sequelize({
      dialect: 'sqlite',
      storage: sqliteStorage,
      logging: false,
    });
    
    return sequelize;
  }
};

export default sequelize;
