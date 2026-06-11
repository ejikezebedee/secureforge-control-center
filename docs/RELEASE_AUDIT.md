# Release Audit

## Checklist

- No `.env` committed.
- No private keys or real tokens committed.
- No private absolute paths in buyer-facing docs.
- No `node_modules`, `dist`, logs, or local runtime databases committed.
- `npm audit --audit-level=moderate` passes.
- Typecheck, lint, format, tests, build, and `scan:secrets` pass.
- Smoke test confirms health, login, project creation, scan, remediation update, and report generation.

## Verdict

Run the final verification suite before public push. Do not publish with open critical or high findings.
