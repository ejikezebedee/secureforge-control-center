# Threat Model

## Assets

- Local scan results.
- Audit history.
- Project metadata.
- Report content.

## Threats

- Accidental public release with committed secrets.
- Leaking private machine paths.
- Unsafe project scripts.
- Missing release documentation.
- Raw API errors exposing local details.

## Controls

- Redacted secret previews.
- Authenticated API routes.
- Safe error responses.
- Local-only scanner boundary.
- Audit log for status and policy changes.
