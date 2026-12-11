
import test from 'node:test';
import assert from 'node:assert/strict';
import { runMigrations } from '../src/migrate.js';
import crypto from 'node:crypto';

function computeChecksum(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

class MockClient {
  constructor(queryHandler, failRollback = false) {
    this.queryHandler = queryHandler;
    this.failRollback = failRollback;
    this.released = false;
    this.destroyed = false;
  }

  async query(sql, params) {
    if (this.released) {
      throw new Error('Client already released');
    }

    if (sql === 'ROLLBACK' && this.failRollback) {
      throw new Error('Rollback failed');
    }

    return await this.queryHandler(sql, params);
  }

  release(destroy) {
    this.released = true;
    this.destroyed = !!destroy;
  }
}

class MockPool {
  constructor(queryHandler, failRollback = false) {
    this.queryHandler = queryHandler;
    this.failRollback = failRollback;
    this.ended = false;
    this.connectedCount = 0;
  }

  async connect() {
    this.connectedCount++;
    return new MockClient(this.queryHandler, this.failRollback);
  }

  async end() {
    this.ended = true;
  }
}

test('1. Missing database configuration rejects', async () => {
  const originalEnv = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;

  const mockFs = {
    existsSync: () => true,
    readdirSync: () => ['001-create-events-and-registrations.sql'],
    readFileSync: () => 'CREATE TABLE test;'
  };

  try {
    await assert.rejects(async () => {
      await runMigrations(null, mockFs, '/fake/dir');
    }, /DATABASE_URL is required/);
  } finally {
    if (originalEnv !== undefined) {
      process.env.DATABASE_URL = originalEnv;
    }
  }
});

test('2. Missing migration directory rejects', async () => {
  const mockFs = {
    existsSync: () => false
  };

  const pool = new MockPool(async () => ({ rows: [] }));

  await assert.rejects(async () => {
    await runMigrations(pool, mockFs, '/nonexistent');
  }, /Migration directory does not exist/);
});

test('3. Empty migration directory rejects', async () => {
  const mockFs = {
    existsSync: () => true,
    readdirSync: () => []
  };

  const pool = new MockPool(async () => ({ rows: [] }));

  await assert.rejects(async () => {
    await runMigrations(pool, mockFs, '/empty');
  }, /Migration directory is empty/);
});

test('4. Invalid migration version format, version 000 and missing 001 rejection', async () => {
  const mockFs = {
    existsSync: () => true,
    readdirSync: () => ['000-invalid.sql'],
    readFileSync: () => 'SELECT 1;'
  };

  const pool = new MockPool(async () => ({ rows: [] }));

  await assert.rejects(async () => {
    await runMigrations(pool, mockFs, '/fake/dir');
  }, /Migration version 000 is not allowed|Invalid migration filename format|Required original migration 001/);
});

test('4b. Exact original 001 filename required rejection', async () => {
  const mockFs = {
    existsSync: () => true,
    readdirSync: () => ['001-custom-name.sql'],
    readFileSync: () => 'SELECT 1;'
  };

  const pool = new MockPool(async () => ({ rows: [] }));

  await assert.rejects(async () => {
    await runMigrations(pool, mockFs, '/fake/dir');
  }, /Required original migration 001/);
});

test('5. Duplicate migration version rejection', async () => {
  const mockFs = {
    existsSync: () => true,
    readdirSync: () => [
      '001-create-events-and-registrations.sql',
      '001-duplicate.sql'
    ],
    readFileSync: () => 'SELECT 1;'
  };

  const pool = new MockPool(async () => ({ rows: [] }));

  await assert.rejects(async () => {
    await runMigrations(pool, mockFs, '/fake/dir');
  }, /Duplicate migration version detected/);
});

test('6. Fresh database initialization and execution order', async () => {
  const queries = [];
  const content001 = 'CREATE TABLE events;';
  const content002 = 'CREATE TABLE auth;';

  const mockFs = {
    existsSync: () => true,
    readdirSync: () => [
      '002-auth.sql',
      '001-create-events-and-registrations.sql'
    ],
    readFileSync: (p) => p.includes('001') ? content001 : content002
  };

  const pool = new MockPool(async (sql) => {
    queries.push(sql);

    if (
      sql.includes('information_schema.tables') &&
      sql.includes('schema_migrations')
    ) {
      return { rows: [{ exists: false }] };
    }

    if (
      sql.includes("table_name IN ('users', 'events', 'registrations')")
    ) {
      return { rows: [] };
    }

    if (sql.includes('SELECT version, checksum FROM schema_migrations')) {
      return { rows: [] };
    }

    if (
      sql === 'BEGIN' ||
      sql === 'COMMIT' ||
      sql.includes('pg_advisory_xact_lock') ||
      sql.includes('CREATE TABLE IF NOT EXISTS schema_migrations')
    ) {
      return { rows: [] };
    }

    if (sql === content001 || sql === content002) {
      return { rows: [] };
    }

    if (sql.includes('INSERT INTO schema_migrations')) {
      return { rows: [] };
    }

    throw new Error(`Unexpected query in test: ${sql}`);
  });

  await runMigrations(pool, mockFs, '/fake/dir');

  assert.ok(queries.includes('BEGIN'));
  assert.ok(queries.includes('SELECT pg_advisory_xact_lock($1)'));
  assert.ok(queries.includes(content001));
  assert.ok(queries.includes(content002));
  assert.ok(queries.includes('COMMIT'));

  assert.ok(
    queries.indexOf(content001) < queries.indexOf(content002)
  );

  assert.ok(
    queries.indexOf('BEGIN') <
    queries.indexOf('SELECT pg_advisory_xact_lock($1)')
  );
});

test('7. Compatible legacy database adoption with full schema validation', async () => {
  const content001 = 'CREATE TABLE users;';
  const content002 = 'ALTER TABLE users;';

  const mockFs = {
    existsSync: () => true,
    readdirSync: () => [
      '001-create-events-and-registrations.sql',
      '002-auth.sql'
    ],
    readFileSync: (p) => p.includes('001') ? content001 : content002
  };

  const pool = new MockPool(async (sql) => {
    if (
      sql.includes('schema_migrations') &&
      sql.includes('EXISTS')
    ) {
      return { rows: [{ exists: false }] };
    }

    if (
      sql.includes('information_schema.tables') &&
      sql.includes("table_name IN ('users', 'events', 'registrations')")
    ) {
      return {
        rows: [
          { table_name: 'users' },
          { table_name: 'events' },
          { table_name: 'registrations' }
        ]
      };
    }

    if (sql.includes('information_schema.columns')) {
      return {
        rows: [
          {
            table_name: 'users',
            column_name: 'id',
            data_type: 'integer',
            character_maximum_length: null,
            is_nullable: 'NO'
          },
          {
            table_name: 'users',
            column_name: 'email',
            data_type: 'character varying',
            character_maximum_length: 255,
            is_nullable: 'NO'
          },
          {
            table_name: 'users',
            column_name: 'password_hash',
            data_type: 'character varying',
            character_maximum_length: 255,
            is_nullable: 'YES'
          },
          {
            table_name: 'users',
            column_name: 'name',
            data_type: 'character varying',
            character_maximum_length: 255,
            is_nullable: 'YES'
          },
          {
            table_name: 'users',
            column_name: 'created_at',
            data_type: 'timestamp with time zone',
            character_maximum_length: null,
            is_nullable: 'YES'
          },
          {
            table_name: 'events',
            column_name: 'id',
            data_type: 'integer',
            character_maximum_length: null,
            is_nullable: 'NO'
          },
          {
            table_name: 'events',
            column_name: 'title',
            data_type: 'character varying',
            character_maximum_length: 255,
            is_nullable: 'NO'
          },
          {
            table_name: 'events',
            column_name: 'description',
            data_type: 'text',
            character_maximum_length: null,
            is_nullable: 'YES'
          },
          {
            table_name: 'events',
            column_name: 'date',
            data_type: 'timestamp with time zone',
            character_maximum_length: null,
            is_nullable: 'NO'
          },
          {
            table_name: 'events',
            column_name: 'location',
            data_type: 'character varying',
            character_maximum_length: 255,
            is_nullable: 'YES'
          },
          {
            table_name: 'events',
            column_name: 'capacity',
            data_type: 'integer',
            character_maximum_length: null,
            is_nullable: 'NO'
          },
          {
            table_name: 'events',
            column_name: 'created_at',
            data_type: 'timestamp with time zone',
            character_maximum_length: null,
            is_nullable: 'YES'
          },
          {
            table_name: 'registrations',
            column_name: 'id',
            data_type: 'integer',
            character_maximum_length: null,
            is_nullable: 'NO'
          },
          {
            table_name: 'registrations',
            column_name: 'user_id',
            data_type: 'integer',
            character_maximum_length: null,
            is_nullable: 'NO'
          },
          {
            table_name: 'registrations',
            column_name: 'event_id',
            data_type: 'integer',
            character_maximum_length: null,
            is_nullable: 'NO'
          },
          {
            table_name: 'registrations',
            column_name: 'created_at',
            data_type: 'timestamp with time zone',
            character_maximum_length: null,
            is_nullable: 'YES'
          }
        ]
      };
    }

    if (
      sql.includes('information_schema.table_constraints') &&
      !sql.includes('information_schema.check_constraints')
    ) {
      return {
        rows: [
          {
            table_name: 'users',
            constraint_name: 'users_pkey',
            constraint_type: 'PRIMARY KEY',
            column_name: 'id'
          },
          {
            table_name: 'users',
            constraint_name: 'users_email_key',
            constraint_type: 'UNIQUE',
            column_name: 'email'
          },
          {
            table_name: 'events',
            constraint_name: 'events_pkey',
            constraint_type: 'PRIMARY KEY',
            column_name: 'id'
          },
          {
            table_name: 'registrations',
            constraint_name: 'registrations_pkey',
            constraint_type: 'PRIMARY KEY',
            column_name: 'id'
          },
          {
            table_name: 'registrations',
            constraint_name: 'unique_user_event',
            constraint_type: 'UNIQUE',
            column_name: 'user_id'
          },
          {
            table_name: 'registrations',
            constraint_name: 'unique_user_event',
            constraint_type: 'UNIQUE',
            column_name: 'event_id'
          }
        ]
      };
    }

    if (sql.includes('information_schema.check_constraints')) {
      return {
        rows: [
          {
            table_name: 'events',
            constraint_name: 'events_capacity_check',
            check_clause: '(capacity >= 0)'
          }
        ]
      };
    }

    if (sql.includes('SELECT version, checksum FROM schema_migrations')) {
      return {
        rows: [
          {
            version: '001-create-events-and-registrations.sql',
            checksum: computeChecksum(content001)
          }
        ]
      };
    }

    if (
      sql === 'BEGIN' ||
      sql === 'COMMIT' ||
      sql.includes('pg_advisory_xact_lock') ||
      (
        sql.includes('CREATE TABLE') &&
        sql.includes('schema_migrations')
      ) ||
      sql.includes('INSERT INTO schema_migrations') ||
      sql === content002
    ) {
      return { rows: [] };
    }

    throw new Error(`Unexpected query in legacy test: ${sql}`);
  });

  await runMigrations(pool, mockFs, '/fake/dir');
});

test('8. Incompatible legacy schema rejection', async () => {
  const content001 = 'CREATE TABLE users;';

  const mockFs = {
    existsSync: () => true,
    readdirSync: () => ['001-create-events-and-registrations.sql'],
    readFileSync: () => content001
  };

  const pool = new MockPool(async (sql) => {
    if (
      sql.includes('schema_migrations') &&
      sql.includes('EXISTS')
    ) {
      return { rows: [{ exists: false }] };
    }

    if (
      sql.includes("table_name IN ('users', 'events', 'registrations')")
    ) {
      return {
        rows: [{ table_name: 'users' }]
      };
    }

    return { rows: [] };
  });

  await assert.rejects(async () => {
    await runMigrations(pool, mockFs, '/fake/dir');
  }, /Legacy schema incompatible/);
});

test('9. Checksum mismatch rejection', async () => {
  const content001 = 'CREATE TABLE users;';

  const mockFs = {
    existsSync: () => true,
    readdirSync: () => ['001-create-events-and-registrations.sql'],
    readFileSync: () => content001
  };

  const pool = new MockPool(async (sql) => {
    if (
      sql.includes('schema_migrations') &&
      sql.includes('EXISTS')
    ) {
      return { rows: [{ exists: true }] };
    }

    if (sql.includes('SELECT version, checksum FROM schema_migrations')) {
      return {
        rows: [
          {
            version: '001-create-events-and-registrations.sql',
            checksum: 'invalid_checksum'
          }
        ]
      };
    }

    if (
      sql === 'BEGIN' ||
      sql === 'COMMIT' ||
      sql.includes('pg_advisory_xact_lock') ||
      sql.includes('CREATE TABLE IF NOT EXISTS schema_migrations')
    ) {
      return { rows: [] };
    }

    return { rows: [] };
  });

  await assert.rejects(async () => {
    await runMigrations(pool, mockFs, '/fake/dir');
  }, /Migration checksum mismatch/);
});

test('10. Non-prefix migration history rejection', async () => {
  const content001 = 'CREATE TABLE users;';

  const mockFs = {
    existsSync: () => true,
    readdirSync: () => ['001-create-events-and-registrations.sql'],
    readFileSync: () => content001
  };

  const pool = new MockPool(async (sql) => {
    if (
      sql.includes('schema_migrations') &&
      sql.includes('EXISTS')
    ) {
      return { rows: [{ exists: true }] };
    }

    if (sql.includes('SELECT version, checksum FROM schema_migrations')) {
      return {
        rows: [
          {
            version: '999-other.sql',
            checksum: 'some_checksum'
          }
        ]
      };
    }

    if (
      sql === 'BEGIN' ||
      sql === 'COMMIT' ||
      sql.includes('pg_advisory_xact_lock') ||
      sql.includes('CREATE TABLE IF NOT EXISTS schema_migrations')
    ) {
      return { rows: [] };
    }

    return { rows: [] };
  });

  await assert.rejects(async () => {
    await runMigrations(pool, mockFs, '/fake/dir');
  }, /Inconsistent migration history: applied migration 999-other\.sql does not match expected available migration 001-create-events-and-registrations\.sql/);
});

test('11. Failed migration rollback and client cleanup', async () => {
  const queries = [];
  const content001 = 'BAD SQL;';

  const mockFs = {
    existsSync: () => true,
    readdirSync: () => ['001-create-events-and-registrations.sql'],
    readFileSync: () => content001
  };

  const pool = new MockPool(async (sql) => {
    queries.push(sql);

    if (
      sql.includes('information_schema.tables') &&
      sql.includes('schema_migrations')
    ) {
      return { rows: [{ exists: false }] };
    }

    if (
      sql.includes("table_name IN ('users', 'events', 'registrations')")
    ) {
      return { rows: [] };
    }

    if (sql.includes('SELECT version, checksum FROM schema_migrations')) {
      return { rows: [] };
    }

    if (
      sql === 'BEGIN' ||
      sql.includes('pg_advisory_xact_lock') ||
      sql.includes('CREATE TABLE IF NOT EXISTS schema_migrations')
    ) {
      return { rows: [] };
    }

    if (sql === content001) {
      throw new Error('Database syntax error');
    }

    return { rows: [] };
  });

  await assert.rejects(async () => {
    await runMigrations(pool, mockFs, '/fake/dir');
  }, /Failed to apply migration/);

  assert.ok(queries.includes('BEGIN'));
  assert.ok(queries.includes('ROLLBACK'));
  assert.strictEqual(queries.includes('COMMIT'), false);
});

test('12. Discard client if rollback fails', async () => {
  const content001 = 'BAD SQL;';
  const queries = [];
  let migrationAttempted = false;

  const mockFs = {
    existsSync: () => true,
    readdirSync: () => ['001-create-events-and-registrations.sql'],
    readFileSync: () => content001
  };

  const pool = new MockPool(async (sql) => {
    queries.push(sql);

    if (sql.includes('SELECT version, checksum FROM schema_migrations')) {
      return { rows: [] };
    }

    if (
      sql.includes('information_schema.tables') &&
      sql.includes('schema_migrations')
    ) {
      return { rows: [{ exists: false }] };
    }

    if (
      sql.includes('information_schema.tables') &&
      sql.includes("table_name IN ('users', 'events', 'registrations')")
    ) {
      return { rows: [] };
    }

    if (
      sql === 'BEGIN' ||
      sql.includes('pg_advisory_xact_lock') ||
      (
        sql.includes('CREATE TABLE') &&
        sql.includes('schema_migrations')
      )
    ) {
      return { rows: [] };
    }

    if (sql === content001) {
      migrationAttempted = true;
      throw new Error('Database error');
    }

    assert.fail(`Unexpected query in rollback test: ${sql}`);
  }, true);

  let clientInstance;

  const originalConnect = pool.connect.bind(pool);

  pool.connect = async () => {
    clientInstance = await originalConnect();
    return clientInstance;
  };

  await assert.rejects(async () => {
    await runMigrations(pool, mockFs, '/fake/dir');
  }, /Failed to apply migration/);

  assert.ok(migrationAttempted);
  assert.ok(clientInstance.released);
  assert.ok(clientInstance.destroyed);

  assert.strictEqual(
    queries.includes('COMMIT'),
    false
  );

  assert.strictEqual(
    queries.some(sql => sql.includes('INSERT INTO schema_migrations')),
    false
  );

  assert.strictEqual(pool.ended, false);
});
