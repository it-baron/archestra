---
marp: true
theme: default
paginate: true
backgroundColor: #0a0a0a
color: #e0e0e0
style: |
  section {
    font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif;
  }
  h1 {
    color: #60a5fa;
    font-size: 2.2em;
  }
  h2 {
    color: #93c5fd;
    font-size: 1.6em;
  }
  strong {
    color: #f59e0b;
  }
  code {
    background: #1e293b;
    color: #38bdf8;
  }
  table {
    font-size: 0.8em;
  }
  th {
    background: #1e3a5f;
    color: #93c5fd;
  }
  td {
    background: #111827;
  }
  blockquote {
    border-left: 4px solid #60a5fa;
    color: #94a3b8;
  }
---

# Archestra Swarm

### AI Developer Teams That Ship Code, Not Just Chat

**2 Fast 2 MCP Hackathon | February 2026**

---

# The Problem

AI coding assistants are powerful **individually**.

But software development is a **team sport**.

- Your issue tracker doesn't talk to your AI coder
- Your AI coder doesn't know your architecture
- Nobody reviews what AI writes
- AI works **serially** — one task at a time

> "We have AI tools. We don't have AI teams."

---

# The Idea

**What if MCP could connect a team of specialized AI agents?**

A **standalone app** on top of Archestra that:
- Creates agent profiles via Archestra's API
- Spawns **10 parallel coders** in isolated Docker workspaces
- Routes tasks through a structured pipeline
- Dispatches work via Archestra's MCP Gateway
- Enforces least-privilege through Archestra's security model

**Zero modifications to the Archestra platform.**

---

# The Agents

| Agent | MCP Server | What It Does |
|-------|-----------|-------------|
| **Task Manager** | Redmine MCP | Fetches issues, updates statuses, logs time |
| **Architect** | Code Graph + GitHub | Analyzes codebase, produces implementation plans |
| **Coder Pool (x10)** | Codex + GitHub MCP | 10 parallel coders in isolated Docker containers |
| **Reviewer** | Codex + GitHub MCP | AI code review, security checks, approves/rejects |

All coordinated by the **Swarm Orchestrator**.

---

# The Coder Pool

**10 parallel Codex coders**, each in its own Docker container.

```
┌─────────────────────────────────────────┐
│           CODER POOL MANAGER            │
│                                         │
│  Coder-1 🐳  [#42 auth]    DEVELOPING  │
│  Coder-2 🐳  [#43 pay]     DEVELOPING  │
│  Coder-3 🐳  [#44 rate]    REVISING    │
│  Coder-4 🐳  [#45 cache]   DEVELOPING  │
│  Coder-5 🐳  [---]         AVAILABLE   │
│  ...                                    │
│  Coder-10 🐳 [#51 api]     DEVELOPING  │
│                                         │
│  Active: 8/10   Queue: 12 remaining     │
└─────────────────────────────────────────┘
```

Each coder has its **own git clone**. No conflicts. No shared state.

---

# The Pipeline

```
              ┌──────┐
              │ Plan │  Architect analyzes & plans
              └──┬───┘
                 ▼
            ┌──────────┐
            │Decompose │  Break into parallelizable sub-tasks
            └────┬─────┘
                 ▼
     ┌───────────────────────┐
     │  Develop (parallel)   │  Coders 1-10 work simultaneously
     └───────────┬───────────┘
                 ▼
       ┌─────────────────────┐
       │       Review        │  Codex-powered review per PR
       └───┬────────────┬────┘
      APPROVE      REQUEST_CHANGES
           │            │
           ▼            ▼
     ┌──────────┐  ┌────────┐
     │ Complete  │  │ Revise │──▶ Review (max 3x)
     └──────────┘  └────────┘
```

---

# How We Use Archestra (Without Modifying It)

```
┌──────────────────────────────────────────┐
│     ARCHESTRA SWARM (standalone)         │
│  CLI ──▶ Orchestrator ──▶ Coder Pool    │
│                           ├─ Coder-1 🐳 │
│                           ├─ Coder-2 🐳 │
│                           └─ ...×10     │
└──────────────┬───────────────────────────┘
               │ REST API + MCP Gateway
               ▼
┌──────────────────────────────────────────┐
│     ARCHESTRA PLATFORM (unchanged)       │
│  Profiles │ MCP GW │ Policies │ K8s     │
└──────────────┬───────────────────────────┘
               │
     ┌─────────┼──────────┬──────────┐
     ▼         ▼          ▼          ▼
  Redmine   GitHub     Codex    CodeGraph
   MCP       MCP      MCP(x10)    MCP
```

**The swarm is the brain. Archestra is the nervous system.**

---

# Setup via Archestra API

```
1. Register MCP Servers
   POST /api/mcp-servers
   → Redmine, GitHub, Codex (×10), CodeGraph

2. Create Agent Profiles
   POST /api/agents
   → Task Mgr, Architect, Coder-1..10, Reviewer

3. Assign Tools (Least-Privilege)
   POST /api/agent-tools
   → Each agent only gets its own tools

4. Set Cost Limits
   POST /api/limits
   → Per-coder token budgets

5. Provision Docker Containers
   → 10 containers with isolated git workspaces
```

---

# Security: Platform-Enforced

Each agent only sees the tools Archestra allows.

| Agent | CAN Access | CANNOT Access |
|-------|-----------|---------------|
| Task Mgr | Redmine issues | GitHub, code |
| Architect | Code graph, GitHub reads | Redmine, GitHub writes |
| Coder (×10) | Codex, GitHub branches/PRs | Redmine, CodeGraph |
| Reviewer | Codex, GitHub reads | GitHub pushes, Redmine |

This is **not a prompt instruction**.
This is an **Archestra platform security boundary**.

Each coder gets its **own scoped profile** and **own Docker workspace**.

---

# MCP Servers Used

**Redmine** — `@onozaty/redmine-mcp-server`
Issues, projects, time tracking, search

**GitHub** — `github/github-mcp-server` (Official)
50+ tools: repos, branches, PRs, actions, code search

**Codex** — `codex-mcp-server` (×10 instances)
AI-powered coding and code review, session-based analysis

**Code Graph** — `code-graph-mcp`
AST analysis across 25+ languages, dependency graphs

---

# What Archestra Gives Us (For Free)

| Feature | How Swarm Uses It |
|---------|------------------|
| **MCP Gateway** | Connects all MCP servers (incl. 10 Codex) |
| **Agent Profiles** | Per-coder tool restrictions |
| **Security Policies** | Enforces least-privilege per coder |
| **Cost Limits** | Per-coder token budgets |
| **OpenTelemetry** | Full trace from issue to PR, per coder |
| **K8s Runtime** | MCP servers as managed pods |
| **Dual-LLM** | Prompt injection defense |

**Zero platform modifications required.**

---

# CLI Interface

```
╔══════════════════════════════════════════════════╗
║          ARCHESTRA SWARM DASHBOARD               ║
║  Swarm: Backend Swarm     Status: ● RUNNING      ║
╠══════════════════════════════════════════════════╣
║  CODER POOL                    Active: 8/10      ║
║  🐳 Coder-1  #42 auth    DEVELOPING  ████░  80% ║
║  🐳 Coder-2  #43 pay     DEVELOPING  ██░░░  40% ║
║  🐳 Coder-3  #44 rate    REVISING    ███░░  60% ║
║  🐳 Coder-4  ---         AVAILABLE               ║
║  🐳 Coder-5  #46 cache   IN REVIEW   █████ 100% ║
║                                                   ║
║  Completed: 7  In Review: 3  Queue: 12           ║
║  [S]tart  [P]ause  [D]etail  [F]etch  [Q]uit    ║
╚══════════════════════════════════════════════════╝
```

---

# Demo Flow

1. **Setup**: Connect Archestra, provide MCP credentials
2. **Provision**: Auto-create profiles + spin up 10 Docker containers
3. **Fetch**: Pull tasks from Redmine backlog
4. **Run**: Watch 10 coders work in parallel
   - Architect reads codebase, produces plan, decomposes tasks
   - Coders 1-10 pick up tasks and implement simultaneously
   - Each coder opens its own PR from its own branch
   - Reviewer performs Codex review on each PR
   - Feedback loops until approved
5. **Verify**: Check Redmine (updated) + GitHub (10 PRs created)

---

# What Makes This Different

1. **10 parallel coders, not one**
   Each in its own Docker container with isolated git workspace

2. **Structured pipeline, not ad-hoc**
   plan > develop (×10) > review > approve (with retries)

3. **Standalone, not platform-embedded**
   Uses Archestra APIs — zero platform modifications

4. **Governed by Archestra**
   Security, cost, observability — per coder, per tool call

5. **Composable & scalable**
   Swap tools. Scale pool from 10 to 50. Pipeline stays the same.

---

# Hackathon Alignment

> *"It's not about how fast you code — it's about control, security, and architecture."*

| Criterion | Our Approach |
|----------|-------------|
| **Impact** | 10× throughput: parallel AI coders on your backlog |
| **Creativity** | First MCP multi-agent swarm with parallel coder pool |
| **Technical** | Docker isolation, pool management, Archestra API depth |
| **Best Use of Archestra** | Profiles, gateway, policies, limits — per coder |
| **UX** | Live dashboard with per-coder status and progress |
| **Learning** | MCP + containers = scalable multi-agent systems |

---

# Key Takeaway

**MCP is not just for connecting one AI to one tool.**

It is the foundation for **multi-agent systems** where specialized AIs collaborate through standardized interfaces.

**Archestra** provides the governance layer.
**Swarm** provides the coordination brain.
**Docker** provides the isolation.

Together: AI developer teams that ship code — **10 PRs at a time**.

---

# Thank You

**Archestra Swarm**
Built for the 2 Fast 2 MCP Hackathon

> *The swarm is the brain. Archestra is the nervous system. Docker is the workspace.*
