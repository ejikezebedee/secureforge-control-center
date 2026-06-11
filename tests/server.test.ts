import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.js";
import { auditFindings, scanProject } from "../src/server/scanner.js";
import { JsonStore } from "../src/server/storage.js";

async function fixture() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "secureforge-fixture-"));
  await writeFile(path.join(dir, "package.json"), JSON.stringify({ scripts: { test: "echo ok" } }));
  const fakeSecret = "sf_test_" + "fixture_value_" + "1234567890";
  await writeFile(path.join(dir, ".env"), `TEST_ONLY_API_KEY=${fakeSecret}`);
  await writeFile(path.join(dir, "README.md"), "# fixture");
  await writeFile(path.join(dir, ".gitignore"), "node_modules\ndist\n.env\n");
  return dir;
}

async function authed(tmp: string) {
  const app = createApp(new JsonStore(path.join(tmp, "data")));
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: "admin", password: "change-this-demo-only-password" })
    .expect(200);
  return agent;
}

describe("SecureForge API and scan engine", () => {
  it("rejects protected routes before authentication", async () => {
    const app = createApp(
      new JsonStore(await mkdtemp(path.join(os.tmpdir(), "secureforge-data-")))
    );
    await request(app).get("/api/projects").expect(401);
  });

  it("creates a project, scans, updates finding status, logs audit, and reports", async () => {
    const tmp = await fixture();
    const agent = await authed(tmp);
    const project = (
      await agent.post("/api/projects").send({ name: "Fixture Project", path: tmp }).expect(201)
    ).body;
    const scan = (await agent.post(`/api/projects/${project.id}/scan`).expect(201)).body;
    expect(scan.findings.length).toBeGreaterThan(0);
    const finding = scan.findings[0];
    await agent.patch(`/api/findings/${finding.id}`).send({ status: "accepted-risk" }).expect(200);
    const audit = (await agent.get("/api/audit-log").expect(200)).body;
    expect(audit.some((event: any) => event.eventType === "finding status changed")).toBe(true);
    const report = await agent.post(`/api/projects/${project.id}/reports/security`).expect(200);
    expect(report.text).toContain("Project Security Report");
  });

  it("redacts secret values and never returns the full fixture secret", async () => {
    const tmp = await fixture();
    const result = await scanProject("project", tmp);
    const secretFinding = result.findings.find(
      (finding) => finding.category === "secrets" && finding.redactedPreview
    );
    expect(secretFinding?.redactedPreview).toContain("[REDACTED]");
    expect(JSON.stringify(result)).not.toContain("sf_test_" + "fixture_value_" + "1234567890");
  });

  it("parses npm audit JSON into classified dependency findings", () => {
    const findings = auditFindings({
      vulnerabilities: { demo: { name: "demo", severity: "critical" } }
    });
    expect(findings[0].severity).toBe("critical");
  });

  it("reports but does not execute dangerous patterns or delete files", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "secureforge-danger-"));
    const target = path.join(tmp, "keep.txt");
    await writeFile(
      path.join(tmp, "index.js"),
      "import { exec } from 'child_process'; exec('rm -rf ./keep.txt');"
    );
    await writeFile(target, "safe");
    const result = await scanProject("project", tmp);
    expect(result.findings.some((finding) => finding.title.includes("child_process"))).toBe(true);
    expect(await readFile(target, "utf8")).toBe("safe");
  });

  it("does not scan external targets", async () => {
    await expect(scanProject("project", "https://example.com/repo")).rejects.toThrow(
      "External targets"
    );
  });

  it("does not return raw stack traces to clients", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "secureforge-error-"));
    const agent = await authed(tmp);
    const project = (
      await agent.post("/api/projects").send({ name: "Bad", path: path.join(tmp, "missing") })
    ).body;
    const res = await agent.post(`/api/projects/${project.id}/scan`).expect(500);
    expect(JSON.stringify(res.body)).not.toContain("at ");
    expect(JSON.stringify(res.body)).not.toContain(tmp);
  });
});
