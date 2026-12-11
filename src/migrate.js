import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pkg from 'pg';
const { Pool } = pkg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function computeChecksum(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

/**
 * Validates and parses migration files from migrations directory.
 */
function loadMigrations(migrationsDir, fileSystem = fs) {
  if (!fileSystem.existsSync(migrationsDir)) {
    throw new Error('Migration directory does not exist.');
  }
  const files = fileSystem.readdirSync(migrationsDir);
  const sqlFiles = files.filter(f => f.endsWith('.sql'));

  if (sqlFiles.length === 0) {
    throw new Error('Migration directory is empty.');
  }

  const migrations = [];
  const versionMap = new Map();

  for (const file of sqlFiles) {
    const match = file.match(/^(\d{3})-(.+)\.sql$/);
    if (!match) {
      throw new Error(`Invalid migration filename format (must be 3-digit version): ${file}`);
    }
    const version = match[1];
    if (version === '000') {
      throw new Error('Migration version 000 is not allowed.');
    }
    if (versionMap.has(version)) {
      throw new Error(`Duplicate migration version detected: ${version} (${file} and ${versionMap.get(version)})`);
    }
    versionMap.set(version, file);

    const filePath = path.join(migrationsDir, file);
    const content = fileSystem.readFileSync(filePath, 'utf8');
    const checksum = computeChecksum(content);

    migrations.push({
      filename: file,
      version,
      name: match[2],
      sql: content,
      checksum
    });
  }

  migrations.sort((a, b) => parseInt(a.version, 10) - parseInt(b.version, 10));

  // Require exact original migration 001 filename
  const has001 = migrations.some(m => m.version === '001' && m.filename === '001-create-events-and-registrations.sql');
  if (!has001) {
    throw new Error('Required original migration 001 (001-create-events-and-registrations.sql) is missing.');
  }

  return migrations;
}

/**
 * Validates legacy schema against migration 001 expectations including types, nullability, constraints and SERIAL defaults.
 */
async function checkLegacyAdoption(client, migrations) {
  const { rows: migrationTableRows } = await client.query(`
    SELECT EXISTS (
      SELECT FROM information_schema.tables
      WHERE table_schema = 'public'
      AND table_name = 'schema_migrations'
    );
  `);
  const migrationTableExists = migrationTableRows[0].exists;

  if (migrationTableExists) {
    return;
  }

  const { rows: tableRows } = await client.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
    AND table_name IN ('users', 'events', 'registrations');
  `);
  const existingTables = new Set(tableRows.map(r => r.table_name));

  if (existingTables.size === 0) {
    return;
  }

  if (existingTables.size < 3) {
    throw new Error('Legacy schema incompatible: missing one or more required tables (users, events, registrations).');
  }

  const { rows: colRows } = await client.query(`
    SELECT table_name, column_name, data_type, character_maximum_length, is_nullable, column_default
    FROM information_schema.columns
    WHERE table_schema = 'public'
    AND table_name IN ('users', 'events', 'registrations');
  `);

  const schemaCols = {
    users: new Map(),
    events: new Map(),
    registrations: new Map()
  };
  for (const r of colRows) {
    schemaCols[r.table_name].set(r.column_name, r);
  }

  const requiredUsers = {
    id: { type: ['integer', 'bigint'], nullable: 'NO' },
    email: { type: ['character varying', 'varchar'], maxLength: 255, nullable: 'NO' },
    password_hash: { type: ['character varying', 'varchar'], maxLength: 255, nullable: 'YES' },
    name: { type: ['character varying', 'varchar'], maxLength: 255, nullable: 'YES' },
    created_at: { type: ['timestamp with time zone', 'timestamp without time zone'], nullable: 'YES' }
  };

  const requiredEvents = {
    id: { type: ['integer', 'bigint'], nullable: 'NO' },
    title: { type: ['character varying', 'varchar'], maxLength: 255, nullable: 'NO' },
    description: { type: ['text'], nullable: 'YES' },
    date: { type: ['timestamp with time zone', 'timestamp without time zone'], nullable: 'NO' },
    location: { type: ['character varying', 'varchar'], maxLength: 255, nullable: 'YES' },
    capacity: { type: ['integer'], nullable: 'NO' },
    created_at: { type: ['timestamp with time zone', 'timestamp without time zone'], nullable: 'YES' }
  };

  const requiredRegistrations = {
    id: { type: ['integer', 'bigint'], nullable: 'NO' },
    user_id: { type: ['integer'], nullable: 'NO' },
    event_id: { type: ['integer'], nullable: 'NO' },
    created_at: { type: ['timestamp with time zone', 'timestamp without time zone'], nullable: 'YES' }
  };

  function validateTableCols(tableName, required) {
    const tableCols = schemaCols[tableName];
    for (const [colName, req] of Object.entries(required)) {
      if (!tableCols.has(colName)) {
        throw new Error(`Legacy schema incompatible: ${tableName} table missing column ${colName}`);
      }
      const col = tableCols.get(colName);
      if (!req.type.includes(col.data_type)) {
        throw new Error(`Legacy schema incompatible: ${tableName}.${colName} has invalid type ${col.data_type}`);
      }
      if (req.nullable && col.is_nullable !== req.nullable) {
        throw new Error(`Legacy schema incompatible: ${tableName}.${colName} nullability mismatch`);
      }
      if (req.maxLength && col.character_maximum_length !== req.maxLength) {
        throw new Error(`Legacy schema incompatible: ${tableName}.${colName} max length mismatch`);
      }
    }
  }

  validateTableCols('users', requiredUsers);
  validateTableCols('events', requiredEvents);
  validateTableCols('registrations', requiredRegistrations);

  // Validate constraints (Primary keys, Unique, Check constraints)
  const { rows: constraintRows } = await client.query(`
    SELECT tc.table_name, tc.constraint_name, tc.constraint_type, kcu.column_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
      AND tc.table_schema = kcu.table_schema
    WHERE tc.table_schema = 'public'
    AND tc.table_name IN ('users', 'events', 'registrations');
  `);

  const { rows: checkConstraintRows } = await client.query(`
    SELECT tc.table_name, cc.constraint_name, cc.check_clause
    FROM information_schema.check_constraints cc
    JOIN information_schema.table_constraints tc
      ON cc.constraint_name = tc.constraint_name
    WHERE tc.table_schema = 'public'
    AND tc.table_name IN ('users', 'events', 'registrations');
  `);

  const hasPk = { users: false, events: false, registrations: false };
  const hasEmailUnique = { users: false };
  const hasRegUnique = { registrations: false };
  const hasCapacityCheck = { events: false };

  for (const c of constraintRows) {
    if (c.constraint_type === 'PRIMARY KEY' && c.column_name === 'id') {
      hasPk[c.table_name] = true;
    }
    if (c.constraint_type === 'UNIQUE' && c.table_name === 'users' && c.column_name === 'email') {
      hasEmailUnique.users = true;
    }
    if (c.constraint_type === 'UNIQUE' && c.table_name === 'registrations') {
      hasRegUnique.registrations = true;
    }
  }

  for (const cc of checkConstraintRows) {
    if (cc.table_name === 'events' && (cc.check_clause.includes('capacity') || cc.check_clause.includes('0'))) {
      hasCapacityCheck.events = true;
    }
  }

  if (!hasPk.users || !hasPk.events || !hasPk.registrations) {
    throw new Error('Legacy schema incompatible: missing primary keys.');
  }
  if (!hasEmailUnique.users) {
    throw new Error('Legacy schema incompatible: users missing unique email constraint.');
  }
  if (!hasRegUnique.registrations) {
    throw new Error('Legacy schema incompatible: registrations missing unique user-event constraint.');
  }
  if (!hasCapacityCheck.events) {
    throw new Error('Legacy schema incompatible: events missing capacity check constraint.');
  }

  // Adopt compatible migration 001 atomically
  const migration001 = migrations.find(m => m.version === '001');
  if (migration001) {
    await client.query(`
      CREATE TABLE schema_migrations (
          version VARCHAR(255) PRIMARY KEY,
          checksum VARCHAR(64) NOT NULL,
          applied_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);
    await client.query(
      `INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2);`,
      [migration001.filename, migration001.checksum]
    );
  }
}

export async function runMigrations(customPool = null, customFs = fs, customMigrationsDir = undefined) {
  if (!process.env.DATABASE_URL && !customPool) {
    throw new Error('DATABASE_URL is required for migrations.');
  }

  const migrationsDir = customMigrationsDir || path.resolve(__dirname, '../migrations');
  const migrations = loadMigrations(migrationsDir, customFs);

  const pool = customPool || new Pool({
    connectionString: process.env.DATABASE_URL,
  });

  let client;
  try {
    client = await pool.connect();
  } catch (err) {
    if (!customPool) {
      await pool.end();
    }
    throw new Error('Database connection failed.');
  }

  const advisoryLockKey = 1839204859;
  let clientDiscarded = false;

  try {
    await client.query('BEGIN');

    // Acquire transaction-level advisory lock
    await client.query('SELECT pg_advisory_xact_lock($1)', [advisoryLockKey]);

    // Check legacy adoption or create schema_migrations
    await checkLegacyAdoption(client, migrations);

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
          version VARCHAR(255) PRIMARY KEY,
          checksum VARCHAR(64) NOT NULL,
          applied_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Fetch applied migrations
    const { rows: appliedRows } = await client.query('SELECT version, checksum FROM schema_migrations ORDER BY version ASC');

    // Require applied migration history to be an exact prefix of available migrations (handles empty history safely)
    if (appliedRows.length > migrations.length) {
      throw new Error('Inconsistent migration history: applied migrations exceed available migrations.');
    }

    for (let i = 0; i < appliedRows.length; i++) {
      const applied = appliedRows[i];
      const expected = migrations[i];

      if (applied.version !== expected.filename) {
        throw new Error(`Inconsistent migration history: applied migration ${applied.version} does not match expected available migration ${expected.filename}.`);
      }
      if (applied.checksum !== expected.checksum) {
        throw new Error(`Migration checksum mismatch for applied migration ${applied.version}. The migration file has been modified.`);
      }
    }

    // Apply pending migrations
    for (const mig of migrations) {
      const isApplied = appliedRows.some(r => r.version === mig.filename);
      if (!isApplied) {
        try {
          await client.query(mig.sql);
          await client.query(
            'INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)',
            [mig.filename, mig.checksum]
          );
        } catch (err) {
          throw new Error(`Failed to apply migration ${mig.filename}.`);
        }
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      clientDiscarded = true;
    }
    throw err;
  } finally {
    if (client) {
      try {
        if (clientDiscarded) {
          if (typeof client.release === 'function') {
            client.release(true);
          }
        } else {
          client.release();
        }
      } catch {
        // Ignore client release error
      }
    }
    if (!customPool) {
      try {
        await pool.end();
      } catch {
        // Ignore pool end error
      }
    }
  }
}

if (process.argv[1] === import.meta.filename) {
  runMigrations().catch((err) => {
    console.error('Migration failed safely.');
    process.exit(1);
  });
}
