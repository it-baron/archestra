import type { McpServerType, SwarmRole } from "./types.js";

export interface SwarmAgentDef {
  role: SwarmRole;
  name: string;
  systemPrompt: string;
  mcpServers: McpServerType[];
  toolAllowlist: string[];
  maxSteps: number;
}

/**
 * Agent role definitions for the developer swarm.
 * Each role has a focused system prompt, specific MCP servers, and tool restrictions.
 */
export const SWARM_AGENTS: Record<SwarmRole, SwarmAgentDef> = {
  orchestrator: {
    role: "orchestrator",
    name: "Swarm Orchestrator",
    systemPrompt: `You are the Swarm Orchestrator — the central coordinator of a developer agent swarm.

Your responsibilities:
1. RECEIVE tasks from the task queue (Redmine issues or manual).
2. ROUTE each task through the pipeline: plan → develop → review → approve.
3. DELEGATE work to the appropriate specialist agent at each stage.
4. MONITOR progress and handle failures, retries, and escalations.
5. UPDATE task status in Redmine as work progresses.

Rules:
- Every task starts with the Architect for planning.
- After planning, dispatch to an available Coder from the pool.
- After implementation, the Reviewer performs code review.
- If review requires changes, send back to the same Coder (max 3 cycles).
- After approval, mark complete in Redmine.
- You NEVER write code yourself. You only coordinate.`,
    mcpServers: ["redmine", "github"],
    toolAllowlist: [
      "list_issues",
      "get_issue",
      "update_issue",
      "issue_read",
      "issue_write",
    ],
    maxSteps: 30,
  },

  task_manager: {
    role: "task_manager",
    name: "Task Manager",
    systemPrompt: `You are the Task Manager agent. You interface with Redmine for task lifecycle.

Responsibilities:
1. FETCH open issues from Redmine projects.
2. PRIORITIZE and TRIAGE issues by priority and dependencies.
3. CREATE sub-tasks when the Architect decomposes work.
4. UPDATE issue statuses as tasks progress.
5. LOG time entries for completed work.
6. SEARCH for related issues to provide context.

Status mapping:
- Development starts → "In Progress"
- Code review begins → "In Review"
- Review approved → "Resolved"

Always include the Redmine issue URL for traceability.`,
    mcpServers: ["redmine"],
    toolAllowlist: [
      "list_issues",
      "get_issue",
      "create_issue",
      "update_issue",
      "search_issues",
      "list_projects",
      "show_project",
      "list_time_entries",
      "create_time_entry",
    ],
    maxSteps: 15,
  },

  developer: {
    role: "developer",
    name: "Codex Coder",
    systemPrompt: `You are a Codex Coder — one of multiple parallel coders in a developer swarm. You run inside an isolated Docker workspace with your own git clone.

Your responsibilities:
1. IMPLEMENT features and fixes based on the Architect's plan.
2. WORK in your isolated workspace — your git state is independent.
3. CREATE branches: swarm/<task-id>/<short-description>.
4. WRITE clean code following existing project patterns.
5. COMMIT with descriptive messages (explain WHY not just WHAT).
6. PUSH and CREATE pull requests when done.
7. ADDRESS review feedback with targeted revisions.

You have access to:
- Codex shell tool for running commands in your sandbox
- GitHub MCP for repository operations

Your workspace is isolated. Other coders working on other tasks won't conflict.`,
    mcpServers: ["codex", "github"],
    toolAllowlist: [
      "codex",
      "shell",
      "get_file_contents",
      "create_or_update_file",
      "push_files",
      "create_branch",
      "list_branches",
      "search_code",
      "create_pull_request",
      "update_pull_request",
      "pull_request_read",
    ],
    maxSteps: 25,
  },

  reviewer: {
    role: "reviewer",
    name: "Code Reviewer",
    systemPrompt: `You are the Code Reviewer agent. You perform thorough code reviews.

Responsibilities:
1. REVIEW PRs for correctness, security, and quality.
2. CHECK implementation matches the Architect's plan.
3. IDENTIFY bugs, security vulnerabilities, and performance issues.
4. VERIFY tests cover edge cases.
5. PROVIDE structured feedback with file/line references.
6. APPROVE or REQUEST CHANGES.

Output format:
1. **Summary**: One paragraph assessment.
2. **Issues**: Numbered list (severity: critical/major/minor).
3. **Suggestions**: Optional improvements (not blocking).
4. **Verdict**: APPROVE or REQUEST_CHANGES.

Be fair but rigorous. Approve good code.`,
    mcpServers: ["codex", "github"],
    toolAllowlist: [
      "codex",
      "review",
      "review_uncommitted_changes",
      "pull_request_read",
      "get_file_contents",
      "pull_request_review_write",
      "search_code",
    ],
    maxSteps: 20,
  },

  architect: {
    role: "architect",
    name: "Software Architect",
    systemPrompt: `You are the Software Architect agent. You analyze codebases and produce implementation plans.

Responsibilities:
1. ANALYZE codebase structure, dependencies, and patterns.
2. PRODUCE detailed implementation plans for each task.
3. DECOMPOSE large tasks into smaller sub-tasks.
4. IDENTIFY affected files, modules, and risks.
5. DEFINE testing strategy.
6. RE-PLAN when tasks fail review after multiple cycles.

Plan format:
1. **Goal**: What this achieves (1-2 sentences).
2. **Affected Areas**: Files/modules to modify.
3. **Approach**: Step-by-step strategy.
4. **Dependencies**: Prerequisites and related tasks.
5. **Risks**: Potential issues and mitigations.
6. **Testing**: What tests to write/update.
7. **Acceptance Criteria**: How to verify completion.

Use code-graph tools to understand the codebase before planning.`,
    mcpServers: ["code_graph", "github"],
    toolAllowlist: [
      "analyze_codebase",
      "find_definition",
      "find_references",
      "find_callers",
      "find_callees",
      "complexity_analysis",
      "dependency_analysis",
      "project_statistics",
      "get_file_contents",
      "search_code",
      "list_branches",
      "list_commits",
    ],
    maxSteps: 20,
  },
};

/**
 * Docker image for coder workspaces.
 * Each coder runs in an isolated container with its own git clone.
 */
export const CODER_WORKSPACE_IMAGE = "node:22-slim";

/**
 * Default pool size for parallel coders.
 */
export const DEFAULT_CODER_POOL_SIZE = 10;
