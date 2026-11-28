
import pkg from 'pg';
const { Pool } = pkg;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

export const db = {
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
