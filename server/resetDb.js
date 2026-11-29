/** npm run db:reset -> creates the database if missing, runs db/schema.sql, db/seed.sql, and pending migrations. */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('./config');
const { runMigrations } = require('./migrate');

if (config.isProd) {
  console.error('Refusing to run db:reset when NODE_ENV=production. Use npm run db:migrate instead.');
  process.exit(1);
}

(async () => {
  const { database: name, ...db } = config.db;
  const conn = await mysql.createConnection({ ...db, multipleStatements: true });
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${name}\``);
  for (const f of ['schema.sql', 'seed.sql']) {
    await conn.query(fs.readFileSync(path.join(__dirname, '..', 'db', f), 'utf8'));
    console.log(`ran db/${f}`);
  }
  await runMigrations({ existingConn: conn });
  await conn.end();
  console.log(`Database "${name}" is ready. Demo password for every account: Password@123`);
})().catch((e) => {
  console.error('db:reset failed:', e.code === 'ECONNREFUSED' ? 'MySQL is not running. Start it in the XAMPP control panel.' : e.message);
  process.exit(1);
});
