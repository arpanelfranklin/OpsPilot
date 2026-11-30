# OpsPilot AI Operations Assistant — Live Kubernetes Integration (`agent-ai`)

This document explains in detail how the **OpsPilot AI Assistant** (`/assistant`) works, how it was upgraded to inspect the live **`kind`** Kubernetes cluster in real time, and how both the built-in **Autonomous SRE Engine** and optional **Live Cloud LLMs** (Gemini, OpenAI, Groq, or custom endpoints) operate.

---

## 1. Architecture & Request Flow

Before the update, the AI Assistant relied solely on static/seeded incident data (`prod-cluster-alpha`, `INC-102`) in `aiEngine.ts` and `mockChat.ts`. It now follows a 3-tier resolution pipeline inside `frontend/src/services/aiService.ts`:

```
User Query in ChatWindow (/assistant)
   │
   ▼
aiService.sendQuery(query, history)
   │
   ├── 1. Live Cloud LLM Configured? (API key present & provider != 'autonomous')
   │      ├── Calls buildLiveClusterContextText() → live kind snapshot
   │      ├── Injects live K8s telemetry into SYSTEM_PROMPT
   │      ├── Calls queryLiveLLM() (Gemini / OpenAI / Groq / Custom)
   │      ├── Attaches real K8s evidence cards (or INC-102 evidence if applicable)
   │      └── On API error → falls through seamlessly to Step 2
   │
   ├── 2. Live Kubernetes Autonomous Diagnostics (tryAnswerWithLiveCluster)
   │      ├── Evaluates whether query targets live cluster, pods, nodes, logs, events, or failures
   │      ├── Calls OpsPilot Read-Only K8s API (/api/v1/kubernetes/*)
   │      ├── Pulls live logs from unhealthy pods (current + previous container logs)
   │      ├── Synthesizes Markdown RCA + real Evidence Cards (pods, events, logs)
   │      └── Returns null only for legacy INC-102/mock or general DevOps queries
   │
   └── 3. Fallback Autonomous SRE Engine (queryAutonomousEngine)
          └── Handles legacy INC-102 scenarios, DevOps runbooks, YAML/Dockerfile generation,
              and general Kubernetes/Linux/networking questions offline
```

---

## 2. Files Created & Modified

| File | Role |
|---|---|
| `frontend/src/services/aiLiveClusterAnalyzer.ts` *(Created)* | Core live-cluster telemetry fetcher, prompt router, root-cause analyzer, and evidence card builder. |
| `frontend/src/services/aiService.ts` *(Modified)* | Live welcome greeting (`getInitialHistory`) + 3-tier `sendQuery` orchestration across Live LLM, Live Cluster Analyzer, and Autonomous Engine. |
| `frontend/src/services/aiLiveProvider.ts` *(Modified)* | Extended `callGemini`, `callOpenAICompatible`, and `queryLiveLLM` to accept `liveClusterContext` and inject live `kind` state into the system prompt. |
| `frontend/src/components/chat/ChatWindow.tsx` *(Modified)* | Updated default quick-prompt chips to surface live-cluster diagnostics first while retaining `INC-102` prompts. |
| `frontend/src/services/__tests__/aiLiveClusterAnalyzer.test.ts` *(Created)* | Unit tests verifying live `CrashLoopBackOff` root-cause diagnosis, evidence card extraction, and legacy `INC-102` isolation. |

---

## 3. How `aiLiveClusterAnalyzer.ts` Works in Detail

### A. Live Cluster Snapshot Collection (`fetchLiveClusterSnapshot`)
1. Checks `kubernetesService.getConnection()` (`/api/v1/kubernetes/connection`).
   - If `connected === false`, returns immediately without throwing and surfaces a clear **Live Kubernetes Cluster Unavailable** message (never fabricates live data).
2. Fetches live cluster resources in parallel:
   - `kubernetesService.getNamespaces()`
   - `kubernetesService.getNodes()`
   - `kubernetesService.getPods()`
   - `kubernetesService.getEvents()`
3. Identifies unhealthy pods (`displayStatus !== 'Running' && displayStatus !== 'Succeeded'`), up to the first 3 unhealthy pods, and fetches their container logs via `kubernetesService.getPodLogs(namespace, name, { container, tailLines: 25, previous: false })`.
   - If current logs are empty, automatically attempts `previous: true` so crashed containers still yield diagnostic output.

### B. Query Routing (`shouldUseLiveCluster` & `isLegacyMockIncidentQuery`)
- **Legacy Isolation:** Queries explicitly referencing `inc-102`, `inc-101`, `inc-099`, `chat-backend`, or `prod-cluster-alpha` return `null` from `tryAnswerWithLiveCluster`, preserving the original simulated incident walkthrough.
- **Live Routing:** Queries mentioning `live`, `kind`, `opspilot-demo`, `demo-failed-worker`, `demo-worker`, `demo-backend`, `demo-frontend`, `failing`, `unhealthy`, `crash`, `diagnose`, `pod`, `node`, `namespace`, `event`, `log`, `cluster status`, or `cluster health` are answered directly from the live `kind` cluster.

### C. Diagnostic Modes Supported Without an External LLM Key
1. **Failing / Unhealthy Pod Root Cause Analysis (`fail`, `unhealthy`, `crash`, `diagnose`, `log`, `demo-failed-worker`):**
   - Inspects the primary unhealthy pod (e.g., `opspilot-demo/demo-failed-worker-...` in `CrashLoopBackOff`), displays restart count and node placement, embeds the last 10 lines of live container logs, detects patterns such as `Connection refused` / database errors, and attaches **Pod**, **Event** (`Warning` / `BackOff`), and **Log** (`FATAL` / `WARN` / `INFO`) evidence cards.
   - If all pods are healthy, reports the live healthy summary instead.
2. **Live Kubernetes Events (`event`, `warning`):**
   - Summarizes live `Warning` and `Normal` event counts (filtered to `opspilot-demo` when mentioned) with structured event evidence cards.
3. **Live Pods Inspection (`opspilot-demo`, `pod`):**
   - Lists pods with live `displayStatus`, restart counts, and node names alongside pod and event evidence cards.
4. **Cluster Status & Nodes Overview:**
   - Displays live cluster context (`kind-kind`), Kubernetes version (`v1.35.0`), node readiness, roles, CPU/memory capacity, namespace list, and Running vs. Unhealthy pod counts.

### D. Live Cloud LLM Context Injection (`buildLiveClusterContextText`)
When a user configures Gemini, OpenAI, Groq, or a custom OpenAI-compatible endpoint in **AI Settings**, `buildLiveClusterContextText()` builds a structured text summary containing:
- Cluster context and Kubernetes version
- Node names, readiness, and roles
- Active namespaces
- Total / Running / Unhealthy pod counts
- Detailed unhealthy pod states, recent container log lines, and recent `Warning` events

This snapshot is appended to the LLM's `systemInstruction` / `system` message so the cloud model reasons over your actual running `kind` cluster rather than stale static data.

---

## 4. Dynamic Welcome Greeting (`aiService.getInitialHistory`)

When `/assistant` opens or the user clicks **Reset**, `aiService.getInitialHistory()`:
1. Calls `kubernetesService.getConnection()`.
2. If connected, greets the user with the live cluster context (`kind-kind`, `v1.35.0`) and suggests live diagnostic prompts:
   - `Diagnose failing pods in live cluster`
   - `Show live cluster status & nodes`
   - `Show pods in opspilot-demo`
   - `Show recent live cluster events`
   - `Why is the backend unhealthy?`
3. If the cluster is disconnected, falls back to the seeded welcome history (`initialChatMessages`).

---

## 5. Security & Read-Only Guarantees

- The AI Assistant communicates **only** with OpsPilot's read-only `GET /api/v1/kubernetes/*` endpoints.
- It never executes `kubectl` commands, mutates pods/deployments, or persists container logs to PostgreSQL.
- Remediation suggestions remain advisory text/commands for the operator to review.

---

## 6. Verification & Demo Instructions

### Run Automated Tests
```bash
cd frontend
npm test
npm run build
```
Verified test suites:
- `src/services/__tests__/aiLiveClusterAnalyzer.test.ts` (`2/2` passing — mocks `kubernetesService`)
- `src/pages/__tests__/LiveClusterPage.test.tsx` (`5/5` passing — mocks `kubernetesService`)

### Live Demo Steps (`/assistant`)
1. Ensure your `kind` cluster (`opspilot-demo` namespace applied), Spring Boot backend (`:8080`), and Vite frontend (`:5173`) are running.
2. Open **http://localhost:5173/assistant**.
3. Click **"Diagnose failing pods in live cluster"** to show real-time root-cause analysis of `demo-failed-worker` (`CrashLoopBackOff`, live `[ERROR] Connection refused` logs, and `BackOff` warning events).
4. Click **"Show live cluster status & nodes"** to show `kind-kind` (`v1.35.0`), `kind-control-plane`, and `kind-worker`.
5. Optionally click **"Why is the backend unhealthy?"** to demonstrate the legacy `INC-102` incident scenario still works alongside live diagnostics.
