/**
 * Configuration and environment variable validation.
 */

export function validateEnv() {
  const required = ['DATABASE_URL', 'SESSION_SECRET'];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    console.error(
      `Error: Missing required environment variable(s): ${missing.join(', ')}. ` +
      'Please ensure all required variables are set in your environment or .env file.'
    );
    process.exit(1);
  }
}
