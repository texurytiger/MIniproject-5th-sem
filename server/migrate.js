/**
 * Non-destructive numbered SQL migration runner.
 * Usage: npm run db:migrate
 * Creates schema_migrations if missing, then runs only unapplied db/migrations/*.sql files in lexical order.
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('./config');

const MIGRATIONS_DIR = path.join(__dirname, '..', 'db', 'migrations');

async function runMigrations({ existingConn = null } = {}) {
  const { database: name, ...db } = config.db;
  const conn = existingConn || (await mysql.createConnection({ ...db, multipleStatements: true }));
  try {
    if (!existingConn) {
      await conn.query(`CREATE DATABASE IF NOT EXISTS \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      await conn.query(`USE \`${name}\``);
    }
    await conn.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id         INT PRIMARY KEY AUTO_INCREMENT,
        filename   VARCHAR(255) NOT NULL UNIQUE,
        applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);

    if (!fs.existsSync(MIGRATIONS_DIR)) {
      console.log('No db/migrations directory found; nothing to run.');
      return { applied: [], skipped: [] };
    }

    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => /^\d+_.*\.sql$/i.test(f))
      .sort((a, b) => a.localeCompare(b));

    const [rows] = await conn.query('SELECT filename FROM schema_migrations');
    const alreadyApplied = new Set(rows.map((r) => r.filename));

    const applied = [];
    const skipped = [];
    for (const file of files) {
      if (alreadyApplied.has(file)) {
        skipped.push(file);
        continue;
      }
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      if (sql.trim()) {
        await conn.query(sql);
      }
      await conn.query('INSERT INTO schema_migrations (filename) VALUES (?)', [file]);
      applied.push(file);
      console.log(`applied db/migrations/${file}`);
    }

    if (!applied.length) {
      console.log(`Database "${name}" is up to date (${skipped.length} migration(s) already applied).`);
    } else {
      console.log(`Applied ${applied.length} migration(s) to "${name}".`);
    }
    return { applied, skipped };
  } finally {
    if (!existingConn) await conn.end();
  }
}

if (require.main === module) {
  runMigrations().catch((e) => {
    console.error(
      'db:migrate failed:',
      e.code === 'ECONNREFUSED' ? 'MySQL is not running. Start MySQL and retry.' : e.message
    );
    process.exit(1);
  });
}

module.exports = { runMigrations, MIGRATIONS_DIR };
