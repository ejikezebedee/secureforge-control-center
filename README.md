# SecureForge Control Center

![SecureForge Control Center product cover](./assets/secureforge-product-cover.png)

SecureForge Control Center is a local-first defensive security posture, compliance, secret-scanning, and remediation management platform for developers, small businesses, and technical teams preparing software for public release.

It scans a local project folder, classifies findings, tracks remediation status, produces audit logs, and generates Markdown release-readiness reports.

## Allowed Use

- Local repository inspection
- Dependency audit parsing
- Secret and private path pattern scanning with redaction
- Insecure configuration detection
- Public-release readiness checks
- Security policy checks
- Report generation and evidence tracking

## Forbidden Use

SecureForge does not include malware, exploit code, credential theft, phishing, password cracking, bypass logic, destructive deletion, unauthorized network scanning, offensive payload generation, hidden automation, or third-party target scanning.

## Run Locally

```bash
npm install
npm run dev
```

Backend: `http://127.0.0.1:4317`  
Frontend: `http://127.0.0.1:5173`

Demo-only local admin:

- Username: `admin`
- Password: `change-this-demo-only-password`

Change the credential for real internal use.

## Tests and Verification

```bash
npm audit --audit-level=moderate
npm run typecheck
npm run lint
npm run format
npm test
npm run build
npm run scan:secrets
```

## Run a Scan

1. Log in locally.
2. Open Project Scan.
3. Register a local project folder path.
4. Run scan.
5. Review findings, update remediation status, and generate reports.

## Public GitHub Readiness Process

Before public push, confirm no `.env`, API keys, private keys, real tokens, private absolute paths, `node_modules`, build output, logs, or unsafe local databases are committed. Run all verification commands and review generated reports.

## Storage

MVP storage uses local JSON with atomic writes in `./secureforge-data`. It is suitable for local operation and demos. Upgrade path: replace `JsonStore` with SQLite/PostgreSQL while preserving the schema in `src/shared/schema.ts`.
