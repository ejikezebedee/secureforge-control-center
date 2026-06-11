import express from "express";
import cookieParser from "cookie-parser";
import { nanoid } from "nanoid";
import { z } from "zod";
import { login, attachSession, logout, requireAuth, actor } from "./auth.js";
import { JsonStore } from "./storage.js";
import { scanProject } from "./scanner.js";
import { executiveSummaryReport, githubReadinessReport, projectSecurityReport } from "./reports.js";
import { findingUpdateSchema, projectCreateSchema } from "../shared/schema.js";

export function createApp(store = new JsonStore()) {
  const app = express();
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  const safe =
    (handler: express.RequestHandler): express.RequestHandler =>
    async (req, res, next) => {
      try {
        await Promise.resolve(handler(req, res, next));
      } catch (error) {
        await store.audit({
          actor: actor(req),
          eventType: "system error",
          entityType: "system",
          entityId: "api",
          metadata: { route: req.path }
        });
        res.status(500).json({
          error:
            error instanceof Error
              ? error.message.replace(/\/[^\s"]+/g, "[path]")
              : "Request failed."
        });
      }
    };

  app.get("/api/health", (_req, res) =>
    res.json({ ok: true, service: "secureforge-control-center" })
  );

  app.post(
    "/api/auth/login",
    safe((req, res) => {
      const body = z.object({ username: z.string(), password: z.string() }).safeParse(req.body);
      if (!body.success) return res.status(400).json({ error: "Invalid login request." });
      const sessionId = login(body.data.username, body.data.password);
      if (!sessionId) return res.status(401).json({ error: "Invalid credentials." });
      attachSession(res, sessionId);
      return res.json({
        ok: true,
        demoCredential: "Demo-only local admin credential must be changed."
      });
    })
  );

  app.post("/api/auth/logout", (req, res) => {
    logout(req, res);
    res.json({ ok: true });
  });

  app.use("/api", requireAuth);

  app.get(
    "/api/dashboard",
    safe(async (_req, res) => {
      const state = await store.load();
      const latest = state.scans[0];
      res.json({
        projects: state.projects.length,
        findings: state.findings.length,
        latestScan: latest,
        counts: latest?.summary ?? { critical: 0, high: 0, medium: 0, low: 0, info: 0 },
        statuses: {
          dependencyAudit: latest?.summary.dependencyAudit ?? "not-run",
          secretScan: latest?.summary.secretScan ?? "not-run",
          configurationRisk: latest?.summary.configurationRisk ?? "not-run",
          documentationReadiness: latest?.summary.documentationReadiness ?? "not-run",
          githubReadiness: latest?.summary.githubReadiness ?? "not-run"
        }
      });
    })
  );

  app.get(
    "/api/projects",
    safe(async (_req, res) => res.json((await store.load()).projects))
  );

  app.post(
    "/api/projects",
    safe(async (req, res) => {
      const body = projectCreateSchema.safeParse(req.body);
      if (!body.success) return res.status(400).json({ error: "Invalid project." });
      const stamp = new Date().toISOString();
      const project = { id: nanoid(), createdAt: stamp, updatedAt: stamp, ...body.data };
      await store.mutate((state) => state.projects.unshift(project));
      await store.audit({
        actor: actor(req),
        eventType: "project created",
        entityType: "project",
        entityId: project.id,
        metadata: { name: project.name }
      });
      res.status(201).json(project);
    })
  );

  app.post(
    "/api/projects/:id/scan",
    safe(async (req, res) => {
      const state = await store.load();
      const project = state.projects.find((item) => item.id === req.params.id);
      if (!project) return res.status(404).json({ error: "Project not found." });
      await store.audit({
        actor: actor(req),
        eventType: "scan started",
        entityType: "project",
        entityId: project.id,
        metadata: {}
      });
      const result = await scanProject(project.id, project.path);
      await store.mutate((draft) => {
        draft.scans.unshift(result.scan);
        draft.findings = draft.findings
          .filter((f) => f.projectId !== project.id)
          .concat(result.findings);
      });
      await store.audit({
        actor: actor(req),
        eventType: "scan completed",
        entityType: "scan",
        entityId: result.scan.id,
        severity:
          result.scan.summary.critical > 0
            ? "critical"
            : result.scan.summary.high > 0
              ? "high"
              : "info",
        metadata: { findings: result.findings.length }
      });
      res.status(201).json(result);
    })
  );

  app.get(
    "/api/findings",
    safe(async (_req, res) => res.json((await store.load()).findings))
  );
  app.get(
    "/api/findings/:id",
    safe(async (req, res) => {
      const finding = (await store.load()).findings.find((item) => item.id === req.params.id);
      if (!finding) return res.status(404).json({ error: "Finding not found." });
      return res.json(finding);
    })
  );
  app.patch(
    "/api/findings/:id",
    safe(async (req, res) => {
      const body = findingUpdateSchema.safeParse(req.body);
      if (!body.success) return res.status(400).json({ error: "Invalid finding update." });
      const updated = await store.mutate((state) => {
        const finding = state.findings.find((item) => item.id === req.params.id);
        if (!finding) return undefined;
        Object.assign(finding, body.data, { updatedAt: new Date().toISOString() });
        return finding;
      });
      if (!updated) return res.status(404).json({ error: "Finding not found." });
      await store.audit({
        actor: actor(req),
        eventType: "finding status changed",
        entityType: "finding",
        entityId: updated.id,
        severity: updated.severity,
        metadata: { status: updated.status }
      });
      res.json(updated);
    })
  );

  app.get(
    "/api/policies",
    safe(async (_req, res) => res.json((await store.load()).policyRules))
  );
  app.patch(
    "/api/policies/:id",
    safe(async (req, res) => {
      const body = z
        .object({ enabled: z.boolean().optional(), severity: z.string().optional() })
        .safeParse(req.body);
      if (!body.success) return res.status(400).json({ error: "Invalid policy rule." });
      const rule = await store.mutate((state) => {
        const found = state.policyRules.find((item) => item.id === req.params.id);
        if (found) Object.assign(found, body.data);
        return found;
      });
      if (!rule) return res.status(404).json({ error: "Policy not found." });
      await store.audit({
        actor: actor(req),
        eventType: "policy rule changed",
        entityType: "policy",
        entityId: rule.id,
        metadata: body.data
      });
      res.json(rule);
    })
  );

  app.get(
    "/api/audit-log",
    safe(async (_req, res) => res.json((await store.load()).auditLog))
  );

  app.post(
    "/api/projects/:id/reports/:kind",
    safe(async (req, res) => {
      const state = await store.load();
      const project = state.projects.find((item) => item.id === req.params.id);
      if (!project) return res.status(404).json({ error: "Project not found." });
      const scan = state.scans.find((item) => item.projectId === project.id);
      const findings = state.findings.filter((item) => item.projectId === project.id);
      const report =
        req.params.kind === "github"
          ? githubReadinessReport(project, scan)
          : req.params.kind === "executive"
            ? executiveSummaryReport(project, scan, findings)
            : projectSecurityReport(project, scan, findings);
      await store.audit({
        actor: actor(req),
        eventType: "report generated",
        entityType: "project",
        entityId: project.id,
        metadata: { kind: req.params.kind }
      });
      res.type("text/markdown").send(report);
    })
  );

  return app;
}
