import type { McpServerConfig, McpServerType } from "./types.js";

/**
 * Default MCP server configurations for the swarm.
 *
 * Servers:
 *  - redmine:    @onozaty/redmine-mcp-server  (task management)
 *  - github:     github/github-mcp-server      (code & PR management)
 *  - codex:      codex-mcp-server              (AI code review + coding)
 *  - code_graph: code-graph-mcp               (architecture analysis)
 */
export const DEFAULT_MCP_SERVERS: Record<McpServerType, McpServerConfig> = {
  redmine: {
    type: "redmine",
    name: "Redmine Task Manager",
    package: "@onozaty/redmine-mcp-server",
    transport: "stdio",
    args: [],
    env: {
      REDMINE_URL: "",
      REDMINE_API_KEY: "",
    },
    readOnly: false,
  },
  github: {
    type: "github",
    name: "GitHub MCP Server",
    package: "ghcr.io/github/github-mcp-server",
    transport: "stdio",
    args: [],
    env: {
      GITHUB_PERSONAL_ACCESS_TOKEN: "",
      GITHUB_TOOLSETS: "repos,issues,pull_requests,actions,code_security",
    },
    readOnly: false,
  },
  codex: {
    type: "codex",
    name: "Codex Coder / Reviewer",
    package: "codex-mcp-server",
    transport: "stdio",
    args: [],
    env: {
      OPENAI_API_KEY: "",
    },
    readOnly: false,
  },
  code_graph: {
    type: "code_graph",
    name: "Code Graph Analyzer",
    package: "code-graph-mcp",
    transport: "stdio",
    args: [],
    env: {},
    readOnly: true,
  },
};

/**
 * Tool groups by server type — used for role-based tool assignment.
 */
export const MCP_TOOL_GROUPS: Record<McpServerType, string[]> = {
  redmine: [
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
  github: [
    "get_file_contents",
    "create_or_update_file",
    "push_files",
    "create_branch",
    "list_branches",
    "list_commits",
    "search_code",
    "create_pull_request",
    "list_pull_requests",
    "pull_request_read",
    "update_pull_request",
    "merge_pull_request",
    "pull_request_review_write",
    "actions_get",
    "actions_list",
    "get_job_logs",
  ],
  codex: [
    "codex",
    "review",
    "listSessions",
    "review_uncommitted_changes",
    "shell",
  ],
  code_graph: [
    "analyze_codebase",
    "find_definition",
    "find_references",
    "find_callers",
    "find_callees",
    "complexity_analysis",
    "dependency_analysis",
    "project_statistics",
  ],
};
