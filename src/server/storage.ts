import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import type { AuditEvent, StoreState } from "../shared/schema.js";

const defaultRules = [
  {
    id: "private-key",
    name: "Private key committed",
    severity: "critical",
    category: "secrets",
    enabled: true,
    guidance: "Remove the key, rotate it, and commit only safe examples."
  },
  {
    id: "env-file",
    name: "Real .env committed",
    severity: "critical",
    category: "secrets",
    enabled: true,
    guidance: "Remove .env from the repo, add .env.example, and rotate exposed values."
  },
  {
    id: "api-key",
    name: "API key pattern detected",
    severity: "high",
    category: "secrets",
    enabled: true,
    guidance: "Move credentials to local environment variables and rotate the key."
  },
  {
    id: "docs",
    name: "Public release documentation missing",
    severity: "medium",
    category: "documentation",
    enabled: true,
    guidance: "Add release, security, and setup documentation before public push."
  }
] as const;

const emptyState = (): StoreState => ({
  projects: [],
  scans: [],
  findings: [],
  auditLog: [],
  policyRules: defaultRules.map((rule) => ({ ...rule }))
});

export class JsonStore {
  private readonly dataDir: string;
  private readonly filePath: string;
  private state: StoreState | undefined;

  constructor(dataDir = process.env.SECUREFORGE_DATA_DIR ?? "./secureforge-data") {
    this.dataDir = path.resolve(dataDir);
    this.filePath = path.join(this.dataDir, "secureforge.json");
  }

  async load(): Promise<StoreState> {
    if (this.state) return this.state;
    await mkdir(this.dataDir, { recursive: true });
    try {
      this.state = JSON.parse(await readFile(this.filePath, "utf8")) as StoreState;
    } catch {
      this.state = emptyState();
      await this.save();
    }
    return this.state;
  }

  async save(): Promise<void> {
    if (!this.state) return;
    await mkdir(this.dataDir, { recursive: true });
    const temp = `${this.filePath}.tmp`;
    await writeFile(temp, `${JSON.stringify(this.state, null, 2)}\n`, "utf8");
    await rename(temp, this.filePath);
  }

  async mutate<T>(fn: (state: StoreState) => T): Promise<T> {
    const state = await this.load();
    const result = fn(state);
    await this.save();
    return result;
  }

  async audit(event: Omit<AuditEvent, "id" | "timestamp">): Promise<void> {
    await this.mutate((state) => {
      state.auditLog.unshift({ id: nanoid(), timestamp: new Date().toISOString(), ...event });
    });
  }
}
