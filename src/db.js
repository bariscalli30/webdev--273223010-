
import pkg from 'pg';
const { Pool } = pkg;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

export { pool };

export const db = {
  async claimGitHubOAuthState(sessionId, state) {
    const result = await pool.query(
      `UPDATE public.session
       SET sess = (sess::jsonb - 'githubOAuth')::json
       WHERE sid = $1
         AND sess->'githubOAuth'->>'state' = $2
         AND expire > (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')`,
      [sessionId, state]
    );

    return result.rowCount === 1;
  },

  async resolveGitHubUser(identity, linkUserId = null) {
    if (
      identity?.provider !== 'github' ||
      identity.emailVerified !== true ||
      typeof identity.email !== 'string' ||
      typeof identity.providerUserId !== 'string' ||
      !/^[0-9]+$/.test(identity.providerUserId)
    ) {
      throw new Error('Invalid OAuth identity.');
    }

    const client = await pool.connect();
    let discard = false;

    try {
      await client.query('BEGIN');

      await client.query(
        'SELECT pg_advisory_xact_lock($1)',
        [1839204860]
      );

      const linked = await client.query(
        `SELECT u.id, u.email, u.name,
                u.role, u.email_verified
         FROM public.oauth_identities o
         JOIN public.users u ON u.id = o.user_id
         WHERE o.provider = $1
           AND o.provider_user_id = $2`,
        ['github', identity.providerUserId]
      );

      if (linked.rows.length > 0) {
        const user = linked.rows[0];

        await client.query('COMMIT');

        if (linkUserId !== null && user.id !== linkUserId) {
          return { status: 'conflict' };
        }

        return { status: 'signed_in', user };
      }

      const existing = await client.query(
        `SELECT id, email, name, role, email_verified
         FROM public.users
         WHERE LOWER(email) = LOWER($1)
         FOR UPDATE`,
        [identity.email]
      );

      let user = existing.rows[0] || null;

      if (linkUserId !== null) {
        if (!user || user.id !== linkUserId) {
          await client.query('COMMIT');
          return { status: 'conflict' };
        }

        const otherIdentity = await client.query(
          `SELECT id
           FROM public.oauth_identities
           WHERE user_id = $1 AND provider = $2`,
          [user.id, 'github']
        );

        if (otherIdentity.rows.length > 0) {
          await client.query('COMMIT');
          return { status: 'conflict' };
        }
      } else if (user) {
        await client.query('COMMIT');
        return { status: 'link_required' };
      } else {
        const created = await client.query(
          `INSERT INTO public.users
             (email, name, password_hash, role, email_verified)
           VALUES ($1, $2, NULL, 'member', true)
           ON CONFLICT (LOWER(email)) DO NOTHING
           RETURNING id, email, name, role, email_verified`,
          [identity.email.toLowerCase(), identity.name]
        );

        user = created.rows[0] || null;

        if (!user) {
          await client.query('COMMIT');
          return { status: 'link_required' };
        }
      }

      await client.query(
        `INSERT INTO public.oauth_identities
           (user_id, provider, provider_user_id)
         VALUES ($1, $2, $3)`,
        [user.id, 'github', identity.providerUserId]
      );

      const updated = await client.query(
        `UPDATE public.users
         SET email_verified = true
         WHERE id = $1
         RETURNING id, email, name, role, email_verified`,
        [user.id]
      );

      await client.query('COMMIT');

      return {
        status: 'signed_in',
        user: updated.rows[0]
      };
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        discard = true;
      }

      throw new Error('OAuth database operation failed.');
    } finally {
      client.release(discard);
    }
  },

  async createUser(email, name, passwordHash) {
    const { rows } = await pool.query(
      `INSERT INTO public.users
         (email, name, password_hash, role, email_verified)
       VALUES ($1, $2, $3, 'member', false)
       ON CONFLICT (LOWER(email)) DO NOTHING
       RETURNING id, email, name, role, email_verified`,
      [email, name, passwordHash]
    );

    return rows[0] || null;
  },

  async findUserByEmail(email) {
    const { rows } = await pool.query(
      `SELECT id, email, name, password_hash, role, email_verified
       FROM public.users
       WHERE LOWER(email) = LOWER($1)`,
      [email]
    );

    return rows[0] || null;
  },

  async findUserById(id) {
    const { rows } = await pool.query(
      `SELECT id, email, name, role, email_verified
       FROM public.users
       WHERE id = $1`,
      [id]
    );

    return rows[0] || null;
  },

  async healthCheck() {
    await pool.query('SELECT 1');
    return true;
  },

  async getEventById(id) {
    const { rows } = await pool.query(
      'SELECT * FROM events WHERE id = $1',
      [id]
    );
    return rows[0] || null;
  },

  async findEvents(query) {
    const q = `%${query || ''}%`;

    const { rows } = await pool.query(
      `SELECT events.*,
         GREATEST(
           events.capacity - (
             SELECT COUNT(*)::int
             FROM registrations
             WHERE registrations.event_id = events.id
           ), 0
         ) AS remaining_places
       FROM events
       WHERE title ILIKE $1
          OR description ILIKE $1
          OR location ILIKE $1
       ORDER BY date ASC`,
      [q]
    );

    return rows;
  },

  async isUserRegistered(userId, eventId) {
    const { rows } = await pool.query(
      'SELECT 1 FROM registrations WHERE user_id = $1 AND event_id = $2',
      [userId, eventId]
    );
    return rows.length > 0;
  },

  async getRegistrationCount(eventId) {
    const { rows } = await pool.query(
      'SELECT COUNT(*) as count FROM registrations WHERE event_id = $1',
      [eventId]
    );
    return parseInt(rows[0].count, 10);
  },

  async createRegistration(userId, eventId) {
    const { rows } = await pool.query(
      'INSERT INTO registrations (user_id, event_id) VALUES ($1, $2) RETURNING *',
      [userId, eventId]
    );
    return rows[0];
  },

  async getEventAttendees(eventId) {
    const { rows } = await pool.query(
      `SELECT users.id, users.email, users.name
       FROM registrations
       JOIN users ON registrations.user_id = users.id
       WHERE registrations.event_id = $1`,
      [eventId]
    );
    return rows;
  },

  async recommendEvents(userId) {
    const { rows } = await pool.query(
      `SELECT DISTINCT events.*
       FROM events
       WHERE events.id NOT IN (
         SELECT event_id
         FROM registrations
         WHERE user_id = $1
       )
       AND events.date >= NOW()
       ORDER BY events.date ASC
       LIMIT 5`,
      [userId]
    );
    return rows;
  }
};
