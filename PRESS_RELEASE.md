# Archestra Swarm: AI Developer Teams That Ship Code, Not Just Chat

## A standalone orchestrator that coordinates specialized AI agents across Redmine, GitHub, and Codex — with 10 parallel coders in isolated Docker workspaces — built on top of the Archestra platform via its public APIs.

---

**February 2026** — Today we announce **Archestra Swarm**, a standalone application that orchestrates a team of specialized AI agents to execute the full software development lifecycle — from Redmine issue to merged pull request — using the Model Context Protocol and the Archestra platform as its governance layer.

### The Problem

AI coding assistants are powerful individually, but software development is a team sport. A single LLM conversation cannot replicate what a real engineering team does: a project manager triaging work, an architect designing solutions, developers writing code in parallel, and a reviewer catching bugs before they ship. Today's AI tools operate in isolation — the coding assistant doesn't talk to your issue tracker, the code reviewer doesn't know the architecture plan, and nobody is coordinating the pipeline. Worse, even when you put an AI on a task, it works serially — one file at a time, one task at a time.

### The Solution

Archestra Swarm is a **standalone TypeScript application** that sits on top of the Archestra platform, consuming its REST API and MCP Gateway to coordinate specialized AI agents — including a **pool of 10 parallel Codex coders**, each running in its own isolated Docker workspace with an independent git clone.

| Agent | MCP Server | Responsibility |
|-------|-----------|----------------|
| **Task Manager** | Redmine MCP (`@onozaty/redmine-mcp-server`) | Fetches issues, triages priorities, updates statuses, logs time |
| **Architect** | Code Graph MCP (`code-graph-mcp`) + GitHub MCP | Analyzes codebase structure, produces implementation plans, decomposes tasks |
| **Coder Pool (×10)** | Codex MCP (`codex-mcp-server`) + GitHub MCP | 10 parallel coders, each in an isolated Docker container with its own git workspace |
| **Reviewer** | Codex MCP (`codex-mcp-server`) + GitHub MCP | AI-powered code review, security checks, approves or requests changes |

An **Orchestrator** engine routes tasks through a structured pipeline: plan, develop, review, approve — dispatching work to available coders from the pool and managing automatic retry loops.

### The Coder Pool: 10 Parallel Developers

The headline feature of Archestra Swarm is its **Coder Pool** — 10 Codex-powered coders running simultaneously in isolated Docker containers.

**How it works:**
- Each coder runs in a `node:22-slim` Docker container on an isolated network
- Each container has its own git clone of the repository — no merge conflicts between coders
- Each coder gets its own Archestra profile with scoped credentials
- Coders are assigned tasks from a queue and work in parallel on different issues
- When a coder finishes, it's released back to the pool for the next task

**Why it matters:**
- A 200-issue backlog doesn't take 200 serial turns. With 10 parallel coders, throughput scales 10×.
- Workspace isolation means coder-3 working on authentication cannot accidentally break coder-7's payment refactoring.
- Each coder's branch is isolated: `swarm/<task-id>/<description>` — clean PRs, no cross-contamination.

### How It Works

Archestra Swarm **never modifies the Archestra platform**. It uses Archestra as infrastructure:

1. **Setup**: The swarm registers MCP servers, creates agent profiles (including 10 coder profiles), and assigns tools via Archestra's REST API. Each agent gets a least-privilege profile.

2. **Provision**: The Coder Pool Manager spins up 10 Docker containers, each with a fresh git clone and its own Codex MCP server instance.

3. **Fetch**: The Task Manager pulls open issues from Redmine through Archestra's MCP Gateway.

4. **Plan**: The Architect analyzes the codebase using Code Graph MCP tools and produces detailed implementation plans, decomposing large tasks into parallelizable sub-tasks.

5. **Develop**: The Orchestrator assigns tasks to available coders from the pool. Multiple coders work simultaneously on different tasks — each in its own container, its own branch, its own PR.

6. **Review**: The Reviewer uses Codex MCP to perform deep code review on each PR — checking correctness, security, and adherence to the plan.

7. **Iterate**: If changes are needed, the same coder revises (up to 3 cycles). If it keeps failing, the Architect re-plans. The coder stays assigned to its task until completion.

8. **Complete**: On approval, the task is marked resolved in Redmine with a full audit trail. The coder is released back to the pool.

### Why Archestra as the Foundation

The swarm doesn't need to build its own agent infrastructure. Archestra already provides:

- **MCP Gateway** — session-based connections to all MCP servers with authentication and logging
- **Agent Profiles** — each swarm agent (including each of the 10 coders) gets its own profile with least-privilege tool assignments
- **Security Policies** — tool invocation policies ensure agents stay in their lane
- **Cost Controls** — per-agent token limits prevent runaway LLM spending across the pool
- **Observability** — every MCP tool call from every coder is traced and logged
- **K8s Runtime** — MCP servers run as managed pods (when using Archestra's orchestrator)

The swarm app is the brain. Archestra is the nervous system.

### Architecture

```
┌───────────────────────────────────────────────────┐
│            ARCHESTRA SWARM (standalone)            │
│                                                   │
│   CLI ──▶ Orchestrator ──▶ Coder Pool Manager     │
│              (state machine)    │                  │
│                                 ├─▶ Coder-1 🐳    │
│                                 ├─▶ Coder-2 🐳    │
│                                 ├─▶ ...            │
│                                 └─▶ Coder-10 🐳   │
└──────────────────┬────────────────────────────────┘
                   │  REST API + MCP Gateway
                   ▼
┌───────────────────────────────────────────────────┐
│            ARCHESTRA PLATFORM (unchanged)         │
│                                                   │
│   Profiles │ MCP Gateway │ Policies │ Limits      │
└──────────────────┬────────────────────────────────┘
                   │
      ┌────────────┼─────────────┬────────────┐
      ▼            ▼             ▼            ▼
  Redmine MCP   GitHub MCP   Codex MCP   CodeGraph MCP
      │            │          (×10)          │
  Redmine       GitHub API    OpenAI       Codebase
  Server                      Codex
```

### Key Design Principles

**Parallel over serial.** 10 coders working simultaneously means 10× throughput. The pool turns a backlog into a sprint.

**Isolation by default.** Each coder runs in its own Docker container with its own git clone. No shared state, no merge conflicts, no cross-contamination.

**Control over speed.** The swarm enforces structured workflow stages — no agent can skip review or push unreviewed code.

**Security by architecture.** Each agent sees only the MCP tools it needs. This isn't a prompt instruction — it's Archestra's profile-level enforcement. Each of the 10 coders gets its own scoped profile.

**Zero platform modifications.** The swarm is a consumer of Archestra's public APIs. It can be deployed independently, updated independently, and removed without affecting Archestra.

**Composable.** Swap Redmine for Jira by changing one MCP server config. Replace Codex with another coding tool. Scale the pool from 10 to 50. The pipeline doesn't change.

### Built for the 2 Fast 2 MCP Hackathon

Archestra Swarm was built during the **2 Fast 2 MCP** hackathon (February 9-15, 2026) hosted by WeMakeDevs. It demonstrates that MCP is not just a protocol for connecting one AI to one tool — it is the foundation for **multi-agent systems** where specialized AIs collaborate through standardized interfaces, governed by enterprise-grade security and observability.

The hackathon's tagline says it best: *"It's not about how fast you code — it's about control, security, and architecture."*

Archestra Swarm is all three — times ten.

---

**Archestra** is an open-source, MCP-native Centralized AI Platform and member of the CNCF Linux Foundation.
