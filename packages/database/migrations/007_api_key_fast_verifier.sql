-- API secrets are server-generated 256-bit random values, not human passwords.
-- Keep the legacy scrypt verifier; lazily upgrade existing keys after successful authentication.
ALTER TABLE partner_credentials ADD COLUMN fast_verifier text;
