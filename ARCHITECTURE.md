# Architecture

SecureForge is a TypeScript full-stack application.

- Frontend: React and Vite dashboard.
- Backend: Express API with Zod validation.
- Auth: bcrypt password hash and HTTP-only local session cookie.
- Storage: local JSON with atomic write/rename.
- Scanner: defensive local filesystem inspection only.
- Reports: Markdown generation from stored scan state.

The scan engine does not execute project code. It reads local text files, checks release artifacts, parses `npm audit --json` output for Node projects, redacts suspected secrets, and stores finding metadata.
