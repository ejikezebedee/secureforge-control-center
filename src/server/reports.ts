import type { Finding, Project, Scan } from "../shared/schema.js";

const verdict = (scan?: Scan) =>
  scan && scan.summary.critical === 0 && scan.summary.high === 0 ? "READY_WITH_REVIEW" : "BLOCKED";

export function projectSecurityReport(
  project: Project,
  scan: Scan | undefined,
  findings: Finding[]
): string {
  return `# Project Security Report: ${project.name}

Scan time: ${scan?.completedAt ?? "Not scanned"}

## Summary
- Critical: ${scan?.summary.critical ?? 0}
- High: ${scan?.summary.high ?? 0}
- Medium: ${scan?.summary.medium ?? 0}
- Low: ${scan?.summary.low ?? 0}
- Info: ${scan?.summary.info ?? 0}

## Findings
${findings.map((f) => `- ${f.severity.toUpperCase()} ${f.title} (${f.status}) ${f.filePath ?? ""}${f.line ? `:${f.line}` : ""}\n  Guidance: ${f.guidance}`).join("\n") || "- No findings recorded."}

## Accepted Risks
${
  findings
    .filter((f) => f.status === "accepted-risk")
    .map((f) => `- ${f.title}: ${f.notes ?? "No note supplied."}`)
    .join("\n") || "- None."
}

## Final Verdict
${verdict(scan)}
`;
}

export function githubReadinessReport(project: Project, scan: Scan | undefined): string {
  return `# GitHub Readiness Report: ${project.name}

- Secret scan result: ${scan?.summary.secretScan ?? "not-run"}
- Dependency audit result: ${scan?.summary.dependencyAudit ?? "not-run"}
- Docs readiness: ${scan?.summary.documentationReadiness ?? "not-run"}
- Ignored artifact status: ${scan?.summary.configurationRisk ?? "not-run"}
- Build/test verification checklist: run npm audit, typecheck, lint, format, tests, build, and scan:secrets.
- Public push verdict: ${verdict(scan)}
`;
}

export function executiveSummaryReport(
  project: Project,
  scan: Scan | undefined,
  findings: Finding[]
): string {
  const top = findings
    .filter((f) => f.status === "open")
    .slice(0, 5)
    .map((f) => `- ${f.severity.toUpperCase()}: ${f.title}`)
    .join("\n");
  return `# Executive Summary: ${project.name}

Risk level: ${scan?.summary.githubReadiness === "ready" ? "Controlled" : "Elevated"}

## Top Risks
${top || "- No open risks."}

## Business Impact
Open critical/high findings can block safe public release and create credential, compliance, or trust exposure.

## Recommended Next Steps
Resolve open critical/high items, document accepted risk, rerun scans, and generate a final readiness report.
`;
}
