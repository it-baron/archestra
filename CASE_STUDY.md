# Case Study: Archestra Swarm — Orchestrating AI Developer Teams via MCP

## Executive Summary

Archestra Swarm is a **standalone application** that orchestrates specialized AI agents — including a **pool of 10 parallel Codex coders in isolated Docker workspaces** — to execute the software development lifecycle. Built **on top of** the Archestra platform — consuming its REST API and MCP Gateway without any platform modifications — the swarm connects Redmine MCP, GitHub MCP, Codex MCP, and Code Graph MCP into a governed, observable, and secure development pipeline with 10× throughput.

---

## The Challenge

### Fragmented AI Development Tooling

Modern software teams use AI assistants for coding, but face four critical gaps:

1. **No coordination**: GitHub Copilot doesn't know what's in your Redmine backlog. ChatGPT doesn't know your codebase architecture. Each tool operates in isolation.

2. **No governance**: When AI writes code, who reviews it? When AI accesses your issue tracker, what data can it see? There are no built-in security boundaries between AI capabilities.

3. **No workflow**: AI tools respond to individual prompts, but software development follows a structured process: plan, implement, review, deliver. There is no orchestration layer.

4. **No parallelism**: Even when AI helps with implementation, it works serially — one task at a time. A 200-issue backlog still takes 200 sequential turns.

### The Real-World Scenario

A 10-person backend team:
- Uses **Redmine** for project management (200+ open issues)
- Uses **GitHub** for code hosting and PR workflows
- Wants AI to help with implementation, but needs review quality gates
- Needs full traceability: every code change must link back to an issue
- Cannot afford AI tools that bypass security policies
- Wants to **parallelize AI development** across multiple issues simultaneously

This team needs an **AI development team** — not one AI assistant, but a coordinated squad operating within their existing processes.

---

## The Solution: Archestra Swarm

### Key Architectural Decisions

> **The swarm does NOT modify the Archestra platform.**
> It is a standalone TypeScript application that consumes Archestra's public APIs.

> **The swarm spawns 10 parallel coders.**
> Each runs in an isolated Docker container with its own git clone, Codex MCP instance, and Archestra profile.

This means:
- Agents are created via `POST /api/agents` (including 10 coder profiles)
- MCP servers are connected via Archestra's MCP Gateway (including 10 Codex instances)
- Tool assignments use Archestra's profile system (per-coder scoping)
- Security is enforced by Archestra's policy engine (per-coder isolation)
- Observability comes from Archestra's OpenTelemetry integration (per-coder tracing)

### Architecture

```
┌───────────────────────────────────────────────────┐
│           ARCHESTRA SWARM (standalone app)         │
│                                                   │
│   CLI ──▶ Orchestrator ──▶ Coder Pool Manager     │
│              (state machine)    │                  │
│                                 ├─▶ Coder-1 🐳    │
│                                 ├─▶ Coder-2 🐳    │
│                                 ├─▶ ...            │
│                                 └─▶ Coder-10 🐳   │
└──────────────────┬────────────────────────────────┘
                   │  HTTP REST + MCP Gateway
                   ▼
┌───────────────────────────────────────────────────┐
│           ARCHESTRA PLATFORM (unchanged)          │
│                                                   │
│   Profiles │ MCP Gateway │ Policies │ Limits      │
└──────────────────┬────────────────────────────────┘
                   │
      ┌────────────┼─────────────┬────────────┐
      ▼            ▼             ▼            ▼
  Redmine MCP   GitHub MCP   Codex MCP   CodeGraph MCP
                             (×10)
```

### The Agents

**Task Manager** (Redmine MCP)
- Created as an Archestra profile with 9 Redmine tools
- Pulls open issues, normalizes priorities, updates statuses
- Creates sub-tasks when work is decomposed
- Logs time entries for completed work

**Architect** (Code Graph MCP + GitHub MCP)
- Created as an Archestra profile with 8 CodeGraph + 4 GitHub read tools
- Analyzes codebase using AST-based code graph tools (25+ language support)
- Produces structured implementation plans
- Decomposes large tasks into parallelizable sub-tasks for the coder pool

**Coder Pool — 10 Parallel Codex Coders** (Codex MCP + GitHub MCP)
- 10 Archestra profiles, each with Codex + GitHub write tools
- Each coder runs in an isolated `node:22-slim` Docker container
- Each container has its own git clone — branches never conflict
- Coders are assigned tasks from a queue and work simultaneously
- When a coder finishes, it's released back to the pool for the next task
- Branch naming: `swarm/<task-id>/<description>` — clean isolation

**Reviewer** (Codex MCP + GitHub MCP)
- Created as an Archestra profile with 4 Codex + 3 GitHub read tools
- Performs AI-powered code review via Codex on each coder's PR
- Checks correctness, security (OWASP top 10), and performance
- Approves or requests changes with structured feedback

### The Coder Pool in Detail

The coder pool is the core differentiator. Here's how it works:

**Container Lifecycle:**
```
PROVISION ──▶ AVAILABLE ──▶ ASSIGNED ──▶ DEVELOPING ──▶ REVISING ──▶ RELEASED ──▶ AVAILABLE
                                                           │                        ▲
                                                           └── (review approved) ───┘
```

1. **Provision**: On startup, the pool manager creates 10 Docker containers. Each gets:
   - A fresh `git clone` of the target repository
   - Its own Codex MCP server instance
   - Its own Archestra profile with scoped credentials
   - An isolated network namespace on `swarm-net`

2. **Assign**: When the Architect completes a plan, the orchestrator assigns tasks to available coders. If 5 tasks are ready and 5 coders are free, all 5 start simultaneously.

3. **Develop**: Each coder works independently in its container:
   - Creates a branch: `swarm/42/add-auth-middleware`
   - Implements the Architect's plan using Codex
   - Commits and pushes via GitHub MCP
   - Opens a pull request

4. **Review**: The Reviewer examines each PR independently. If changes are requested, the same coder revises (max 3 cycles).

5. **Release**: On approval, the coder's container is reset (`git clean -fdx && git checkout main && git pull`) and returned to the pool.

**Why Docker isolation matters:**
- Coder-3 working on authentication cannot see or affect Coder-7's payment refactoring
- Each container's git state is independent — no rebase conflicts
- If a coder's container crashes, it's destroyed and replaced without affecting others
- Credentials are scoped per-container via environment variables

### Security: Archestra Enforces Least-Privilege

| Agent | Archestra Profile Tools | CANNOT Access |
|-------|------------------------|---------------|
| Task Manager | Redmine: issues, projects, time | GitHub, code, PRs |
| Architect | CodeGraph: analysis, deps; GitHub: reads | Redmine, GitHub writes |
| Coder (×10) | Codex: code/shell; GitHub: branches, PRs | Redmine, CodeGraph |
| Reviewer | Codex: review; GitHub: PR reads, file reads | GitHub pushes, Redmine |

These restrictions are **platform-enforced by Archestra's profile system** — not prompt instructions. Each coder's Archestra profile physically cannot call Redmine tools. The Reviewer's profile physically cannot push code.

---

## How It Was Built

### Archestra APIs Consumed

| Archestra API | Swarm Usage |
|--------------|------------|
| `POST /api/agents` | Create agent profiles (1 Task Mgr + 1 Architect + 10 Coders + 1 Reviewer) |
| `POST /api/mcp-servers` | Register MCP server instances (including 10 Codex instances) |
| `GET /api/tools` | Discover available tools |
| `POST /api/agent-tools` | Assign tools to profiles (least-privilege, per-coder) |
| `POST /v1/mcp/:profileId` | Execute tool calls via MCP Gateway (per-coder sessions) |
| `POST /api/limits` | Set per-coder cost limits |
| `POST /api/tool-invocation-policies` | Additional security restrictions per coder |

### MCP Servers Selected

| MCP Server | Package | Selection Rationale |
|-----------|---------|-------------------|
| Redmine | `@onozaty/redmine-mcp-server` | Most comprehensive npm package, read-only mode, near-complete API coverage |
| GitHub | `github/github-mcp-server` | Official GitHub implementation, 50+ tools, local and remote modes |
| Codex (×10) | `codex-mcp-server` | Session-based coding + review, each coder gets its own instance |
| Code Graph | `code-graph-mcp` | AST-based analysis across 25+ languages, dependency graphs |

### Standalone App Structure

```
swarm/
├── package.json              ─ Standalone npm package
├── .env.example              ─ Credentials template
├── Dockerfile.coder          ─ Docker image for coder containers
├── src/
│   ├── index.ts              ─ CLI entry point
│   ├── types.ts              ─ Zod schemas
│   ├── config.ts             ─ Configuration
│   ├── archestra-client.ts   ─ REST client for Archestra
│   ├── mcp-registry.ts       ─ MCP server defaults
│   ├── roles.ts              ─ Agent definitions + prompts
│   ├── docker-manager.ts     ─ Docker container lifecycle
│   ├── coder-pool.ts         ─ Pool manager (assign/release/recycle)
│   ├── workflow.ts           ─ Pipeline state machine
│   └── orchestrator.ts       ─ Core engine
```

---

## Results and Impact

### What the Swarm Demonstrates

1. **Archestra as AI infrastructure**: The platform's APIs are sufficient to build a complete multi-agent system — including 10 parallel coders — without any platform modifications. Profiles, MCP Gateway, policies, and limits compose naturally into an orchestration layer.

2. **MCP as multi-agent fabric**: MCP servers aren't just for single-agent integrations. When connected through a governed gateway, they enable specialized agents to collaborate through standardized interfaces. Running 10 Codex MCP instances simultaneously proves MCP's scalability.

3. **Parallel AI development is practical**: With Docker workspace isolation and per-coder Archestra profiles, running 10 AI coders simultaneously is safe, governed, and observable. Each coder's work is traced independently.

4. **Security without friction**: Archestra's least-privilege profiles make it trivial to restrict each agent — including each of the 10 coders. The swarm didn't need to build its own security — it inherited it from the platform.

5. **Composable by design**: Swap Redmine for Jira by changing one MCP server config. Replace Codex with another coding tool. Scale the pool from 10 to 50. The pipeline doesn't change because it's defined by workflow transitions, not hard-coded integrations.

### Performance Characteristics

| Metric | Serial (1 coder) | Parallel (10 coders) |
|--------|------------------|---------------------|
| Tasks processed per cycle | 1 | Up to 10 |
| Backlog throughput | 1× | Up to 10× |
| Review bottleneck | 1 PR at a time | Multiple PRs queued |
| Workspace conflicts | N/A | None (Docker isolation) |
| Cost tracking | 1 profile | 10 independent profiles |

### Alignment with Hackathon Criteria

| Criterion | How Swarm Addresses It |
|----------|----------------------|
| **Potential Impact** | 10× throughput: parallel AI coders processing a real backlog |
| **Creativity & Originality** | First MCP multi-agent swarm with parallel Docker-isolated coder pool |
| **Technical Implementation** | Docker isolation, pool management, 13 Archestra profiles, 10 MCP sessions |
| **Best Use of Archestra** | Per-coder profiles, gateway sessions, cost limits, observability |
| **Aesthetics & UX** | Live dashboard with per-coder status, progress bars, pool utilization |
| **Learning & Growth** | MCP + Docker containers = scalable, governed multi-agent systems |

---

## Lessons Learned

1. **Archestra's API surface is rich enough for multi-agent orchestration at scale.** The combination of profiles + MCP gateway + tool assignments provides everything needed to manage 10+ parallel agents with full governance.

2. **Standalone is better than embedded.** Building on top of Archestra rather than inside it means the swarm can be developed, deployed, and iterated independently. This also proves Archestra's extensibility story.

3. **Docker isolation makes parallelism safe.** Without workspace isolation, parallel coders would create constant merge conflicts and unpredictable git state. Docker containers with independent clones make parallel development trivial.

4. **MCP servers vary in quality.** Some have 5 meta-tools, others have 50+ specific tools. Specific, well-named tools work better for agents than generic API wrappers.

5. **Workflow enforcement prevents chaos.** Without structured stages, agents try to do everything at once. The orchestrator's state machine ensures the right agent works at the right time — and the pool manager ensures work is distributed efficiently.

6. **Least-privilege is practical, not theoretical.** Archestra's profile system makes it trivial to restrict each of the 10 coders independently. This prevents cross-domain mistakes, not just malicious access.

7. **Pool management is the key abstraction.** The coder pool (provision, assign, release, recycle) is what turns "10 separate agents" into "a coordinated development team." Without pool management, you have chaos. With it, you have throughput.

---

## Conclusion

Archestra Swarm proves that the Archestra platform is not just a tool for managing individual AI assistants — it is **infrastructure for multi-agent systems at scale**. By consuming Archestra's APIs without modification, the swarm demonstrates that enterprise-grade governance, security, and observability can be extended to coordinate an entire pool of parallel AI coders.

The combination of a standalone orchestrator, Archestra's governed platform, and Docker workspace isolation creates something none could achieve alone: an AI development team that operates within your existing processes, respects your security policies, works 10 tasks in parallel, and produces auditable results.

*Built during the 2 Fast 2 MCP Hackathon, February 2026.*
