-- Migration 002: Authentication, Sessions, and OAuth Identities

-- 1. Check for case-insensitive email collisions in existing users before creating unique index
DO $$
DECLARE
    collision_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO collision_count
    FROM (
        SELECT LOWER(email)
        FROM users
        GROUP BY LOWER(email)
        HAVING COUNT(*) > 1
    ) duplicates;

    IF collision_count > 0 THEN
        RAISE EXCEPTION 'Migration failed: Case-insensitive email collisions detected in existing users table.';
    END IF;
END $$;

-- 2. Extend users table with roles and email verification status
ALTER TABLE users ADD COLUMN role VARCHAR(50) NOT NULL DEFAULT 'member';
ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT false;

-- Add role check constraint
ALTER TABLE users ADD CONSTRAINT check_user_role CHECK (role IN ('member', 'organizer'));

-- Create unique functional index on LOWER(email)
CREATE UNIQUE INDEX idx_users_lower_email ON users (LOWER(email));

-- 3. Create oauth_identities table
CREATE TABLE oauth_identities (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider VARCHAR(50) NOT NULL CHECK (length(trim(provider)) > 0),
    provider_user_id VARCHAR(255) NOT NULL CHECK (length(trim(provider_user_id)) > 0),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_provider_identity UNIQUE (provider, provider_user_id),
    CONSTRAINT unique_user_provider UNIQUE (user_id, provider)
);

-- 4. Create session table compatible with connect-pg-simple
CREATE TABLE "session" (
    sid VARCHAR NOT NULL PRIMARY KEY,
    sess JSON NOT NULL,
    expire TIMESTAMP(6) NOT NULL
);

CREATE INDEX "IDX_session_expire" ON "session" ("expire");
