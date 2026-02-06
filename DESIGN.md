# Archestra Swarm — Design Document

## 1. Overview

Archestra Swarm is a **standalone application** that orchestrates a swarm of specialized AI agents to execute the software development lifecycle. It sits **on top of** the Archestra platform, consuming its REST API and MCP Gateway — never modifying the platform itself.

The swarm's core innovation is the **Coder Pool**: up to 10 parallel Codex coders, each running in an **isolated Docker workspace** with its own git clone, managed via MCP. This enables true parallel development across multiple tasks simultaneously.

```
┌──────────────────────────────────────────────────────────────┐
│                      ARCHESTRA SWARM                          │
│                   (Standalone Application)                    │
│                                                               │
│   CLI / API ──▶ Orchestrator ──▶ Agent Dispatch              │
│                                    │                          │
│                    ┌───────────────┴──────────────────┐       │
│                    │         CODER POOL               │       │
│                    │  ┌─────┐ ┌─────┐     ┌─────┐    │       │
│                    │  │ C-1 │ │ C-2 │ ... │C-10 │    │       │
│                    │  │Docker│ │Docker│    │Docker│    │       │
│                    │  └─────┘ └─────┘     └─────┘    │       │
│                    └─────────────────────────────────┘       │
└──────────────────────────┬───────────────────────────────────┘
                           │  HTTP REST + MCP Gateway
                           ▼
┌──────────────────────────────────────────────────────────────┐
│                    ARCHESTRA PLATFORM (unchanged)             │
│                                                               │
│   Profiles  │  MCP Gateway  │  Policies  │  K8s Runtime      │
└──────────────────────────┬───────────────────────────────────┘
                           │
          ┌────────────────┼──────────────┬────────────┐
          ▼                ▼              ▼            ▼
     ┌─────────┐    ┌─────────┐    ┌─────────┐ ┌──────────┐
     │ Redmine │    │ GitHub  │    │  Codex  │ │ CodeGraph│
     │  MCP    │    │  MCP    │    │  MCP    │ │   MCP    │
     └─────────┘    └─────────┘    └─────────┘ └──────────┘
```

---

## 2. Key Constraints

> **We do NOT modify the Archestra platform.**
> The swarm is a consumer of Archestra's public APIs.

> **Each coder runs in its own Docker container.**
> Isolated git workspace, independent MCP session, no conflicts.

This means:
- Agents are created via `POST /api/agents`
- MCP servers are registered via Archestra's MCP catalog
- Each coder container gets its own Archestra profile and MCP session
- Docker containers are managed by the swarm app (not Archestra's K8s runtime)
- All security policies are enforced by Archestra's profile system

---

## 3. System Architecture

### 3.1 Component Diagram

```
┌───────────────────────────────────────────────────────────────────┐
│                        ARCHESTRA SWARM APP                         │
│                                                                    │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │                    SwarmOrchestrator                          │  │
│  │                                                              │  │
│  │  ┌──────────┐  ┌──────────┐  ┌───────┐  ┌────────────┐     │  │
│  │  │TaskQueue │  │ Workflow │  │ State │  │  Metrics   │     │  │
│  │  │          │  │ Engine   │  │Machine│  │  Collector │     │  │
│  │  └────┬─────┘  └────┬─────┘  └───┬───┘  └─────┬──────┘     │  │
│  │       └──────────────┴────────────┴────────────┘             │  │
│  └───────────────────────────┬──────────────────────────────────┘  │
│                              │                                     │
│  ┌───────────────────────────▼──────────────────────────────────┐  │
│  │                   AgentDispatcher                             │  │
│  │                                                              │  │
│  │  ┌──────────┐ ┌──────────┐ ┌───────────────┐ ┌───────────┐ │  │
│  │  │TaskMgr   │ │Architect │ │  CoderPool    │ │ Reviewer  │ │  │
│  │  │Dispatch  │ │Dispatch  │ │  Manager      │ │ Dispatch  │ │  │
│  │  └──────────┘ └──────────┘ │               │ └───────────┘ │  │
│  │                             │ ┌───┐┌───┐   │               │  │
│  │                             │ │C-1││C-2│...│               │  │
│  │                             │ └───┘└───┘   │               │  │
│  │                             └───────────────┘               │  │
│  └───────────────────────────┬──────────────────────────────────┘  │
│                              │                                     │
│  ┌───────────────────────────▼──────────────────────────────────┐  │
│  │                  Docker Manager                               │  │
│  │                                                               │  │
│  │  Manages coder workspace containers:                          │  │
│  │  - docker run / docker stop / docker rm                       │  │
│  │  - Each container: git clone + codex-mcp-server               │  │
│  │  - Volume mounts for workspace isolation                      │  │
│  │  - Network access to Archestra MCP Gateway                    │  │
│  │                                                               │  │
│  └───────────────────────────────────────────────────────────────┘  │
│                              │                                     │
│  ┌───────────────────────────▼──────────────────────────────────┐  │
│  │                  ArchestraClient                               │  │
│  │                                                               │  │
│  │  REST client for Archestra APIs:                               │  │
│  │  - Profile CRUD  - MCP server registration                    │  │
│  │  - Tool assignment  - Policy management                       │  │
│  │  - MCP Gateway (JSON-RPC over HTTP)                           │  │
│  └───────────────────────────────────────────────────────────────┘  │
│                                                                    │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐                        │
│  │  Config  │  │  Logger  │  │   CLI    │                        │
│  └──────────┘  └──────────┘  └──────────┘                        │
└───────────────────────────────────────────────────────────────────┘
```

### 3.2 Coder Pool Architecture

The key innovation: **10 parallel Codex coders**, each in its own Docker container.

```
┌──────────────────────────────────────────────────────────────┐
│                      CODER POOL MANAGER                       │
│                                                               │
│  Pool Size: 10          Active: 7          Available: 3       │
│                                                               │
│  ┌──────────────────────────────────────────────────────────┐ │
│  │                                                          │ │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐     │ │
│  │  │  Coder #1   │  │  Coder #2   │  │  Coder #3   │     │ │
│  │  │ ┌─────────┐ │  │ ┌─────────┐ │  │ ┌─────────┐ │     │ │
│  │  │ │ Docker  │ │  │ │ Docker  │ │  │ │ Docker  │ │     │ │
│  │  │ │Container│ │  │ │Container│ │  │ │Container│ │     │ │
│  │  │ │         │ │  │ │         │ │  │ │         │ │     │ │
│  │  │ │ /work/  │ │  │ │ /work/  │ │  │ │ /work/  │ │     │ │
│  │  │ │ ├─.git  │ │  │ │ ├─.git  │ │  │ │ ├─.git  │ │     │ │
│  │  │ │ ├─src/  │ │  │ │ ├─src/  │ │  │ │ ├─src/  │ │     │ │
│  │  │ │ └─...   │ │  │ │ └─...   │ │  │ │ └─...   │ │     │ │
│  │  │ │         │ │  │ │         │ │  │ │         │ │     │ │
│  │  │ │ codex   │ │  │ │ codex   │ │  │ │ codex   │ │     │ │
│  │  │ │ mcp-srv │ │  │ │ mcp-srv │ │  │ │ mcp-srv │ │     │ │
│  │  │ └─────────┘ │  │ └─────────┘ │  │ └─────────┘ │     │ │
│  │  │             │  │             │  │             │     │ │
│  │  │ Profile:    │  │ Profile:    │  │ Profile:    │     │ │
│  │  │ coder-001   │  │ coder-002   │  │ coder-003   │     │ │
│  │  │ Task: #42   │  │ Task: #43   │  │ Task: #44   │     │ │
│  │  │ Stage: DEV  │  │ Stage: DEV  │  │ Stage: REV  │     │ │
│  │  │ Branch:     │  │ Branch:     │  │ Branch:     │     │ │
│  │  │ swarm/42/   │  │ swarm/43/   │  │ swarm/44/   │     │ │
│  │  │  auth       │  │  payments   │  │  rate-limit │     │ │
│  │  └─────────────┘  └─────────────┘  └─────────────┘     │ │
│  │                                                          │ │
│  │  ┌─────────────┐  ┌─────────────┐                       │ │
│  │  │  Coder #4   │  │    ...      │  (up to #10)          │ │
│  │  │  Available  │  │             │                       │ │
│  │  │  (no task)  │  │             │                       │ │
│  │  └─────────────┘  └─────────────┘                       │ │
│  └──────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────┘
```

### 3.3 Docker Container Lifecycle

```
┌──────────────────────────────────────────────────────────────┐
│               CODER CONTAINER LIFECYCLE                        │
├──────────────────────────────────────────────────────────────┤
│                                                               │
│  1. PROVISION (on swarm startup)                              │
│     ┌─────────────────────────────────────────────────────┐  │
│     │  docker run -d --name swarm-coder-001               │  │
│     │    -v /tmp/swarm-ws-001:/workspace                  │  │
│     │    -e GITHUB_TOKEN=...                              │  │
│     │    -e OPENAI_API_KEY=...                            │  │
│     │    --network swarm-net                              │  │
│     │    node:22-slim                                     │  │
│     │                                                     │  │
│     │  Inside container:                                  │  │
│     │    git clone <repo> /workspace                      │  │
│     │    npm install -g codex-mcp-server                  │  │
│     │    npm install -g @openai/codex                     │  │
│     └─────────────────────────────────────────────────────┘  │
│                                                               │
│  2. ASSIGN TASK                                               │
│     ┌─────────────────────────────────────────────────────┐  │
│     │  git checkout -b swarm/<task-id>/<description>      │  │
│     │  git pull origin main                               │  │
│     │  → Coder profile receives task via MCP gateway      │  │
│     └─────────────────────────────────────────────────────┘  │
│                                                               │
│  3. DEVELOP (coder works in isolation)                        │
│     ┌─────────────────────────────────────────────────────┐  │
│     │  Codex reads/writes files in /workspace             │  │
│     │  Codex shell runs tests, lints, builds              │  │
│     │  git add + git commit + git push                    │  │
│     │  GitHub MCP creates PR                              │  │
│     └─────────────────────────────────────────────────────┘  │
│                                                               │
│  4. REVISE (if review requests changes)                       │
│     ┌─────────────────────────────────────────────────────┐  │
│     │  Same container, same branch                        │  │
│     │  Codex addresses review feedback                    │  │
│     │  git commit --amend or new commit + push            │  │
│     └─────────────────────────────────────────────────────┘  │
│                                                               │
│  5. RELEASE (task complete)                                   │
│     ┌─────────────────────────────────────────────────────┐  │
│     │  git checkout main && git pull                      │  │
│     │  Container returned to pool (available for next)    │  │
│     │  Branch cleanup                                     │  │
│     └─────────────────────────────────────────────────────┘  │
│                                                               │
│  6. DESTROY (on swarm shutdown)                               │
│     ┌─────────────────────────────────────────────────────┐  │
│     │  docker stop swarm-coder-001                        │  │
│     │  docker rm swarm-coder-001                          │  │
│     │  rm -rf /tmp/swarm-ws-001                           │  │
│     └─────────────────────────────────────────────────────┘  │
│                                                               │
└──────────────────────────────────────────────────────────────┘
```

### 3.4 Data Flow — Parallel Task Execution

```
                         Orchestrator
                             │
              ┌──────────────┼──────────────┐
              │              │              │
         Task #42       Task #43       Task #44
              │              │              │
              ▼              ▼              ▼
         ┌─────────┐   ┌─────────┐   ┌─────────┐
         │Architect │   │Architect │   │Architect │
         │ (plan)  │   │ (plan)  │   │ (plan)  │
         └────┬────┘   └────┬────┘   └────┬────┘
              │              │              │
              ▼              ▼              ▼
     ┌────────────┐ ┌────────────┐ ┌────────────┐
     │  Coder #1  │ │  Coder #2  │ │  Coder #3  │
     │  Docker    │ │  Docker    │ │  Docker    │
     │  /ws-001/  │ │  /ws-002/  │ │  /ws-003/  │
     │            │ │            │ │            │
     │ branch:    │ │ branch:    │ │ branch:    │
     │ swarm/42/* │ │ swarm/43/* │ │ swarm/44/* │
     │            │ │            │ │            │
     │ Codex MCP  │ │ Codex MCP  │ │ Codex MCP  │
     │ GitHub MCP │ │ GitHub MCP │ │ GitHub MCP │
     └─────┬──────┘ └─────┬──────┘ └─────┬──────┘
           │               │               │
           ▼               ▼               ▼
     ┌──────────┐   ┌──────────┐   ┌──────────┐
     │ Reviewer │   │ Reviewer │   │ Reviewer │
     │ (review) │   │ (review) │   │ (review) │
     └──────────┘   └──────────┘   └──────────┘
           │               │               │
           ▼               ▼               ▼
     ┌──────────┐   ┌──────────┐   ┌──────────┐
     │ Complete │   │ Revise →  │   │ Complete │
     │  (done)  │   │ Re-review│   │  (done)  │
     └──────────┘   └──────────┘   └──────────┘
```

### 3.5 State Machine — Workflow Transitions

```
                         ┌─────────────────────┐
                         │       START          │
                         └──────────┬───────────┘
                                    │
                                    ▼
                          ┌─────────────────┐
                     ┌───▶│      PLAN       │◁────────────────┐
                     │    │   (Architect)    │                 │
                     │    └────────┬─────────┘                │
                     │             │                           │
                     │             ▼                           │
                     │    ┌─────────────────┐                 │
                     │    │   DECOMPOSE     │                 │
                     │    │ (Task Manager)  │                 │
                     │    └────────┬────────┘                 │
                     │             │                           │
                     │             ▼                           │
                     │    ┌─────────────────┐                 │
                     │    │    DEVELOP      │◁────────┐       │
                     │    │(Coder from pool)│         │       │
                     │    │ [Docker ws]     │         │       │
                     │    └────────┬────────┘         │       │
                     │             │                   │       │
                     │             ▼                   │       │
                     │    ┌─────────────────┐         │       │
                     │    │     REVIEW      │         │       │
                     │    │   (Reviewer)    │         │       │
                     │    └───┬─────────┬───┘         │       │
                     │        │         │              │       │
                     │   APPROVE    REQUEST            │       │
                     │        │    CHANGES             │       │
                     │        │         │              │       │
                     │        ▼         ▼              │       │
                     │  ┌──────────┐ ┌──────────┐     │       │
                     │  │ APPROVE  │ │  REVISE  │─────┘       │
                     │  └────┬─────┘ │(same Coder)            │
                     │       │       │(same Docker)           │
                     │       │       └─────┬─────┘            │
                     │       │             │                   │
                     │       │        cycles >= max?           │
                     │       │         yes │                   │
                     │       │             └───────────────────┘
                     │       ▼                 (escalate)
                     │  ┌──────────┐
                     │  │ COMPLETE │
                     │  │(TaskMgr) │
                     │  │→ release │
                     │  │  coder   │
                     │  └──────────┘
                     │
                   FAIL
                     │
                     ▼
                ┌──────────┐
                │  FAILED  │
                │→ release │
                │  coder   │
                └──────────┘
```

---

## 4. Archestra API Integration Points

### 4.1 Setup Phase — Profile & Server Provisioning

```
┌────────────────────────────────────────────────────────────────┐
│                    SWARM SETUP SEQUENCE                          │
├────────────────────────────────────────────────────────────────┤
│                                                                 │
│  1. Register MCP Servers in Archestra                           │
│     POST /api/internal-mcp-catalog (or /api/mcp-servers)       │
│     ├── Redmine MCP  (@onozaty/redmine-mcp-server)             │
│     ├── GitHub MCP   (github/github-mcp-server)                │
│     ├── Codex MCP x10 (codex-mcp-server, per coder)           │
│     └── CodeGraph MCP (code-graph-mcp)                         │
│                                                                 │
│  2. Create Agent Profiles                                       │
│     POST /api/agents                                           │
│     ├── "Swarm Task Manager"       (label: swarm-role=task-mgr)│
│     ├── "Swarm Architect"          (label: swarm-role=architect)│
│     ├── "Swarm Coder 001" .. "010" (label: swarm-role=coder)  │
│     └── "Swarm Reviewer"           (label: swarm-role=reviewer)│
│                                                                 │
│  3. Assign Tools (Least-Privilege)                              │
│     POST /api/agents/:id/tools                                 │
│     ├── Task Manager  → Redmine tools only                     │
│     ├── Architect     → CodeGraph + GitHub read tools           │
│     ├── Coder 001-010 → Codex shell + GitHub tools             │
│     └── Reviewer      → Codex review + GitHub read tools       │
│                                                                 │
│  4. Provision Docker Containers (Swarm manages, not Archestra)  │
│     docker run x10 — each with:                                │
│     ├── git clone of the target repo                            │
│     ├── codex-mcp-server installed                              │
│     ├── GitHub token for push access                            │
│     └── OpenAI API key for Codex                                │
│                                                                 │
│  5. Set Cost Limits                                             │
│     POST /api/limits                                           │
│     └── Per-coder token budgets (prevent runaway)              │
│                                                                 │
└────────────────────────────────────────────────────────────────┘
```

### 4.2 Runtime Phase — Per-Task Execution via MCP Gateway

```
┌────────────────────────────────────────────────────────────────┐
│              TASK EXECUTION via ARCHESTRA MCP GATEWAY            │
├────────────────────────────────────────────────────────────────┤
│                                                                 │
│  For each task:                                                 │
│                                                                 │
│  1. Orchestrator determines stage + executor role               │
│                                                                 │
│  2. For DEVELOP stage:                                          │
│     a. Acquire available coder from pool                        │
│     b. In coder's Docker container:                             │
│        - git checkout -b swarm/<task-id>/<desc>                │
│        - git pull origin main                                  │
│     c. Build prompt with arch plan + task context               │
│                                                                 │
│  3. Dispatch to Archestra MCP Gateway:                          │
│     POST /v1/mcp/:coderProfileId                               │
│     Headers:                                                    │
│       Authorization: Bearer <archestra-token>                   │
│       mcp-session-id: <coder-session-id>                       │
│     Body: JSON-RPC tool calls                                   │
│       → codex shell: write files, run tests                    │
│       → github: create_branch, push_files, create_pull_request │
│                                                                 │
│  4. Parse response → update task context                        │
│                                                                 │
│  5. If REVIEW stage:                                            │
│     POST /v1/mcp/:reviewerProfileId                            │
│     → codex review: analyze PR diff                            │
│     → github: pull_request_read, pull_request_review_write     │
│                                                                 │
│  6. If REQUEST_CHANGES:                                         │
│     → Same coder container (branch still checked out)           │
│     → Revise, commit, push                                     │
│                                                                 │
│  7. If APPROVE:                                                 │
│     → Release coder back to pool                               │
│     → Task Manager updates Redmine                              │
│                                                                 │
└────────────────────────────────────────────────────────────────┘
```

---

## 5. ASCII Prototypes — CLI Interface

### 5.1 Swarm Dashboard with Coder Pool

```
╔══════════════════════════════════════════════════════════════════════╗
║                      ARCHESTRA SWARM DASHBOARD                       ║
║                                                                      ║
║  Swarm: Backend Feature Swarm          Status: ● RUNNING             ║
║  Archestra: https://archestra.local    Uptime: 2h 14m                ║
╠══════════════════════════════════════════════════════════════════════╣
║                                                                      ║
║  CODER POOL (10 containers)                                          ║
║  ┌─────┬─────────────┬────────┬──────────────────────────┬────────┐  ║
║  │ ID  │ Container   │ Status │ Task                     │ Branch │  ║
║  ├─────┼─────────────┼────────┼──────────────────────────┼────────┤  ║
║  │ C-1 │ swarm-cdr-1 │● BUSY  │ #42 Add auth             │ swm/42 │  ║
║  │ C-2 │ swarm-cdr-2 │● BUSY  │ #43 Fix payments         │ swm/43 │  ║
║  │ C-3 │ swarm-cdr-3 │● BUSY  │ #44 Rate limits          │ swm/44 │  ║
║  │ C-4 │ swarm-cdr-4 │● BUSY  │ #45 Search feature       │ swm/45 │  ║
║  │ C-5 │ swarm-cdr-5 │● BUSY  │ #46 DB migration         │ swm/46 │  ║
║  │ C-6 │ swarm-cdr-6 │● REVS  │ #47 Cache layer (rev)    │ swm/47 │  ║
║  │ C-7 │ swarm-cdr-7 │● BUSY  │ #48 Logging update       │ swm/48 │  ║
║  │ C-8 │ swarm-cdr-8 │○ IDLE  │ —                        │ —      │  ║
║  │ C-9 │ swarm-cdr-9 │○ IDLE  │ —                        │ —      │  ║
║  │C-10 │ swarm-cdr-10│○ IDLE  │ —                        │ —      │  ║
║  └─────┴─────────────┴────────┴──────────────────────────┴────────┘  ║
║                                                                      ║
║  SPECIALIST AGENTS                   MCP SERVERS                     ║
║  ┌─────────────┬────────┐           ┌─────────────┬──────────┐      ║
║  │ Role        │ Status │           │ Server      │ Status   │      ║
║  ├─────────────┼────────┤           ├─────────────┼──────────┤      ║
║  │ Task Mgr    │ ● Idle │           │ Redmine MCP │ ● Online │      ║
║  │ Architect   │ ● Busy │           │ GitHub MCP  │ ● Online │      ║
║  │ Reviewer    │ ● Busy │           │ Codex MCP   │ ● Online │      ║
║  └─────────────┴────────┘           │ CodeGraph   │ ● Online │      ║
║                                      └─────────────┴──────────┘      ║
║                                                                      ║
║  Tasks: Active 7 │ Queued 5 │ Complete 12 │ Failed 1                ║
║                                                                      ║
║  [S]tart  [P]ause  [F]etch Tasks  [D]etail  [L]og  [Q]uit          ║
╚══════════════════════════════════════════════════════════════════════╝
```

### 5.2 Coder Detail View

```
╔══════════════════════════════════════════════════════════════════════╗
║  CODER #1 — swarm-coder-001                                         ║
╠══════════════════════════════════════════════════════════════════════╣
║                                                                      ║
║  Container: swarm-cdr-1    Image: node:22-slim                      ║
║  Profile:   coder-001      Archestra ID: abc-def-123                ║
║  Status:    ● DEVELOPING   MCP Session: active                      ║
║                                                                      ║
║  Current Task: #42 — Add user authentication                        ║
║  Branch: swarm/42/user-authentication                               ║
║  Review Cycles: 0 / 3                                               ║
║                                                                      ║
║  ┌─ WORKSPACE ─────────────────────────────────────────────────────┐ ║
║  │ /workspace/                                                     │ ║
║  │ ├── src/                                                        │ ║
║  │ │   ├── auth/                                                   │ ║
║  │ │   │   ├── jwt-middleware.ts  (NEW)                            │ ║
║  │ │   │   ├── login-handler.ts   (NEW)                            │ ║
║  │ │   │   └── token-refresh.ts   (NEW)                            │ ║
║  │ │   └── routes/                                                 │ ║
║  │ │       └── auth.ts            (MODIFIED)                       │ ║
║  │ └── tests/                                                      │ ║
║  │     └── auth.test.ts           (NEW)                            │ ║
║  └─────────────────────────────────────────────────────────────────┘ ║
║                                                                      ║
║  ┌─ RECENT ACTIVITY ──────────────────────────────────────────────┐  ║
║  │ 14:30:20  git checkout -b swarm/42/user-authentication        │  ║
║  │ 14:30:25  codex: Reading existing auth patterns...             │  ║
║  │ 14:31:02  codex: Writing jwt-middleware.ts                     │  ║
║  │ 14:31:18  codex: Writing login-handler.ts                     │  ║
║  │ 14:31:35  codex: Writing token-refresh.ts                     │  ║
║  │ 14:31:50  codex: Running tests... 4 passed                    │  ║
║  │ 14:32:01  git commit: "Add JWT auth with token refresh"       │  ║
║  │ 14:32:05  git push origin swarm/42/user-authentication        │  ║
║  │ 14:32:10  github: PR #87 created                               │  ║
║  └─────────────────────────────────────────────────────────────────┘ ║
║                                                                      ║
║  [B]ack  [L]ogs  [S]hell  [K]ill                                    ║
╚══════════════════════════════════════════════════════════════════════╝
```

### 5.3 Setup Wizard — Coder Pool Configuration

```
╔══════════════════════════════════════════════════════════════════════╗
║                  ARCHESTRA SWARM — SETUP                             ║
╠══════════════════════════════════════════════════════════════════════╣
║                                                                      ║
║  Step 1 of 5: Archestra Connection                                   ║
║  ──────────────────────────────────                                  ║
║  Archestra URL:  [ https://archestra.local:9000 ]                   ║
║  API Token:      [ ************************************** ]         ║
║  ● Connected to Archestra v2.4.0                                    ║
║                                                                      ║
║  Step 2 of 5: MCP Server Credentials                                 ║
║  ────────────────────────────────────                                ║
║  Redmine URL:    [ https://redmine.example.com ]  ● Connected       ║
║  GitHub Token:   [ ghp_******************************** ]  ● OK     ║
║  OpenAI Key:     [ sk-************************************ ]  ● OK  ║
║  GitHub Repo:    [ org/backend-service ]                            ║
║                                                                      ║
║  Step 3 of 5: Coder Pool Configuration                               ║
║  ──────────────────────────────────────                              ║
║                                                                      ║
║  Pool Size:         [ 10 ] coders                                   ║
║  Docker Image:      [ node:22-slim ]                                ║
║  Workspace Volume:  [ /tmp/swarm-workspaces ]                       ║
║  Git Branch Prefix: [ swarm/ ]                                      ║
║                                                                      ║
║  Provisioning Docker containers...                                   ║
║    ✓ swarm-coder-001  (workspace: /tmp/swarm-ws/001)                ║
║    ✓ swarm-coder-002  (workspace: /tmp/swarm-ws/002)                ║
║    ✓ swarm-coder-003  (workspace: /tmp/swarm-ws/003)                ║
║    ✓ swarm-coder-004  (workspace: /tmp/swarm-ws/004)                ║
║    ✓ swarm-coder-005  (workspace: /tmp/swarm-ws/005)                ║
║    ✓ swarm-coder-006  (workspace: /tmp/swarm-ws/006)                ║
║    ✓ swarm-coder-007  (workspace: /tmp/swarm-ws/007)                ║
║    ✓ swarm-coder-008  (workspace: /tmp/swarm-ws/008)                ║
║    ✓ swarm-coder-009  (workspace: /tmp/swarm-ws/009)                ║
║    ✓ swarm-coder-010  (workspace: /tmp/swarm-ws/010)                ║
║                                                                      ║
║  Cloning org/backend-service into each workspace...                  ║
║    ✓ All 10 workspaces initialized                                  ║
║                                                                      ║
║  Step 4 of 5: Archestra Profiles                                     ║
║  ────────────────────────────────                                    ║
║  Creating 13 profiles (1 task mgr + 1 architect + 10 coders + 1 rev)║
║    ✓ Swarm Task Manager                                             ║
║    ✓ Swarm Architect                                                ║
║    ✓ Swarm Coder 001 ... 010  (10 profiles)                        ║
║    ✓ Swarm Reviewer                                                 ║
║    ✓ Tools assigned (least-privilege per role)                       ║
║                                                                      ║
║  Step 5 of 5: Confirm                                                ║
║  ────────────────────                                                ║
║  Swarm "Backend Feature Swarm" ready to launch.                      ║
║  10 coders | 4 MCP servers | 13 Archestra profiles                  ║
║                                                                      ║
║  [< Back]  [Launch Swarm >]                                         ║
╚══════════════════════════════════════════════════════════════════════╝
```

### 5.4 Parallel Activity Log

```
╔══════════════════════════════════════════════════════════════════════╗
║                    SWARM ACTIVITY LOG                                ║
╠══════════════════════════════════════════════════════════════════════╣
║                                                                      ║
║  14:30:01 INFO  [orchestrator]  Swarm started: 10 coders, 5 tasks   ║
║  14:30:02 INFO  [task_manager]  Fetched 12 issues from Redmine      ║
║  14:30:03 INFO  [orchestrator]  Dispatching 5 tasks to architects   ║
║  14:30:05 INFO  [architect]     #42: Analyzing via CodeGraph...     ║
║  14:30:06 INFO  [architect]     #43: Analyzing via CodeGraph...     ║
║  14:30:07 INFO  [architect]     #44: Analyzing via CodeGraph...     ║
║  14:30:18 INFO  [architect]     #42: Plan ready (7 steps)           ║
║  14:30:19 INFO  [orchestrator]  #42 → Coder C-1 (Docker: cdr-1)    ║
║  14:30:20 INFO  [coder-001]     #42: git checkout swarm/42/auth     ║
║  14:30:22 INFO  [architect]     #43: Plan ready (4 steps)           ║
║  14:30:23 INFO  [orchestrator]  #43 → Coder C-2 (Docker: cdr-2)    ║
║  14:30:24 INFO  [coder-002]     #43: git checkout swarm/43/payments ║
║  14:30:25 INFO  [architect]     #44: Plan ready (3 steps)           ║
║  14:30:26 INFO  [orchestrator]  #44 → Coder C-3 (Docker: cdr-3)    ║
║  14:31:02 INFO  [coder-001]     #42: Writing jwt-middleware.ts      ║
║  14:31:05 INFO  [coder-002]     #43: Reading payment-validator.ts   ║
║  14:31:10 INFO  [coder-003]     #44: Modifying rate-limiter.ts      ║
║  14:31:45 INFO  [coder-002]     #43: Tests passing, PR #88 created  ║
║  14:31:46 INFO  [orchestrator]  #43 → REVIEW (Reviewer)             ║
║  14:32:10 INFO  [coder-001]     #42: PR #87 created                 ║
║  14:32:11 INFO  [orchestrator]  #42 → REVIEW (Reviewer)             ║
║  14:32:15 INFO  [reviewer]      #43: Reviewing PR #88 via Codex    ║
║  14:32:30 INFO  [coder-003]     #44: PR #89 created                 ║
║  14:32:31 INFO  [orchestrator]  #44 → REVIEW (Reviewer)             ║
║  14:32:35 INFO  [reviewer]      #43: APPROVE — clean implementation ║
║  14:32:36 INFO  [orchestrator]  #43 ✓ Complete, C-2 released        ║
║  14:32:37 INFO  [orchestrator]  #46 → Coder C-2 (recycled!)        ║
║  14:32:40 INFO  [reviewer]      #42: REQUEST_CHANGES (1 major)      ║
║  14:32:41 INFO  [orchestrator]  #42 → REVISE (Coder C-1, same ws)  ║
║  14:32:45 INFO  [coder-001]     #42: Addressing review feedback...  ║
║  14:33:10 INFO  [coder-001]     #42: Fixed, pushed to PR #87       ║
║  14:33:11 INFO  [orchestrator]  #42 → REVIEW (Reviewer)             ║
║  14:33:30 INFO  [reviewer]      #42: APPROVE — all fixed            ║
║  14:33:31 INFO  [orchestrator]  #42 ✓ Complete, C-1 released        ║
║                                                                      ║
║  [F]ilter  [C]oder  [T]ask  [P]ause  [Q]uit                        ║
╚══════════════════════════════════════════════════════════════════════╝
```

### 5.5 Metrics View — Pool Utilization

```
╔══════════════════════════════════════════════════════════════════════╗
║                      SWARM METRICS                                   ║
╠══════════════════════════════════════════════════════════════════════╣
║                                                                      ║
║  Runtime: 2h 14m     Completed: 12     Failed: 1     Queue: 5       ║
║                                                                      ║
║  CODER POOL UTILIZATION                                              ║
║  ┌──────────────────────────────────────────────────────────────┐    ║
║  │ 100%│▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░      │    ║
║  │  80%│▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓      │    ║
║  │  60%│▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓    │    ║
║  │  40%│                                                       │    ║
║  │  20%│                                                       │    ║
║  │   0%├──────────────────────────────────────────────────     │    ║
║  │     14:30  14:45  15:00  15:15  15:30  15:45  16:00        │    ║
║  └──────────────────────────────────────────────────────────────┘    ║
║  Average utilization: 72% (7.2 of 10 coders active)                 ║
║                                                                      ║
║  PER-CODER STATS                                                     ║
║  ┌──────┬──────────┬──────────┬───────────┬──────────┐              ║
║  │Coder │ Tasks    │ Commits  │ PRs       │ Revisions│              ║
║  ├──────┼──────────┼──────────┼───────────┼──────────┤              ║
║  │ C-1  │    3     │    8     │    3      │    2     │              ║
║  │ C-2  │    2     │    5     │    2      │    0     │              ║
║  │ C-3  │    2     │    6     │    2      │    1     │              ║
║  │ C-4  │    2     │    4     │    2      │    0     │              ║
║  │ C-5  │    1     │    3     │    1      │    1     │              ║
║  │ C-6  │    1     │    4     │    1      │    2     │              ║
║  │ C-7  │    1     │    2     │    1      │    0     │              ║
║  │ C-8  │    0     │    0     │    0      │    0     │              ║
║  │ C-9  │    0     │    0     │    0      │    0     │              ║
║  │ C-10 │    0     │    0     │    0      │    0     │              ║
║  └──────┴──────────┴──────────┴───────────┴──────────┘              ║
║                                                                      ║
║  [B]ack  [E]xport  [R]eset                                          ║
╚══════════════════════════════════════════════════════════════════════╝
```

---

## 6. Technology Stack

| Component | Technology | Rationale |
|-----------|-----------|-----------|
| Language | TypeScript | Matches Archestra ecosystem |
| Runtime | Node.js 22+ | Same as Archestra backend |
| HTTP Client | `fetch` (native) | No extra dependencies |
| Docker | Docker Engine API | Container management for coder pool |
| CLI | Built-in (minimal) | Simple stdin/stdout |
| Config | `.env` + JSON | Standard setup |
| Logging | `pino` | Consistent with Archestra |

---

## 7. File Structure

```
swarm/
├── package.json             ─ Standalone package
├── tsconfig.json            ─ TypeScript config
├── .env.example             ─ Environment template
├── Dockerfile.coder         ─ Docker image for coder workspaces
├── src/
│   ├── index.ts             ─ CLI entry point
│   ├── types.ts             ─ Zod schemas and types
│   ├── config.ts            ─ Configuration loader
│   ├── archestra-client.ts  ─ REST client for Archestra APIs
│   ├── docker-manager.ts    ─ Docker container management for coder pool
│   ├── coder-pool.ts        ─ Pool manager (acquire/release coders)
│   ├── mcp-registry.ts      ─ Default MCP server configurations
│   ├── roles.ts             ─ Agent role definitions + system prompts
│   ├── workflow.ts          ─ Pipeline state machine
│   ├── orchestrator.ts      ─ Core orchestration engine
│   └── logger.ts            ─ Logging setup
└── README.md                ─ Usage documentation
```

---

## 8. Archestra APIs Consumed

| Endpoint | Used For |
|---------|---------|
| `POST /api/agents` | Create 13 profiles (1 task mgr + 1 architect + 10 coders + 1 reviewer) |
| `GET /api/agents` | List/find existing profiles |
| `POST /api/mcp-servers` | Register MCP server instances |
| `GET /api/mcp-servers` | Check server status |
| `GET /api/mcp-servers/:id/tools` | Discover available tools |
| `POST /api/agents/:id/tools` | Assign tools to profiles |
| `POST /v1/mcp/:profileId` | Execute MCP tool calls via gateway (per-coder sessions) |
| `DELETE /v1/mcp/sessions/:profileId` | Clean up sessions |
| `POST /api/limits` | Set per-coder cost limits |
| `POST /api/tool-invocation-policies` | Security restrictions |

---

## 9. Security Considerations

1. **Workspace isolation**: Each coder runs in its own Docker container. No shared filesystem, no shared git state.
2. **Credentials scoped**: Each container only receives the tokens it needs. Redmine keys never enter coder containers.
3. **Archestra least-privilege**: Each coder profile only has Codex + GitHub tools. Cannot access Redmine.
4. **Dual-LLM defense**: Archestra sanitizes tool responses for all MCP calls.
5. **Cost containment**: Per-coder token limits prevent any single coder from burning budget.
6. **Branch isolation**: Each coder works on its own branch. No direct pushes to main.
7. **Audit trail**: All MCP tool calls traced via Archestra's OpenTelemetry.

---

## 10. Docker Networking

```
┌─────────────────────────────────────────────────────────────────┐
│                     Docker Network: swarm-net                    │
│                                                                  │
│  ┌──────────────┐                                               │
│  │  Swarm App   │──────┐                                        │
│  │  (host)      │      │                                        │
│  └──────────────┘      │                                        │
│                         │                                        │
│            ┌────────────▼────────────┐                           │
│            │    Archestra Platform   │                           │
│            │    :9000                │                           │
│            └────────────────────────┘                           │
│                         ▲                                        │
│          ┌──────────────┼──────────────┐                        │
│          │              │              │                         │
│  ┌───────┴───┐  ┌───────┴───┐  ┌───────┴───┐                   │
│  │ coder-001 │  │ coder-002 │  │ coder-010 │                   │
│  │ :3001     │  │ :3002     │  │ :3010     │                   │
│  │           │  │           │  │           │                   │
│  │ Codex MCP │  │ Codex MCP │  │ Codex MCP │                   │
│  │ Server    │  │ Server    │  │ Server    │                   │
│  └───────────┘  └───────────┘  └───────────┘                   │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

---

## 11. Future Enhancements

- Web UI dashboard with real-time coder pool visualization
- Auto-scaling: spawn more coders when queue grows, scale down when idle
- Custom workflow definitions via YAML
- Jira MCP integration (swap for Redmine)
- Human-in-the-loop approval gates (pause before merge)
- CI/CD awareness: wait for GitHub Actions to pass before review
- Coder specialization: assign coders to specific languages/areas
- Persistent workspaces: keep containers warm between tasks
