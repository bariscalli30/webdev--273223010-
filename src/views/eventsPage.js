
function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderEventsPage(events, query = '') {
  const cards = events.map((event) => {
    const date = new Date(event.date).toLocaleString('en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Europe/Sofia'
    });

    const remaining = Number(event.remaining_places);

    return `
      <article class="event-card">
        <div class="card-banner">CLUB EVENT</div>

        <div class="card-content">
          <h2>${escapeHtml(event.title)}</h2>

          <p class="description">
            ${escapeHtml(event.description)}
          </p>

          <p><strong>Date:</strong> ${escapeHtml(date)}</p>

          <p>
            <strong>Location:</strong>
            ${escapeHtml(event.location || 'To be announced')}
          </p>

          <p>
            <strong>Capacity:</strong>
            ${escapeHtml(event.capacity)}
          </p>

          <div class="availability ${remaining === 0 ? 'full' : ''}">
            ${remaining === 0
              ? 'Fully booked'
              : Number.isFinite(remaining)
                ? `${remaining} places available`
                : 'Availability unknown'}
          </div>
        </div>
      </article>
    `;
  }).join('');

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport"
        content="width=device-width, initial-scale=1.0">

  <title>Club Events | Discover Events</title>

  <style>
    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      font-family: Arial, sans-serif;
      background: #f1f5f9;
      color: #0f172a;
      line-height: 1.6;
    }

    header {
      background: #172554;
      color: white;
      padding: 20px 24px;
    }

    .header-content {
      max-width: 1100px;
      margin: auto;
      font-size: 24px;
      font-weight: bold;
    }

    main {
      max-width: 1100px;
      margin: 40px auto;
      padding: 0 20px;
      min-height: 75vh;
    }

    h1 {
      font-size: clamp(28px, 4vw, 36px);
      line-height: 1.2;
      margin-bottom: 8px;
    }

    .subtitle {
      color: #475569;
      margin-bottom: 24px;
    }

    .search-form {
      margin: 24px 0 32px;
    }

    label {
      display: block;
      font-weight: bold;
      margin-bottom: 8px;
    }

    .search-row {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
    }

    input {
      flex: 1;
      min-width: 0;
      width: 100%;
      padding: 12px;
      min-height: 44px;
      border: 1px solid #64748b;
      border-radius: 8px;
      font-size: 16px;
      background: white;
    }

    button {
      background: #1d4ed8;
      color: white;
      border: none;
      padding: 12px 24px;
      min-height: 44px;
      border-radius: 8px;
      font-size: 16px;
      cursor: pointer;
    }

    button:hover {
      background: #1e40af;
    }

    :focus-visible {
      outline: 3px solid #2563eb;
      outline-offset: 4px;
    }

    .event-grid {
      display: grid;
      grid-template-columns:
        repeat(auto-fit, minmax(min(100%, 280px), 1fr));
      gap: 24px;
    }

    .event-card {
      background: white;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      overflow: hidden;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
    }

    .card-banner {
      background: #dbeafe;
      color: #1e40af;
      padding: 24px;
      font-weight: bold;
      letter-spacing: 2px;
    }

    .card-content {
      padding: 24px;
      overflow-wrap: anywhere;
    }

    .card-content h2 {
      margin-top: 0;
      font-size: 22px;
    }

    .description {
      color: #475569;
    }

    .availability {
      margin-top: 20px;
      padding: 10px 14px;
      border-radius: 8px;
      background: #dcfce7;
      color: #166534;
      font-weight: bold;
    }

    .availability.full {
      background: #fee2e2;
      color: #991b1b;
    }

    .empty-state {
      background: white;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      padding: 48px 24px;
      text-align: center;
    }

    footer {
      text-align: center;
      padding: 24px;
      background: #e2e8f0;
      color: #475569;
    }

    @media (max-width: 480px) {
      main {
        margin-top: 24px;
      }

      .search-row {
        flex-direction: column;
      }

      button {
        width: 100%;
      }
    }
  </style>
</head>

<body>
  <header>
    <div class="header-content">Club Events</div>
  </header>

  <main>
    <h1>Discover upcoming events</h1>

    <p class="subtitle">
      Find and explore university club events.
    </p>

    <form class="search-form" method="GET" action="/events">
      <label for="search">Search events</label>

      <div class="search-row">
        <input
          id="search"
          name="q"
          type="search"
          placeholder="Search by title or location..."
          value="${escapeHtml(query)}"
        >

        <button type="submit">Search</button>
      </div>
    </form>

    <p>${events.length} event(s) found</p>

    ${events.length
      ? `<section class="event-grid" aria-label="Events">
           ${cards}
         </section>`
      : `<section class="empty-state">
           <h2>No events found</h2>
           <p>Try searching with a different keyword.</p>
         </section>`
    }
  </main>

  <footer>
    Club Events | University Community
  </footer>
</body>
</html>
  `;
}
