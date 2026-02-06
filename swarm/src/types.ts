import { z } from "zod";

// =============================================================================
// MCP Server Definitions
// =============================================================================

export const McpServerTypeSchema = z.enum([
  "redmine",
  "github",
  "codex",
  "code_graph",
]);
export type McpServerType = z.infer<typeof McpServerTypeSchema>;

export const McpServerConfigSchema = z.object({
  type: McpServerTypeSchema,
  name: z.string(),
  package: z.string(),
  transport: z.enum(["stdio", "streamable-http"]).default("stdio"),
  args: z.array(z.string()).default([]),
  env: z.record(z.string(), z.string()).default({}),
  readOnly: z.boolean().default(false),
});
export type McpServerConfig = z.infer<typeof McpServerConfigSchema>;

// =============================================================================
// Agent Roles
// =============================================================================

export const SwarmRoleSchema = z.enum([
  "orchestrator",
  "task_manager",
  "developer",
  "reviewer",
  "architect",
]);
export type SwarmRole = z.infer<typeof SwarmRoleSchema>;

// =============================================================================
// Workflow Stages
// =============================================================================

export const WorkflowStageSchema = z.enum([
  "plan",
  "decompose",
  "develop",
  "review",
  "revise",
  "approve",
  "complete",
  "failed",
]);
export type WorkflowStage = z.infer<typeof WorkflowStageSchema>;

export const TaskPrioritySchema = z.enum(["low", "normal", "high", "urgent"]);
export type TaskPriority = z.infer<typeof TaskPrioritySchema>;

export const TaskStatusSchema = z.enum([
  "pending",
  "in_progress",
  "review",
  "revision_needed",
  "approved",
  "completed",
  "failed",
]);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

// =============================================================================
// Swarm Task
// =============================================================================

export interface SwarmTask {
  id: string;
  externalId?: string;
  externalSource?: "redmine" | "github";
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  stage: WorkflowStage;
  assignedRole?: SwarmRole;
  context: Record<string, unknown>;
  architecturePlan?: string;
  implementationSummary?: string;
  reviewFeedback?: string;
  reviewCycles: number;
  maxReviewCycles: number;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

// =============================================================================
// Swarm State
// =============================================================================

export type SwarmStatus = "idle" | "running" | "paused" | "stopped" | "error";

export interface LogEntry {
  timestamp: string;
  level: "info" | "warn" | "error" | "debug";
  role?: SwarmRole;
  taskId?: string;
  stage?: WorkflowStage;
  message: string;
}

export interface SwarmState {
  status: SwarmStatus;
  activeTasks: SwarmTask[];
  completedTasks: SwarmTask[];
  failedTasks: SwarmTask[];
  taskQueue: SwarmTask[];
  log: LogEntry[];
  metrics: {
    totalTasksProcessed: number;
    totalReviewCycles: number;
    averageCompletionStages: number;
    startedAt?: string;
    lastActivityAt?: string;
  };
}

// =============================================================================
// Archestra API Types
// =============================================================================

export interface ArchestraProfile {
  id: string;
  name: string;
  teams: Array<{ id: string; name: string }>;
  labels: Array<{ key: string; value: string }>;
}

export interface ArchestraMcpServer {
  id: string;
  name: string;
  catalogId?: string;
}

export interface ArchestraTool {
  id: string;
  name: string;
  description?: string;
  mcpServerId: string;
}

// =============================================================================
// Stage Transition
// =============================================================================

export interface StageTransition {
  from: WorkflowStage;
  to: WorkflowStage;
  executor: SwarmRole;
  condition?: string;
}

// =============================================================================
// Swarm Config
// =============================================================================

export interface SwarmConfig {
  name: string;
  archestraUrl: string;
  archestraToken: string;
  redmineUrl: string;
  redmineApiKey: string;
  redmineProject: string;
  githubToken: string;
  githubRepo: string;
  githubToolsets: string;
  openaiApiKey: string;
  maxConcurrentTasks: number;
  autoFetchTasks: boolean;
}
