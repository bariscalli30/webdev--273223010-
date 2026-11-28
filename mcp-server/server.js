
import readline from 'node:readline';
import fs from 'node:fs';
import { EventService } from '../src/services/eventService.js';

const mockDataLayer = {
  async getEventById(id) {
    return { id, title: 'Sample Event', capacity: 10 };
  },

  async findEvents(query) {
    return [{ id: 1, title: 'Sample Event', query }];
  },

  async getEventAttendees(eventId) {
    return [{ id: 1, name: 'Alice' }];
  },

  async recommendEvents(userId) {
    return [{ id: 2, title: 'Recommended Event' }];
  }
};

const eventService = new EventService(mockDataLayer);

function send(reply) {
  process.stdout.write(JSON.stringify(reply) + '\n');
}

async function handle(msg) {
  if (msg.method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        protocolVersion: msg.params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: {
          name: 'club-events-mcp',
          version: '1.0.0'
        },
      },
    };
  }

  if (msg.method === 'notifications/initialized') {
    return null;
  }

  if (msg.method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        tools: [
          {
            name: 'find_lecture',
            description: 'Search for lectures by keyword, topic or lecture number to find relevant study materials.',
            inputSchema: {
              type: 'object',
              properties: {
                query: {
                  type: 'string',
                  description: 'Keyword to search in lectures'
                },
                number: {
                  type: 'integer',
                  description: 'Lecture number to search'
                }
              }
            }
          },
          {
            name: 'list_recent_messages',
            description: 'List recent chat messages or communication records stored in the system.',
            inputSchema: {
              type: 'object',
              properties: {}
            }
          },
          {
            name: 'find_event',
            description: 'Searches for club events by keyword, title, or date to help users discover relevant activities.',
            inputSchema: {
              type: 'object',
              properties: {
                query: {
                  type: 'string',
                  description: 'Keyword, title, or date to search events'
                }
              }
            }
          },
          {
            name: 'get_event_attendees',
            description: 'Retrieves the list of members registered for a specific club event to check capacity.',
            inputSchema: {
              type: 'object',
              properties: {
                eventId: {
                  type: 'integer',
                  description: 'ID of the event'
                }
              },
              required: ['eventId']
            }
          },
          {
            name: 'recommend_events',
            description: 'Suggests upcoming events to a user based on their past event participation history.',
            inputSchema: {
              type: 'object',
              properties: {
                userId: {
                  type: 'integer',
                  description: 'ID of the user'
                }
              },
              required: ['userId']
            }
          }
        ]
      }
    };
  }

  if (msg.method === 'tools/call') {
    const toolName = msg.params.name;
    const args = msg.params.arguments || {};
    const user = msg.params.user || {
      id: 1,
      role: 'organizer'
    };

    try {
      if (toolName === 'find_lecture') {
        const lectures = JSON.parse(
          fs.readFileSync('mcp-server/lectures.json', 'utf8')
        );

        let found = [];

        if (args.number !== undefined) {
          found = lectures.filter(
            l => l.number === args.number
          );
        } else {
          const query = (args.query || '').toLowerCase();

          found = lectures.filter(l =>
            l.title.toLowerCase().includes(query) ||
            (
              l.description &&
              l.description.toLowerCase().includes(query)
            )
          );
        }

        if (found.length === 0) {
          return {
            jsonrpc: '2.0',
            id: msg.id,
            result: {
              content: [
                {
                  type: 'text',
                  text: 'Lecture not found'
                }
              ],
              isError: true
            }
          };
        }

        return {
          jsonrpc: '2.0',
          id: msg.id,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify(found, null, 2)
              }
            ]
          }
        };
      }

      if (toolName === 'list_recent_messages') {
        return {
          jsonrpc: '2.0',
          id: msg.id,
          result: {
            content: [
              {
                type: 'text',
                text: 'No recent messages found.'
              }
            ]
          }
        };
      }

      if (toolName === 'find_event') {
        const query = args.query || '';

        const results = await eventService.findEvents(query);

        return {
          jsonrpc: '2.0',
          id: msg.id,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify(results, null, 2)
              }
            ]
          }
        };
      }

      if (toolName === 'get_event_attendees') {
        const eventId = args.eventId;

        const attendees =
          await eventService.getEventAttendees(eventId, user);

        return {
          jsonrpc: '2.0',
          id: msg.id,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify(attendees, null, 2)
              }
            ]
          }
        };
      }

      if (toolName === 'recommend_events') {
        const userId = args.userId || user.id;

        const recommendations =
          await eventService.recommendEvents(userId);

        return {
          jsonrpc: '2.0',
          id: msg.id,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify(recommendations, null, 2)
              }
            ]
          }
        };
      }

      return {
        jsonrpc: '2.0',
        id: msg.id,
        error: {
          code: -32602,
          message: 'Unknown tool'
        }
      };

    } catch (err) {
      return {
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          content: [
            {
              type: 'text',
              text: err.message
            }
          ],
          isError: true
        }
      };
    }
  }

  if (msg.id !== undefined) {
    return {
      jsonrpc: '2.0',
      id: msg.id,
      error: {
        code: -32601,
        message: 'Method not found'
      }
    };
  }

  return null;
}

const lines = readline.createInterface({
  input: process.stdin
});

lines.on('line', async (line) => {
  try {
    const parsed = JSON.parse(line);
    const reply = await handle(parsed);

    if (reply) {
      send(reply);
    }
  } catch (err) {
    console.error('Invalid JSON: ' + err.message);
  }
});
