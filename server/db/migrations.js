import { fileURLToPath } from 'url';

/**
 * Versioned, idempotent, non-destructive PostgreSQL migrations.
 * Preserves existing users, profiles, and event registration rows.
 */
export const MIGRATIONS = [
  {
    version: '001',
    name: 'initial_core_tables',
    async up(client) {
      await client.query(`
        CREATE TABLE IF NOT EXISTS users (
          id SERIAL PRIMARY KEY,
          uid VARCHAR(128) UNIQUE NOT NULL,
          email VARCHAR(255) UNIQUE NOT NULL,
          password_hash VARCHAR(255) DEFAULT '',
          role VARCHAR(50) NOT NULL DEFAULT 'student',
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
      `);

      await client.query(`
        CREATE TABLE IF NOT EXISTS profiles (
          user_uid VARCHAR(128) PRIMARY KEY REFERENCES users(uid) ON DELETE CASCADE ON UPDATE CASCADE,
          name VARCHAR(255) NOT NULL,
          college_email VARCHAR(255),
          usn VARCHAR(64) UNIQUE,
          branch VARCHAR(255),
          year VARCHAR(50),
          membership_id VARCHAR(64),
          subsection VARCHAR(128) DEFAULT 'Mangalore Subsection',
          valid_through VARCHAR(64) DEFAULT '31 December 2027',
          bio TEXT DEFAULT '',
          photo_url TEXT DEFAULT '',
          skills JSONB DEFAULT '[]'::jsonb,
          socials JSONB DEFAULT '{"linkedin":"","github":"","instagram":"","website":""}'::jsonb,
          achievements JSONB DEFAULT '[]'::jsonb,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
      `);

      await client.query(`
        CREATE TABLE IF NOT EXISTS event_registrations (
          id SERIAL PRIMARY KEY,
          ticket_id VARCHAR(128) UNIQUE NOT NULL,
          user_uid VARCHAR(128) REFERENCES users(uid) ON DELETE SET NULL ON UPDATE CASCADE,
          event_id VARCHAR(128) NOT NULL,
          event_title VARCHAR(255) NOT NULL,
          event_date VARCHAR(128),
          event_venue VARCHAR(255),
          name VARCHAR(255) NOT NULL,
          usn VARCHAR(64) NOT NULL,
          year VARCHAR(128) NOT NULL,
          branch VARCHAR(255) NOT NULL,
          email VARCHAR(255) NOT NULL,
          phone VARCHAR(32) DEFAULT '',
          is_ieee_member BOOLEAN DEFAULT FALSE,
          membership_id VARCHAR(64) DEFAULT '',
          status VARCHAR(32) NOT NULL DEFAULT 'CONFIRMED',
          registered_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
      `);

      await client.query(`
        CREATE INDEX IF NOT EXISTS idx_users_email ON users(lower(email));
        CREATE INDEX IF NOT EXISTS idx_users_uid ON users(uid);
        CREATE INDEX IF NOT EXISTS idx_profiles_usn ON profiles(upper(usn));
        CREATE INDEX IF NOT EXISTS idx_profiles_membership_id ON profiles(membership_id);
        CREATE INDEX IF NOT EXISTS idx_event_reg_usn ON event_registrations(upper(usn));
        CREATE INDEX IF NOT EXISTS idx_event_reg_email ON event_registrations(lower(email));
      `);
    },
    async down() {
      // Non-destructive by default; destructive drop requires ALLOW_DESTRUCTIVE_ROLLBACK=true
    },
  },
  {
    version: '002',
    name: 'firebase_uid_cascade_and_roles',
    async up(client) {
      await client.query(`
        ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
        ALTER TABLE users ALTER COLUMN password_hash SET DEFAULT '';
        ALTER TABLE users ALTER COLUMN role SET DEFAULT 'student';
      `);

      await client.query(`
        ALTER TABLE profiles ADD COLUMN IF NOT EXISTS subsection VARCHAR(128) DEFAULT 'Mangalore Subsection';
        ALTER TABLE profiles ADD COLUMN IF NOT EXISTS valid_through VARCHAR(64) DEFAULT '31 December 2027';
        ALTER TABLE event_registrations ADD COLUMN IF NOT EXISTS user_uid VARCHAR(128) REFERENCES users(uid) ON DELETE SET NULL ON UPDATE CASCADE;
      `);

      await client.query(`
        DO $$ BEGIN
          IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_user_uid_fkey') THEN
            ALTER TABLE profiles DROP CONSTRAINT profiles_user_uid_fkey;
            ALTER TABLE profiles ADD CONSTRAINT profiles_user_uid_fkey
              FOREIGN KEY (user_uid) REFERENCES users(uid) ON DELETE CASCADE ON UPDATE CASCADE;
          END IF;
          IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_registrations_user_uid_fkey') THEN
            ALTER TABLE event_registrations DROP CONSTRAINT event_registrations_user_uid_fkey;
            ALTER TABLE event_registrations ADD CONSTRAINT event_registrations_user_uid_fkey
              FOREIGN KEY (user_uid) REFERENCES users(uid) ON DELETE SET NULL ON UPDATE CASCADE;
          END IF;
        END $$;
      `);
    },
    async down() {
      // Preserve existing user columns and cascade constraints on rollback
    },
  },
  {
    version: '003',
    name: 'ticket_sequence_and_production_indexes',
    async up(client) {
      await client.query(`CREATE SEQUENCE IF NOT EXISTS event_ticket_seq START WITH 100001 INCREMENT BY 1;`);

      // Advance sequence past existing registration count to guarantee forward uniqueness on upgraded DBs
      await client.query(`
        DO $$
        DECLARE max_id BIGINT;
        BEGIN
          SELECT COALESCE(MAX(id), 0) INTO max_id FROM event_registrations;
          IF max_id >= 100001 THEN
            PERFORM setval('event_ticket_seq', max_id + 1000, true);
          END IF;
        END $$;
      `);

      // Safely link unattributed legacy registrations to existing verified users by email (never overwrites non-null user_uid)
      await client.query(`
        UPDATE event_registrations er
        SET user_uid = u.uid
        FROM users u
        WHERE er.user_uid IS NULL
          AND lower(er.email) = lower(u.email);
      `);

      await client.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_event_reg_unique_usn ON event_registrations(lower(event_id), upper(usn));
        CREATE UNIQUE INDEX IF NOT EXISTS idx_event_reg_unique_email ON event_registrations(lower(event_id), lower(email));
        CREATE INDEX IF NOT EXISTS idx_event_reg_uid ON event_registrations(user_uid);
        CREATE INDEX IF NOT EXISTS idx_event_reg_event_registered_at ON event_registrations(lower(event_id), registered_at DESC);
        CREATE INDEX IF NOT EXISTS idx_event_reg_status ON event_registrations(status);
        CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
        CREATE INDEX IF NOT EXISTS idx_profiles_college_email ON profiles(lower(college_email));
      `);

      // Partial unique index on (lower(event_id), user_uid) where user_uid is set
      await client.query(`
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM (
              SELECT lower(event_id), user_uid
              FROM event_registrations
              WHERE user_uid IS NOT NULL
              GROUP BY 1, 2
              HAVING COUNT(*) > 1
            ) dup
          ) THEN
            CREATE UNIQUE INDEX IF NOT EXISTS idx_event_reg_unique_uid
              ON event_registrations(lower(event_id), user_uid)
              WHERE user_uid IS NOT NULL;
          END IF;
        END $$;
      `);
    },
    async down(client) {
      await client.query(`
        DROP INDEX IF EXISTS idx_event_reg_unique_uid;
        DROP INDEX IF EXISTS idx_event_reg_event_registered_at;
        DROP INDEX IF EXISTS idx_event_reg_status;
        DROP INDEX IF EXISTS idx_users_role;
        DROP INDEX IF EXISTS idx_profiles_college_email;
      `);
    },
  },
  {
    version: '004',
    name: 'ticket_lookup_and_query_indexes',
    async up(client) {
      await client.query(`
        CREATE INDEX IF NOT EXISTS idx_event_reg_upper_ticket_id ON event_registrations(upper(ticket_id));
        CREATE INDEX IF NOT EXISTS idx_event_reg_uid_registered_at ON event_registrations(user_uid, registered_at DESC) WHERE user_uid IS NOT NULL;
        CREATE INDEX IF NOT EXISTS idx_users_created_at_desc ON users(created_at DESC);
      `);
    },
    async down(client) {
      await client.query(`
        DROP INDEX IF EXISTS idx_event_reg_upper_ticket_id;
        DROP INDEX IF EXISTS idx_event_reg_uid_registered_at;
        DROP INDEX IF EXISTS idx_users_created_at_desc;
      `);
    },
  },
];

/**
 * Applies all pending additive migrations safely inside per-migration transactions.
 * Tracks applied versions in `schema_migrations`.
 */
export async function applyPostgresMigrations(dbPool) {
  const client = await dbPool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version VARCHAR(64) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        applied_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    const appliedRes = await client.query(`SELECT version FROM schema_migrations ORDER BY version ASC`);
    const appliedVersions = new Set(appliedRes.rows.map((r) => r.version));

    for (const migration of MIGRATIONS) {
      if (appliedVersions.has(migration.version)) {
        continue;
      }
      await client.query('BEGIN');
      try {
        await migration.up(client);
        await client.query(
          `INSERT INTO schema_migrations (version, name) VALUES ($1, $2) ON CONFLICT (version) DO NOTHING`,
          [migration.version, migration.name]
        );
        await client.query('COMMIT');
      } catch (err) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // ignore rollback error on broken connection
        }
        throw err;
      }
    }
  } finally {
    client.release();
  }
}

export async function getMigrationStatus(dbPool) {
  const client = await dbPool.connect();
  try {
    const existsRes = await client.query(`SELECT to_regclass('public.schema_migrations') as tbl`);
    if (!existsRes.rows[0]?.tbl) {
      return MIGRATIONS.map((m) => ({ version: m.version, name: m.name, applied: false, appliedAt: null }));
    }
    const appliedRes = await client.query(`SELECT version, applied_at FROM schema_migrations ORDER BY version ASC`);
    const byVersion = new Map(appliedRes.rows.map((r) => [r.version, r.applied_at]));
    return MIGRATIONS.map((m) => ({
      version: m.version,
      name: m.name,
      applied: byVersion.has(m.version),
      appliedAt: byVersion.get(m.version) || null,
    }));
  } finally {
    client.release();
  }
}

export async function rollbackLastMigration(dbPool, { allowDestructive = false } = {}) {
  const client = await dbPool.connect();
  try {
    if (allowDestructive) {
      await client.query('BEGIN');
      await client.query('DROP TABLE IF EXISTS event_registrations CASCADE;');
      await client.query('DROP TABLE IF EXISTS refresh_tokens CASCADE;');
      await client.query('DROP TABLE IF EXISTS profiles CASCADE;');
      await client.query('DROP TABLE IF EXISTS users CASCADE;');
      await client.query('DROP TABLE IF EXISTS schema_migrations CASCADE;');
      await client.query('DROP SEQUENCE IF EXISTS event_ticket_seq;');
      await client.query('COMMIT');
      return { droppedAll: true };
    }

    const res = await client.query(`SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1`);
    const latest = res.rows[0]?.version;
    if (!latest) return { rolledBack: null };

    const migration = MIGRATIONS.find((m) => m.version === latest);
    await client.query('BEGIN');
    if (migration?.down) {
      await migration.down(client);
    }
    await client.query(`DELETE FROM schema_migrations WHERE version = $1`, [latest]);
    await client.query('COMMIT');
    return { rolledBack: latest };
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  } finally {
    client.release();
  }
}

// CLI entrypoint: node server/db/migrations.js [up|down|status]
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cmd = process.argv[2] || 'up';
  const allowDestructive = process.argv.includes('--force-drop-all') || process.env.ALLOW_DESTRUCTIVE_ROLLBACK === 'true';

  // Defer dynamic import until after this module finishes evaluating to avoid a circular top-level await with postgres.js
  setImmediate(async () => {
    let closePostgresPool = null;
    try {
      const pgMod = await import('./postgres.js');
      const pool = pgMod.pool;
      closePostgresPool = pgMod.closePostgresPool;

      if (cmd === 'up') {
        console.log('[PostgreSQL Migration] Applying pending non-destructive migrations...');
        await applyPostgresMigrations(pool);
        console.log('[PostgreSQL Migration] All migrations applied successfully.');
      } else if (cmd === 'status') {
        const list = await getMigrationStatus(pool);
        console.table(list);
      } else if (cmd === 'down') {
        const result = await rollbackLastMigration(pool, { allowDestructive });
        console.log('[PostgreSQL Migration] Rollback completed:', result);
      } else {
        console.error(`Unknown migration command: ${cmd}. Use up | status | down.`);
        process.exitCode = 1;
      }
    } catch (err) {
      console.error('[PostgreSQL Migration] Operation failed:', err?.code || 'MIGRATION_ERROR');
      process.exitCode = 1;
    } finally {
      if (closePostgresPool) {
        await closePostgresPool().catch(() => {});
      }
    }
  });
}
