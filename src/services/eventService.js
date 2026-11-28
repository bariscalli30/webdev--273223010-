/**
 * Service layer for club events and registrations.
 * Holds business rules for event registration, capacity checks, and duplicate detection.
 */

export class EventService {
  constructor(eventDataLayer) {
    this.db = eventDataLayer;
  }

  async registerForEvent(userId, eventId) {
    const event = await this.db.getEventById(eventId);
    if (!event) {
      const error = new Error('Event not found');
      error.status = 404;
      throw error;
    }

    const isAlreadyRegistered = await this.db.isUserRegistered(userId, eventId);
    if (isAlreadyRegistered) {
      const error = new Error(`User is already registered for event "${event.title}"`);
      error.status = 409;
      throw error;
    }

    const registrationCount = await this.db.getRegistrationCount(eventId);
    if (registrationCount >= event.capacity) {
      const error = new Error('This event is full');
      error.status = 409;
      throw error;
    }

    try {
      const registration = await this.db.createRegistration(userId, eventId);
      return { success: true, registration, event };
    } catch (dbErr) {
      if (dbErr.code === '23505') {
        const error = new Error(`User is already registered for event "${event.title}"`);
        error.status = 409;
        throw error;
      }
      throw dbErr;
    }
  }

  async findEvents(query = '') {
    if (this.db && typeof this.db.findEvents === 'function') {
      return await this.db.findEvents(query);
    }
    return [];
  }

  async getEventAttendees(eventId, user) {
    if (!user) {
      const error = new Error('Unauthorized');
      error.status = 401;
      throw error;
    }
    const event = await this.db.getEventById(eventId);
    if (!event) {
      const error = new Error('Event not found');
      error.status = 404;
      throw error;
    }
    if (this.db && typeof this.db.getEventAttendees === 'function') {
      return await this.db.getEventAttendees(eventId);
    }
    return [];
  }

  async recommendEvents(userId) {
    if (!userId) {
      const error = new Error('Unauthorized');
      error.status = 401;
      throw error;
    }
    if (this.db && typeof this.db.recommendEvents === 'function') {
      return await this.db.recommendEvents(userId);
    }
    return [];
  }
}