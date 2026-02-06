import type {
  ArchestraMcpServer,
  ArchestraProfile,
  ArchestraTool,
} from "./types.js";
import { createLogger } from "./logger.js";

const log = createLogger("archestra-client");

/**
 * REST client for the Archestra Platform API.
 * This is the swarm's interface to Archestra — all agent management,
 * MCP server registration, and tool execution goes through this client.
 */
export class ArchestraClient {
  private baseUrl: string;
  private token: string;

  constructor(baseUrl: string, token: string) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.token = token;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Profile (Agent) Management
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Create an agent profile in Archestra.
   */
  async createProfile(
    name: string,
    labels?: Array<{ key: string; value: string }>,
  ): Promise<ArchestraProfile> {
    log.info({ name }, "Creating Archestra profile");
    const res = await this.request("POST", "/api/agents", {
      name,
      labels: labels ?? [
        { key: "swarm", value: "true" },
        { key: "swarm-role", value: name.toLowerCase().replace(/\s+/g, "-") },
      ],
    });
    log.info({ profileId: res.id, name }, "Profile created");
    return res as ArchestraProfile;
  }

  /**
   * List all agent profiles.
   */
  async listProfiles(): Promise<ArchestraProfile[]> {
    const res = await this.request("GET", "/api/agents");
    return (res as { data: ArchestraProfile[] }).data ?? (res as ArchestraProfile[]);
  }

  /**
   * Find a profile by name. Returns undefined if not found.
   */
  async findProfileByName(name: string): Promise<ArchestraProfile | undefined> {
    const profiles = await this.listProfiles();
    return profiles.find(
      (p) => p.name.toLowerCase() === name.toLowerCase(),
    );
  }

  // ─────────────────────────────────────────────────────────────────────────
  // MCP Server Management
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * List installed MCP servers.
   */
  async listMcpServers(): Promise<ArchestraMcpServer[]> {
    const res = await this.request("GET", "/api/mcp-servers");
    return (res as { data: ArchestraMcpServer[] }).data ?? (res as ArchestraMcpServer[]);
  }

  /**
   * Get tools available for an MCP server.
   */
  async getMcpServerTools(mcpServerId: string): Promise<ArchestraTool[]> {
    const res = await this.request(
      "GET",
      `/api/mcp-servers/${mcpServerId}/tools`,
    );
    return (res as { data: ArchestraTool[] }).data ?? (res as ArchestraTool[]);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Tool Assignment
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Assign a tool to a profile.
   */
  async assignToolToProfile(
    profileId: string,
    toolId: string,
    mcpServerId?: string,
  ): Promise<void> {
    log.debug({ profileId, toolId }, "Assigning tool to profile");
    await this.request("POST", `/api/agents/${profileId}/tools`, {
      toolId,
      ...(mcpServerId && {
        credentialSourceMcpServerId: mcpServerId,
        executionSourceMcpServerId: mcpServerId,
      }),
    });
  }

  /**
   * Bulk assign tools to profiles.
   */
  async bulkAssignTools(
    assignments: Array<{
      profileId: string;
      toolId: string;
      mcpServerId?: string;
    }>,
  ): Promise<void> {
    log.info(
      { count: assignments.length },
      "Bulk assigning tools to profiles",
    );

    // Use individual assignments since the bulk endpoint may vary
    for (const assignment of assignments) {
      try {
        await this.assignToolToProfile(
          assignment.profileId,
          assignment.toolId,
          assignment.mcpServerId,
        );
      } catch (err) {
        log.warn(
          {
            profileId: assignment.profileId,
            toolId: assignment.toolId,
            error: err instanceof Error ? err.message : String(err),
          },
          "Failed to assign tool (may already be assigned)",
        );
      }
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // MCP Gateway — Execute tool calls through agent profiles
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Initialize an MCP session for a profile.
   */
  async mcpInitialize(profileId: string): Promise<string> {
    const sessionId = `swarm-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

    await this.request(
      "POST",
      `/v1/mcp/${profileId}`,
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: {
            name: "archestra-swarm",
            version: "0.1.0",
          },
        },
      },
      { "mcp-session-id": sessionId },
    );

    log.info({ profileId, sessionId }, "MCP session initialized");
    return sessionId;
  }

  /**
   * List tools available to a profile through the MCP Gateway.
   */
  async mcpListTools(
    profileId: string,
    sessionId: string,
  ): Promise<Array<{ name: string; description?: string }>> {
    const res = await this.request(
      "POST",
      `/v1/mcp/${profileId}`,
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: {},
      },
      { "mcp-session-id": sessionId },
    );

    const result = res as { result?: { tools: Array<{ name: string; description?: string }> } };
    return result.result?.tools ?? [];
  }

  /**
   * Call an MCP tool through the gateway.
   */
  async mcpCallTool(
    profileId: string,
    sessionId: string,
    toolName: string,
    args: Record<string, unknown>,
  ): Promise<unknown> {
    log.debug({ profileId, toolName }, "Calling MCP tool");

    const res = await this.request(
      "POST",
      `/v1/mcp/${profileId}`,
      {
        jsonrpc: "2.0",
        id: Date.now(),
        method: "tools/call",
        params: {
          name: toolName,
          arguments: args,
        },
      },
      { "mcp-session-id": sessionId },
    );

    const result = res as {
      result?: { content: Array<{ type: string; text: string }> };
      error?: { message: string };
    };

    if (result.error) {
      throw new Error(`MCP tool error: ${result.error.message}`);
    }

    return result.result;
  }

  /**
   * Close an MCP session.
   */
  async mcpCloseSession(profileId: string): Promise<void> {
    try {
      await this.request("DELETE", `/v1/mcp/sessions/${profileId}`);
      log.debug({ profileId }, "MCP session closed");
    } catch {
      // Session may already be expired
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Cost Limits
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Create a token cost limit for a profile.
   */
  async createLimit(
    profileId: string,
    limitValue: number,
    models: string[],
  ): Promise<void> {
    log.info({ profileId, limitValue }, "Creating cost limit");
    await this.request("POST", "/api/limits", {
      entityType: "agent",
      entityId: profileId,
      limitType: "token_cost",
      limitValue,
      model: models,
    });
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Health Check
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Check if Archestra is reachable.
   */
  async healthCheck(): Promise<boolean> {
    try {
      await this.request("GET", "/api/features");
      return true;
    } catch {
      return false;
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // HTTP Primitives
  // ─────────────────────────────────────────────────────────────────────────

  private async request(
    method: string,
    path: string,
    body?: unknown,
    extraHeaders?: Record<string, string>,
  ): Promise<unknown> {
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...extraHeaders,
    };

    const res = await fetch(url, {
      method,
      headers,
      ...(body && { body: JSON.stringify(body) }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Archestra API ${method} ${path} failed: ${res.status} ${res.statusText} ${text}`,
      );
    }

    const contentType = res.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      return res.json();
    }

    return {};
  }
}
