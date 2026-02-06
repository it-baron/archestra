import type { SwarmConfig } from "./types.js";

/**
 * Load swarm configuration from environment variables.
 */
export function loadConfig(): SwarmConfig {
  return {
    name: env("SWARM_NAME", "Developer Swarm"),
    archestraUrl: env("ARCHESTRA_URL", "http://localhost:9000"),
    archestraToken: env("ARCHESTRA_API_TOKEN"),
    redmineUrl: env("REDMINE_URL", ""),
    redmineApiKey: env("REDMINE_API_KEY", ""),
    redmineProject: env("REDMINE_PROJECT", ""),
    githubToken: env("GITHUB_PERSONAL_ACCESS_TOKEN", ""),
    githubRepo: env("GITHUB_REPO", ""),
    githubToolsets: env(
      "GITHUB_TOOLSETS",
      "repos,issues,pull_requests,actions,code_security",
    ),
    openaiApiKey: env("OPENAI_API_KEY", ""),
    maxConcurrentTasks: Number.parseInt(
      env("SWARM_MAX_CONCURRENT_TASKS", "3"),
      10,
    ),
    autoFetchTasks: env("SWARM_AUTO_FETCH_TASKS", "false") === "true",
  };
}

function env(key: string, defaultValue?: string): string {
  const value = process.env[key];
  if (value !== undefined) return value;
  if (defaultValue !== undefined) return defaultValue;
  throw new Error(`Missing required environment variable: ${key}`);
}

/**
 * Validate that all required credentials are present.
 */
export function validateConfig(config: SwarmConfig): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  if (!config.archestraUrl) errors.push("ARCHESTRA_URL is required");
  if (!config.archestraToken) errors.push("ARCHESTRA_API_TOKEN is required");

  // At least one MCP server must be configured
  const hasRedmine = config.redmineUrl && config.redmineApiKey;
  const hasGithub = config.githubToken;
  const hasCodex = config.openaiApiKey;

  if (!hasRedmine && !hasGithub && !hasCodex) {
    errors.push(
      "At least one MCP server must be configured (Redmine, GitHub, or Codex)",
    );
  }

  return { valid: errors.length === 0, errors };
}
