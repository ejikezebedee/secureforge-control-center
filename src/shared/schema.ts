import { z } from "zod";

export const severitySchema = z.enum(["critical", "high", "medium", "low", "info"]);
export const findingStatusSchema = z.enum(["open", "accepted-risk", "fixed", "false-positive"]);

export const projectCreateSchema = z.object({
  name: z.string().min(2).max(120),
  path: z.string().min(1).max(600)
});

export const findingUpdateSchema = z.object({
  status: findingStatusSchema.optional(),
  assignee: z.string().max(120).optional(),
  notes: z.string().max(2000).optional(),
  evidence: z.string().max(2000).optional()
});

export type Severity = z.infer<typeof severitySchema>;
export type FindingStatus = z.infer<typeof findingStatusSchema>;

export type Project = {
  id: string;
  name: string;
  path: string;
  createdAt: string;
  updatedAt: string;
};

export type Finding = {
  id: string;
  projectId: string;
  scanId: string;
  title: string;
  category: string;
  severity: Severity;
  status: FindingStatus;
  filePath?: string;
  line?: number;
  redactedPreview?: string;
  guidance: string;
  assignee?: string;
  notes?: string;
  evidence?: string;
  createdAt: string;
  updatedAt: string;
};

export type AuditEvent = {
  id: string;
  timestamp: string;
  actor: string;
  eventType: string;
  entityType: string;
  entityId: string;
  severity?: Severity;
  metadata: Record<string, unknown>;
};

export type Scan = {
  id: string;
  projectId: string;
  startedAt: string;
  completedAt?: string;
  status: "running" | "completed" | "failed";
  summary: SeverityCounts & {
    dependencyAudit: "pass" | "warning" | "not-run";
    secretScan: "pass" | "fail";
    configurationRisk: "pass" | "warning";
    documentationReadiness: "pass" | "warning";
    githubReadiness: "ready" | "blocked";
  };
};

export type SeverityCounts = Record<Severity, number>;

export type StoreState = {
  projects: Project[];
  scans: Scan[];
  findings: Finding[];
  auditLog: AuditEvent[];
  policyRules: PolicyRule[];
};

export type PolicyRule = {
  id: string;
  name: string;
  severity: Severity;
  category: string;
  enabled: boolean;
  guidance: string;
};
