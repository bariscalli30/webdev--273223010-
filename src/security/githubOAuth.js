import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000;

export class OAuthError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function randomToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function tokensMatch(first, second) {
  if (
    typeof first !== 'string' ||
    typeof second !== 'string'
  ) {
    return false;
  }

  const a = Buffer.from(first);
  const b = Buffer.from(second);

  return a.length === b.length &&
    crypto.timingSafeEqual(a, b);
}

export function getGitHubConfig(env = process.env) {
  const clientId = env.GITHUB_CLIENT_ID;
  const clientSecret = env.GITHUB_CLIENT_SECRET;
  const callbackUrl = env.GITHUB_CALLBACK_URL;

  if (!clientId || !clientSecret || !callbackUrl) {
    return null;
  }

  let url;

  try {
    url = new URL(callbackUrl);
  } catch {
    throw new OAuthError(
      'Invalid GitHub callback configuration.',
      500
    );
  }

  if (
    url.protocol !== 'https:' ||
    url.pathname !== '/auth/github/callback' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new OAuthError(
      'Invalid GitHub callback configuration.',
      500
    );
  }

  return {
    clientId,
    clientSecret,
    callbackUrl
  };
}

export function beginGitHubOAuth(session, config) {
  const state = randomToken();
  const verifier = randomToken();

  const challenge = crypto
    .createHash('sha256')
    .update(verifier)
    .digest('base64url');

  session.githubOAuth = {
    state,
    verifier,
    createdAt: Date.now()
  };

  const url = new URL(
    'https://github.com/login/oauth/authorize'
  );

  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.callbackUrl,
    scope: 'read:user user:email',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256'
  }).toString();

  return url.toString();
}

export function consumeGitHubState(session, state) {
  const pending = session?.githubOAuth;

  if (session) {
    delete session.githubOAuth;
  }

  if (
    !pending ||
    !Number.isFinite(pending.createdAt) ||
    Date.now() < pending.createdAt ||
    Date.now() - pending.createdAt > STATE_TTL_MS ||
    !tokensMatch(pending.state, state) ||
    typeof pending.verifier !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(pending.verifier)
  ) {
    throw new OAuthError(
      'Invalid or expired GitHub sign-in request.'
    );
  }

  return pending.verifier;
}

async function requestJson(fetchImpl, url, options) {
  try {
    const response = await fetchImpl(url, {
      ...options,
      redirect: 'error',
      signal: AbortSignal.timeout(8000)
    });

    if (!response.ok) {
      throw new Error('Provider request failed.');
    }

    return await response.json();
  } catch {
    throw new OAuthError(
      'GitHub sign-in is temporarily unavailable.',
      502
    );
  }
}

export async function exchangeGitHubCode(
  config,
  code,
  verifier,
  fetchImpl = globalThis.fetch
) {
  if (
    typeof code !== 'string' ||
    !code ||
    code.length > 2048 ||
    typeof verifier !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(verifier)
  ) {
    throw new OAuthError(
      'Invalid GitHub authorization code.'
    );
  }

  const result = await requestJson(
    fetchImpl,
    'https://github.com/login/oauth/access_token',
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        code,
        redirect_uri: config.callbackUrl,
        code_verifier: verifier
      })
    }
  );

  if (
    result?.error ||
    typeof result?.access_token !== 'string' ||
    !result.access_token
  ) {
    throw new OAuthError(
      'GitHub authorization could not be completed.'
    );
  }

  return result.access_token;
}

export async function fetchGitHubIdentity(
  accessToken,
  fetchImpl = globalThis.fetch
) {
  const options = {
    method: 'GET',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${accessToken}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'Club-Events'
    }
  };

  const profile = await requestJson(
    fetchImpl,
    'https://api.github.com/user',
    options
  );

  const emails = await requestJson(
    fetchImpl,
    'https://api.github.com/user/emails',
    options
  );

  if (
    !Number.isSafeInteger(profile?.id) ||
    profile.id <= 0 ||
    !Array.isArray(emails)
  ) {
    throw new OAuthError(
      'Invalid GitHub profile response.'
    );
  }

  const primaryEmail = emails.find(item =>
    item?.primary === true &&
    item.verified === true &&
    typeof item.email === 'string'
  );

  const email = primaryEmail?.email
    .trim()
    .toLowerCase();

  if (
    !email ||
    email.length > 255 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw new OAuthError(
      'A verified primary GitHub email is required.'
    );
  }

  const name = (
    typeof profile.name === 'string'
      ? profile.name.trim()
      : ''
  ) || (
    typeof profile.login === 'string'
      ? profile.login.trim()
      : ''
  ) || 'GitHub User';

  return {
    provider: 'github',
    providerUserId: String(profile.id),
    email,
    name: name.slice(0, 255),
    emailVerified: true
  };
}
