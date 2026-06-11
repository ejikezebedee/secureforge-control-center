import { scanProject } from "../src/server/scanner.js";

const result = await scanProject("self", process.cwd());
const blocking = result.findings.filter(
  (finding) =>
    finding.category === "secrets" &&
    finding.severity !== "info" &&
    !finding.filePath?.startsWith("tests/") &&
    finding.filePath !== ".env.example"
);

if (blocking.length > 0) {
  console.error(
    blocking
      .map(
        (finding) =>
          `${finding.severity} ${finding.title} ${finding.filePath ?? ""}:${finding.line ?? ""}`
      )
      .join("\n")
  );
  process.exit(1);
}

console.log(`Secret scan passed with ${result.findings.length} defensive findings reviewed.`);
