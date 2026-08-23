# Security Policy

## Reporting a vulnerability

Please report security vulnerabilities privately to the repository maintainer, [vincenzo-afk](https://github.com/vincenzo-afk), through GitHub’s private vulnerability-reporting or security-advisory flow when it is enabled for this repository. If that private flow is unavailable, contact the maintainer through the GitHub profile before opening a public issue.

Include the affected component, a concise description, reproduction steps that do not expose real user data or credentials, and any suggested mitigation. Do not publish API keys, session tokens, database URLs, email addresses, recordings, or other private material in an issue or pull request.

There is no guaranteed response time or service-level agreement. The maintainer will assess reports as capacity permits.

## Supported versions

Only the current `main` branch is maintained by this repository. There are no published release branches or version-support guarantees at this time.

## Security practices

MAYA currently uses the following protections in code:

- Supabase email-link verification establishes the user identity.
- A signed first-party session cookie is used for subsequent authenticated requests.
- Protected tRPC procedures require an authenticated user.
- User-owned database reads and writes are scoped by the authenticated user ID.
- Procedure inputs are validated with Zod.
- Server-only Supabase and Groq credentials are kept out of the browser bundle.
- Voice-note payloads are limited before storage and transcription.

These controls do not replace secure deployment configuration. Keep `SUPABASE_SECRET_KEY`, `GROQ_API_KEY`, `DATABASE_URL`, and `JWT_SECRET` in the deployment provider’s secret manager or environment settings. Never commit `.env` files, credentials, private user content, or production session material.
