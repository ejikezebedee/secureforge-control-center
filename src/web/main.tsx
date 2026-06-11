import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ClipboardCheck,
  FileText,
  Gauge,
  KeyRound,
  ListChecks,
  LogOut,
  ScanLine,
  Settings,
  ShieldCheck,
  Siren,
  Wrench
} from "lucide-react";
import type { Finding, PolicyRule, Project, Scan } from "../shared/schema";
import "./styles.css";

type Dashboard = {
  projects: number;
  findings: number;
  latestScan?: Scan;
  counts: Record<string, number>;
  statuses: Record<string, string>;
};

async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(options.headers ?? {}) },
    ...options
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({ error: "Request failed" }))).error);
  const type = res.headers.get("content-type") ?? "";
  return (type.includes("text/markdown") ? await res.text() : await res.json()) as T;
}

function Login({ onLogin }: { onLogin: () => void }) {
  const [error, setError] = useState("");
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username: data.get("username"), password: data.get("password") })
      });
      onLogin();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
    }
  }
  return (
    <main className="login-shell">
      <section className="login-panel">
        <div className="brand-mark">
          <ShieldCheck />
        </div>
        <h1>SecureForge Control Center</h1>
        <p>
          Local-first defensive release readiness for teams that need proof before they publish.
        </p>
        <form onSubmit={submit}>
          <input name="username" defaultValue="admin" aria-label="Username" />
          <input
            name="password"
            defaultValue="change-this-demo-only-password"
            type="password"
            aria-label="Password"
          />
          <button>Unlock local console</button>
          {error ? <strong className="error">{error}</strong> : null}
        </form>
      </section>
    </main>
  );
}

function App() {
  const [authed, setAuthed] = useState(false);
  const [view, setView] = useState("overview");
  const [dashboard, setDashboard] = useState<Dashboard | undefined>();
  const [projects, setProjects] = useState<Project[]>([]);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [policies, setPolicies] = useState<PolicyRule[]>([]);
  const [report, setReport] = useState("");
  const [selected, setSelected] = useState<Finding | undefined>();
  const [message, setMessage] = useState("");

  async function refresh() {
    setDashboard(await api<Dashboard>("/api/dashboard"));
    setProjects(await api<Project[]>("/api/projects"));
    setFindings(await api<Finding[]>("/api/findings"));
    setPolicies(await api<PolicyRule[]>("/api/policies"));
  }

  useEffect(() => {
    if (authed) refresh().catch(() => setAuthed(false));
  }, [authed]);

  const nav = [
    ["overview", Gauge, "Overview"],
    ["scan", ScanLine, "Project Scan"],
    ["findings", Siren, "Findings"],
    ["detail", ClipboardCheck, "Finding Detail"],
    ["remediation", Wrench, "Remediation"],
    ["policies", ListChecks, "Policy Rules"],
    ["reports", FileText, "Audit Reports"],
    ["settings", Settings, "Settings"],
    ["readiness", ShieldCheck, "Readiness"]
  ] as const;

  const latestProject = projects[0];
  const severity = ["critical", "high", "medium", "low", "info"];
  const openFindings = findings.filter((item) => item.status === "open");
  const verdict = dashboard?.statuses.githubReadiness === "ready" ? "READY" : "BLOCKED";

  async function createProject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await api("/api/projects", {
      method: "POST",
      body: JSON.stringify({ name: data.get("name"), path: data.get("path") })
    });
    setMessage("Project registered.");
    await refresh();
  }

  async function runScan(project: Project) {
    await api(`/api/projects/${project.id}/scan`, { method: "POST" });
    setMessage("Scan completed.");
    await refresh();
  }

  async function updateFinding(id: string, status: string) {
    const updated = await api<Finding>(`/api/findings/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status, notes: `Marked ${status} from dashboard.` })
    });
    setSelected(updated);
    await refresh();
  }

  async function generate(kind: string) {
    if (!latestProject) return;
    setReport(
      await api<string>(`/api/projects/${latestProject.id}/reports/${kind}`, { method: "POST" })
    );
  }

  const body = useMemo(() => {
    if (view === "scan") {
      return (
        <section className="panel">
          <h2>Project Scan</h2>
          <form className="grid-form" onSubmit={createProject}>
            <input name="name" placeholder="Project name" required />
            <input name="path" placeholder="./path-to-local-project" required />
            <button>Register</button>
          </form>
          <div className="list">
            {projects.map((project) => (
              <article key={project.id}>
                <span>
                  <strong>{project.name}</strong>
                  <small>{project.path}</small>
                </span>
                <button onClick={() => runScan(project)}>Run scan</button>
              </article>
            ))}
          </div>
        </section>
      );
    }
    if (view === "findings") {
      return (
        <section className="panel">
          <h2>Findings</h2>
          <div className="finding-table">
            {findings.map((finding) => (
              <button
                key={finding.id}
                className={`finding-row ${finding.severity}`}
                onClick={() => {
                  setSelected(finding);
                  setView("detail");
                }}
              >
                <b>{finding.severity}</b>
                <span>{finding.title}</span>
                <small>{finding.status}</small>
              </button>
            ))}
          </div>
        </section>
      );
    }
    if (view === "detail") {
      return (
        <section className="panel">
          <h2>Finding Detail</h2>
          {selected ? (
            <div className="detail">
              <b className={`badge ${selected.severity}`}>{selected.severity}</b>
              <h3>{selected.title}</h3>
              <p>{selected.guidance}</p>
              <code>
                {selected.filePath ?? "project"}
                {selected.line ? `:${selected.line}` : ""}
              </code>
              <code>{selected.redactedPreview ?? "No sensitive preview stored."}</code>
              <div className="actions">
                {["open", "accepted-risk", "fixed", "false-positive"].map((status) => (
                  <button key={status} onClick={() => updateFinding(selected.id, status)}>
                    {status}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p>Select a finding to inspect.</p>
          )}
        </section>
      );
    }
    if (view === "remediation") {
      return (
        <section className="panel">
          <h2>Remediation Tracker</h2>
          {openFindings.map((finding) => (
            <article className="work-item" key={finding.id}>
              <b>{finding.title}</b>
              <span>{finding.guidance}</span>
              <button onClick={() => updateFinding(finding.id, "fixed")}>Mark fixed</button>
            </article>
          ))}
        </section>
      );
    }
    if (view === "policies") {
      return (
        <section className="panel">
          <h2>Policy Rules</h2>
          {policies.map((policy) => (
            <article className="work-item" key={policy.id}>
              <b>{policy.name}</b>
              <span>
                {policy.category} / {policy.severity}
              </span>
              <small>{policy.enabled ? "enabled" : "disabled"}</small>
            </article>
          ))}
        </section>
      );
    }
    if (view === "reports") {
      return (
        <section className="panel reports">
          <h2>Audit Reports</h2>
          <div className="actions">
            {["security", "github", "executive"].map((kind) => (
              <button key={kind} onClick={() => generate(kind)}>
                {kind}
              </button>
            ))}
          </div>
          <pre>{report || "Generate a Markdown report."}</pre>
        </section>
      );
    }
    if (view === "settings") {
      return (
        <section className="panel">
          <h2>Settings</h2>
          <p>
            Local JSON storage, HTTP-only session cookies, demo-only credential, and no external
            target scanning.
          </p>
          <button
            onClick={() => api("/api/auth/logout", { method: "POST" }).then(() => setAuthed(false))}
          >
            <LogOut size={16} /> Logout
          </button>
        </section>
      );
    }
    if (view === "readiness") {
      return (
        <section className="readiness">
          <ShieldCheck />
          <h2>GitHub Readiness: {verdict}</h2>
          <p>
            Critical and high findings must be resolved or formally accepted before public push.
          </p>
        </section>
      );
    }
    return (
      <section className="overview-grid">
        {severity.map((level) => (
          <article key={level} className={`metric ${level}`}>
            <span>{level}</span>
            <strong>{dashboard?.counts[level] ?? 0}</strong>
          </article>
        ))}
        {Object.entries(dashboard?.statuses ?? {}).map(([name, value]) => (
          <article key={name} className="status-card">
            <Activity />
            <span>{name}</span>
            <strong>{value}</strong>
          </article>
        ))}
      </section>
    );
  }, [view, dashboard, projects, findings, policies, selected, report]);

  if (!authed) return <Login onLogin={() => setAuthed(true)} />;

  return (
    <main className="app-shell">
      <aside>
        <div className="logo">
          <KeyRound /> SecureForge
        </div>
        {nav.map(([key, Icon, label]) => (
          <button key={key} className={view === key ? "active" : ""} onClick={() => setView(key)}>
            <Icon size={17} /> {label}
          </button>
        ))}
      </aside>
      <section className="workspace">
        <header>
          <div>
            <span>Local-first defensive console</span>
            <h1>Release Security Posture</h1>
          </div>
          <strong className={verdict === "READY" ? "ready" : "blocked"}>{verdict}</strong>
        </header>
        {message ? <p className="toast">{message}</p> : null}
        {body}
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
