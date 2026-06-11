import { execFile } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { nanoid } from "nanoid";
import type { Finding, Scan, Severity, SeverityCounts } from "../shared/schema.js";

const execFileAsync = promisify(execFile);
const ignoredDirs = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  "coverage",
  "secureforge-data"
]);
const textExt = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".json",
  ".md",
  ".txt",
  ".env",
  ".example",
  ".yml",
  ".yaml",
  ".html",
  ".css"
]);
const privatePathPattern = new RegExp("(?:/(?:root|home)/[A-Za-z0-9_-]+/|C:\\\\Users\\\\)");
const privateKeyPattern = new RegExp(
  "-{5}" + "BEGIN " + "(RSA |EC |OPENSSH |DSA )?" + "PRIVATE " + "KEY" + "-{5}",
  "i"
);

type Detected = Omit<Finding, "id" | "projectId" | "scanId" | "status" | "createdAt" | "updatedAt">;

const now = () => new Date().toISOString();
const counts = (): SeverityCounts => ({ critical: 0, high: 0, medium: 0, low: 0, info: 0 });

function redact(value: string): string {
  const compact = value.replace(/\s+/g, " ").trim();
  if (compact.length <= 12) return "[REDACTED]";
  return `${compact.slice(0, 4)}...[REDACTED]...${compact.slice(-4)}`;
}

function toFinding(projectId: string, scanId: string, item: Detected): Finding {
  const stamp = now();
  return {
    id: nanoid(),
    projectId,
    scanId,
    status: "open",
    createdAt: stamp,
    updatedAt: stamp,
    ...item
  };
}

async function walk(root: string, dir = root): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!ignoredDirs.has(entry.name)) files.push(...(await walk(root, full)));
      continue;
    }
    files.push(full);
  }
  return files;
}

async function exists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

function lineFindings(relative: string, content: string): Detected[] {
  const findings: Detected[] = [];
  const rules: Array<{
    title: string;
    category: string;
    severity: Severity;
    re: RegExp;
    guidance: string;
  }> = [
    {
      title: "Private key material detected",
      category: "secrets",
      severity: "critical",
      re: privateKeyPattern,
      guidance: "Remove the private key, rotate credentials, and commit only placeholders."
    },
    {
      title: "API key pattern detected",
      category: "secrets",
      severity: "high",
      re: /(api[_-]?key|secret|token)\s*[:=]\s*['"]?[A-Za-z0-9_-]{16,}/i,
      guidance: "Move the value to local environment configuration and rotate it."
    },
    {
      title: "Hardcoded demo credential pattern",
      category: "secrets",
      severity: /demo|fixture|test/i.test(content) ? "info" : "critical",
      re: /(password|passwd|pwd)\s*[:=]\s*['"]?(admin|password|changeme|123456)/i,
      guidance: "Use clearly marked demo-only credentials or remove hardcoded credentials."
    },
    {
      title: "Private absolute path detected",
      category: "release-safety",
      severity: "medium",
      re: privatePathPattern,
      guidance: "Replace private machine paths with ./ relative paths or documented variables."
    },
    {
      title: "Raw server error exposure pattern",
      category: "api-safety",
      severity: "medium",
      re: /(res\.send|res\.json)\s*\(\s*(err|error|.*stack)/,
      guidance: "Return safe error messages and log sensitive details only locally."
    },
    {
      title: "Risky child_process usage",
      category: "code-risk",
      severity: "high",
      re: /child_process|exec\(|spawn\(/,
      guidance: "Validate inputs, avoid shell execution, and use allowlisted commands only."
    },
    {
      title: "Risky filesystem delete/write pattern",
      category: "code-risk",
      severity: "high",
      re: /(rmSync|unlinkSync|rmdirSync|writeFileSync)\(/,
      guidance: "Review destructive or write operations and enforce dry-run safeguards."
    },
    {
      title: "Insecure cookie setting",
      category: "api-safety",
      severity: "high",
      re: /httpOnly\s*:\s*false|secure\s*:\s*false/,
      guidance: "Use HTTP-only cookies and secure cookies in production deployments."
    },
    {
      title: "Missing input validation pattern",
      category: "api-safety",
      severity: "high",
      re: /app\.(post|put|patch)\([^]*?req\.body(?![^]*?(z\.|safeParse|parse\())/m,
      guidance: "Validate request input with Zod or an equivalent schema."
    },
    {
      title: "Public deployment warning",
      category: "release-safety",
      severity: "medium",
      re: /(TODO:?\s*security|debug\s*=\s*true|NODE_ENV\s*=\s*development)/i,
      guidance: "Resolve public deployment warnings before release."
    }
  ];
  const lines = content.split(/\r?\n/);
  for (const rule of rules) {
    lines.forEach((line, index) => {
      const match = line.match(rule.re);
      if (match) {
        findings.push({
          title: rule.title,
          category: rule.category,
          severity: rule.severity,
          filePath: relative,
          line: index + 1,
          redactedPreview: redact(match[0]),
          guidance: rule.guidance
        });
      }
    });
  }
  return findings;
}

async function npmAudit(projectPath: string): Promise<Detected[]> {
  if (!(await exists(path.join(projectPath, "package.json")))) return [];
  try {
    const { stdout } = await execFileAsync("npm", ["audit", "--json"], {
      cwd: projectPath,
      timeout: 20000,
      maxBuffer: 1024 * 1024
    });
    const report = JSON.parse(stdout || "{}");
    return auditFindings(report);
  } catch (error: any) {
    const report = JSON.parse(error.stdout || "{}");
    return auditFindings(report);
  }
}

export function auditFindings(report: any): Detected[] {
  const vulnerabilities = Object.values(report.vulnerabilities ?? {}) as any[];
  return vulnerabilities.map((vuln) => ({
    title: `Dependency vulnerability: ${vuln.name}`,
    category: "dependencies",
    severity: (vuln.severity === "critical" ? "critical" : "high") as Severity,
    guidance: `Upgrade or replace ${vuln.name}; review npm audit remediation guidance.`,
    redactedPreview: `${vuln.name}:${vuln.severity}`
  }));
}

export async function scanProject(
  projectId: string,
  projectPath: string
): Promise<{ scan: Scan; findings: Finding[] }> {
  if (/^https?:\/\//i.test(projectPath)) {
    throw new Error("External targets are not allowed.");
  }
  const root = path.resolve(projectPath);
  if (!(await exists(root))) throw new Error("Project path does not exist.");
  const scanId = nanoid();
  const detected: Detected[] = [];

  if (await exists(path.join(root, ".env"))) {
    detected.push({
      title: "Real .env file committed",
      category: "secrets",
      severity: "critical",
      filePath: ".env",
      guidance: "Remove .env, rotate values, and provide .env.example only."
    });
  }
  if (await exists(path.join(root, "node_modules"))) {
    detected.push({
      title: "node_modules present in project tree",
      category: "release-safety",
      severity: "medium",
      filePath: "node_modules",
      guidance: "Do not commit dependency folders; rely on package lockfiles."
    });
  }
  for (const output of ["dist", "build", "logs"]) {
    if (await exists(path.join(root, output))) {
      detected.push({
        title: `Generated ${output} output present`,
        category: "release-safety",
        severity: "low",
        filePath: output,
        guidance: "Keep generated artifacts out of public source releases unless intentional."
      });
    }
  }

  const requiredDocs = ["README.md", "LICENSE", "SECURITY.md", ".env.example"];
  for (const doc of requiredDocs) {
    if (!(await exists(path.join(root, doc)))) {
      detected.push({
        title: `Missing ${doc}`,
        category: "documentation",
        severity: doc === "README.md" || doc === "LICENSE" ? "medium" : "medium",
        guidance: `Add ${doc} before public release.`
      });
    }
  }
  if (!(await exists(path.join(root, ".gitignore")))) {
    detected.push({
      title: "Missing .gitignore",
      category: "release-safety",
      severity: "medium",
      guidance: "Add .gitignore covering .env, node_modules, dist, logs, and local data."
    });
  } else {
    const gitignore = await readFile(path.join(root, ".gitignore"), "utf8");
    if (![".env", "node_modules", "dist"].every((item) => gitignore.includes(item))) {
      detected.push({
        title: "Weak .gitignore",
        category: "release-safety",
        severity: "medium",
        filePath: ".gitignore",
        guidance: "Ensure .gitignore excludes secrets, dependencies, build output, and logs."
      });
    }
  }

  for (const file of await walk(root)) {
    const relative = path.relative(root, file);
    const ext = path.extname(file);
    if (!textExt.has(ext) && relative !== ".env" && !relative.endsWith(".env.example")) continue;
    const content = await readFile(file, "utf8").catch(() => "");
    detected.push(...lineFindings(relative, content));
    if (
      relative === "package.json" &&
      /("preinstall"|"postinstall")\s*:\s*"[^"]*(curl|wget|rm -rf|bash)/.test(content)
    ) {
      detected.push({
        title: "Dangerous package lifecycle script",
        category: "dependencies",
        severity: "high",
        filePath: relative,
        guidance: "Remove shell-fetching or destructive lifecycle scripts."
      });
    }
  }
  detected.push(...(await npmAudit(root)));

  const findingRows = detected.map((item) => toFinding(projectId, scanId, item));
  const summary = counts();
  findingRows.forEach((finding) => (summary[finding.severity] += 1));
  const scan: Scan = {
    id: scanId,
    projectId,
    startedAt: now(),
    completedAt: now(),
    status: "completed",
    summary: {
      ...summary,
      dependencyAudit: findingRows.some((f) => f.category === "dependencies") ? "warning" : "pass",
      secretScan: findingRows.some((f) => f.category === "secrets" && f.severity !== "info")
        ? "fail"
        : "pass",
      configurationRisk: findingRows.some(
        (f) => f.category === "api-safety" || f.category === "code-risk"
      )
        ? "warning"
        : "pass",
      documentationReadiness: findingRows.some((f) => f.category === "documentation")
        ? "warning"
        : "pass",
      githubReadiness: summary.critical > 0 || summary.high > 0 ? "blocked" : "ready"
    }
  };
  return { scan, findings: findingRows };
}
