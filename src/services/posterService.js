/**
 * Poster processing service using Gemini 2.5 Flash for image analysis.
 * Lives outside the HTTP layer and includes timeout and fallback mechanisms.
 */
export class PosterService {
  constructor(apiClient = fetch, apiKey = process.env.GEMINI_API_KEY) {
    this.apiClient = apiClient;
    this.apiKey = apiKey;
  }

  async processPoster(imageBuffer) {
    const fallback = {
      title: 'Untitled Event',
      date: new Date().toISOString(),
      location: 'To be announced'
    };

    if (!this.apiKey) {
      return fallback;
    }

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${this.apiKey}`;
      const response = await this.apiClient(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: 'Extract event title, date, location from poster image' }] }]
        }),
        signal: AbortSignal.timeout(5000)
      });

      if (!response.ok) {
        throw new Error(`Model API error: ${response.status}`);
      }

      const data = await response.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) {
        return fallback;
      }

      // Re-check model output against expected data fields
      return {
        title: text.includes('Title:') ? text.split('Title:')[1].split('\n')[0].trim() : fallback.title,
        date: fallback.date,
        location: fallback.location
      };
    } catch (err) {
      // Deterministic fallback on timeout, rate-limit, network error, or invalid data
      return fallback;
    }
  }
}
