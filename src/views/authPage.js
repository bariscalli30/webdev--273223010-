function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderAuthPage(
  mode,
  { csrfToken = '', message = '', user = null, githubEnabled = false } = {}
) {
  const isRegister = mode === 'register';
  const isLink = mode === 'link';
  const isAccount = mode === 'account';

  const title = isAccount
    ? 'My account'
    : isRegister
      ? 'Create account'
      : isLink
        ? 'Link your GitHub account'
        : 'Sign in';

  const tokenField = `
    <input type="hidden" name="_csrf"
      value="${escapeHtml(csrfToken)}">
  `;

  const feedback = message
    ? `<div class="feedback" role="alert">
        ${escapeHtml(message)}
       </div>`
    : '';

  const content = isAccount
    ? `
      <p>Welcome, ${escapeHtml(user?.name)}.</p>

      <dl>
        <dt>Email address</dt>
        <dd>${escapeHtml(user?.email)}</dd>

        <dt>Role</dt>
        <dd>${escapeHtml(user?.role)}</dd>

        <dt>Email verified</dt>
        <dd>${user?.email_verified ? 'Yes' : 'No'}</dd>
      </dl>

      <a class="back-link" href="/events">
        Browse events
      </a> | <a href="/event-draft">AI Event Draft</a>

      <form method="post" action="/logout">
        ${tokenField}
        <button type="submit">Sign out</button>
      </form>
    `
    : `
      <form method="post"
        action="${isLink ? '/auth/github/link' : isRegister ? '/register' : '/login'}">

        ${isLink ? `
          <p>Sign in with your existing account to securely link GitHub.</p>
        ` : ''}

        ${tokenField}

        ${isRegister ? `
          <label for="name">Full name</label>
          <input id="name" name="name"
            autocomplete="name"
            maxlength="255" required>
        ` : ''}

        <label for="email">Email address</label>
        <input id="email" name="email" type="email"
          autocomplete="username"
          maxlength="255" required>

        <label for="password">Password</label>
        <input id="password" name="password"
          type="password"
          autocomplete="${isRegister
            ? 'new-password'
            : 'current-password'}"
          minlength="${isRegister ? 12 : 1}"
          maxlength="1024" required>

        ${isRegister ? `
          <p class="hint">
            Use at least 12 characters.
          </p>
        ` : ''}

        <button type="submit">${escapeHtml(title)}</button>
      </form>

      ${githubEnabled && !isRegister && !isLink ? `
        <div class="oauth-divider">or</div>

        <form method="post" action="/auth/github/start">
          ${tokenField}
          <button type="submit" class="github-button">
            Continue with GitHub
          </button>
        </form>
      ` : ''}

      <p class="footer">
        ${isRegister
          ? 'Already have an account? <a href="/login">Sign in</a>'
          : 'New here? <a href="/register">Create an account</a>'}
      </p>
    `;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport"
    content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} | Club Events</title>

  <style>
    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      font-family: Arial, sans-serif;
      background: #f1f5f9;
      color: #172033;
      line-height: 1.6;
    }

    header {
      background: #172554;
      color: white;
      padding: 18px 24px;
    }

    header a {
      color: white;
      text-decoration: none;
      font-size: 20px;
      font-weight: bold;
    }

    main {
      width: calc(100% - 32px);
      max-width: 440px;
      margin: 40px auto;
      padding: 28px;
      background: white;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
    }

    h1 {
      margin: 0 0 24px;
      font-size: 26px;
      line-height: 1.3;
    }

    label {
      display: block;
      font-weight: bold;
      margin: 16px 0 6px;
    }

    input {
      width: 100%;
      min-height: 44px;
      padding: 10px 12px;
      border: 1px solid #64748b;
      border-radius: 6px;
      font: inherit;
    }

    button {
      width: 100%;
      min-height: 44px;
      margin-top: 24px;
      padding: 12px;
      border: 0;
      border-radius: 6px;
      background: #1d4ed8;
      color: white;
      font: inherit;
      font-weight: bold;
      cursor: pointer;
    }

    button:hover {
      background: #1e40af;
    }

    a {
      color: #1d4ed8;
    }

    a:focus-visible,
    input:focus-visible,
    button:focus-visible {
      outline: 3px solid #2563eb;
      outline-offset: 3px;
    }

    .oauth-divider {
      text-align: center;
      color: #475569;
      margin-top: 20px;
    }

    .github-button {
      background: #24292f;
      margin-top: 12px;
    }

    .github-button:hover {
      background: #111827;
    }

    .hint,
    .footer {
      font-size: 14px;
      color: #475569;
    }

    .footer {
      text-align: center;
      margin-top: 24px;
    }

    .feedback {
      border: 1px solid #b91c1c;
      background: #fef2f2;
      color: #991b1b;
      padding: 12px;
      border-radius: 6px;
      margin-bottom: 16px;
    }

    dt {
      font-weight: bold;
      margin-top: 12px;
    }

    dd {
      margin: 0;
      overflow-wrap: anywhere;
    }

    .back-link {
      display: inline-block;
      margin-top: 16px;
      padding: 10px 0;
    }

    @media (max-width: 480px) {
      main {
        margin-top: 24px;
        padding: 20px;
      }
    }
  </style>
</head>

<body>
  <header>
    <a href="/events">Club Events</a>
  </header>

  <main>
    <h1>${escapeHtml(title)}</h1>
    ${feedback}
    ${content}
  </main>
</body>
</html>`;
}
