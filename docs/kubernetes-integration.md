# Live Kubernetes Integration & Cluster Explorer

This document describes OpsPilot's read-only Kubernetes API integration and the **Live Cluster Explorer** (`/live-cluster`).

---

## 1. Architecture

OpsPilot keeps live Kubernetes discovery strictly separated from its PostgreSQL/JPA persistence layer:

```
React Frontend (/live-cluster)
   │  Axios (/api/v1/kubernetes/*)
   ▼
KubernetesController (Read-Only GET endpoints)
   ├── KubernetesClusterService     → Connection check + Nodes
   ├── KubernetesNamespaceService   → Namespaces
   ├── KubernetesWorkloadService    → Pods, Pod Details, Deployments, Services
   ├── KubernetesLogService         → Container Logs (current & previous, max 500 lines)
   └── KubernetesEventService       → Namespace & Pod Events
         │
         ▼
   ApiClient (io.kubernetes:client-java:20.0.1)
         │
         ▼
   Kubernetes API Server
```

- **No JPA mixing:** Kubernetes endpoints never read from or write to PostgreSQL.
- **No silent mock fallback:** If the cluster is unreachable or RBAC forbids access, OpsPilot returns an explicit `UNAVAILABLE` connection state or HTTP `401`/`403`/`404`/`503` error JSON (without stack traces or credentials).
- **Read-only by design:** No `POST`, `PUT`, `PATCH`, or `DELETE` routes exist under `/api/v1/kubernetes`.

---

## 2. Java Client Dependency & Compatibility

Defined in `pom.xml`:

- `io.kubernetes:client-java:20.0.1`
- `io.kubernetes:client-java-extended:20.0.1`

Compatible with **Java 21** and **Spring Boot 3.3.5**.

---

## 3. Environment-Aware Configuration (`KubernetesConfig`)

`src/main/java/com/example/OpsPilot/kubernetes/config/KubernetesConfig.java` supports two modes via `kubernetes.mode` (or env var `KUBERNETES_MODE`):

| Mode | Trigger | Credential Source |
|---|---|---|
| `local` (default) | `kubernetes.mode=local` | Loads `kubernetes.kubeconfig.path`, `$KUBECONFIG`, or `$HOME/.kube/config` and uses the current context. |
| `in-cluster` | `kubernetes.mode=in-cluster` | Uses `ClientBuilder.cluster()` to read the Pod's injected ServiceAccount token and CA certificate. |

- Connect timeout: `10s`; read timeout: `15s`.
- If kubeconfig is missing or invalid on startup, the application still boots (so core OpsPilot features continue working) while `/api/v1/kubernetes/connection` reports `connected: false` and `dataSource: "UNAVAILABLE"`.
- Never commit kubeconfig files, client certificates, or bearer tokens into the repository.

---

## 4. Least-Privilege Read-Only RBAC

Manifests in `k8s/opspilot/`:

- `serviceaccount.yaml` — `ServiceAccount` `opspilot-reader` in namespace `opspilot`.
- `role.yaml` —
  - `ClusterRole/opspilot-cluster-reader`: `get`, `list`, `watch` on cluster-scoped `nodes` and `namespaces`.
  - `ClusterRole/opspilot-namespace-reader`: `get`, `list`, `watch` on `pods`, `pods/log`, `services`, `events` (`""`) and `deployments`, `replicasets` (`apps`).
- `rolebinding.yaml` — binds both roles to `ServiceAccount/opspilot-reader` in `opspilot` (enabling multi-namespace exploration for faculty demos).

Forbidden in this phase: `cluster-admin`, wildcard verbs (`*`), wildcard resources (`*`), or any mutating verb (`create`, `update`, `patch`, `delete`).

`k8s/backend/deployment.yml` attaches `serviceAccountName: opspilot-reader` and sets `KUBERNETES_MODE=in-cluster`.

---

## 5. REST API Reference (`/api/v1/kubernetes`)

| Method | Path | Query Params | Description |
|---|---|---|---|
| `GET` | `/connection` | — | Cluster reachability, context/cluster name, K8s version, `LIVE` / `UNAVAILABLE`. |
| `GET` | `/namespaces` | — | List namespaces (`name`, `status`, `creationTimestamp`). |
| `GET` | `/nodes` | — | List nodes with condition-derived readiness, roles, kubelet version, capacity, allocatable. |
| `GET` | `/pods` | `namespace` (opt.) | List pods with `displayStatus` enriched from container waiting reasons (`CrashLoopBackOff`, `ImagePullBackOff`, `ErrImagePull`). |
| `GET` | `/pods/{namespace}/{podName}` | — | Detailed pod metadata, containers, states, resource requests/limits, and pod conditions (`404` if missing). |
| `GET` | `/deployments` | `namespace` (opt.) | List deployments with replica counts, images, and conditions. |
| `GET` | `/services` | `namespace` (opt.) | List services with type, cluster IP, external IPs, ports, and selectors. |
| `GET` | `/pods/{namespace}/{podName}/logs` | `container`, `tailLines` (default `100`, max `500`), `previous` (`false`) | Retrieve live or previous container logs without storing logs in PostgreSQL or logging output to backend logs. |
| `GET` | `/events` | `namespace` (opt.) | List `Normal` and `Warning` events sorted newest-first (`lastTimestamp`, `series.lastObservedTime`, or `eventTime`). |
| `GET` | `/pods/{namespace}/{podName}/events` | — | List events specifically for `Pod/{podName}` in `{namespace}`. |

### Error Status Codes

- `400`: Invalid namespace, pod, container name, or non-positive `tailLines`.
- `401` / `403`: Kubernetes authentication or RBAC authorization failure.
- `404`: Pod, container, or previous container logs not found.
- `503`: Kubernetes API server unreachable or timed out.
- `500`: Unexpected server error (sanitized; no stack traces returned).

---

## 6. Local `kind` & Demo Workload Guide

### Create Cluster & Apply RBAC

```bash
kind create cluster --name opspilot-demo
kubectl get nodes
kubectl get namespaces

kubectl apply -f k8s/base/namespace.yml
kubectl apply -f k8s/opspilot/serviceaccount.yaml
kubectl apply -f k8s/opspilot/role.yaml
kubectl apply -f k8s/opspilot/rolebinding.yaml
```

### Deploy Demo Workloads (`opspilot-demo` namespace)

Manifests under `k8s/demo/`:

- `namespace.yaml` — creates `opspilot-demo`.
- `healthy-frontend.yaml` — `nginx:1.27-alpine` Deployment + ClusterIP Service.
- `healthy-backend.yaml` — `httpd:2.4-alpine` Deployment + ClusterIP Service.
- `failed-worker.yaml` — `busybox:1.36` Deployment that logs startup, simulated DB connection failure (`db.internal:5432`), and exits `1` so Kubernetes places it into `CrashLoopBackOff`.

Apply and inspect:

```bash
kubectl apply -k k8s/demo/
kubectl get pods -n opspilot-demo
```

Verify RBAC read-only enforcement (if testing impersonation):

```bash
kubectl auth can-i list pods --as=system:serviceaccount:opspilot:opspilot-reader -n opspilot-demo      # yes
kubectl auth can-i delete pods --as=system:serviceaccount:opspilot:opspilot-reader -n opspilot-demo    # no
```

Cleanup:

```bash
kubectl delete -k k8s/demo/
kind delete cluster --name opspilot-demo
```

---

## 7. Frontend Usage (`/live-cluster`)

1. Open **Live Cluster** in the sidebar.
2. Check the **Cluster Connection Card** (`Connected`, cluster name, Kubernetes version, `LIVE` badge).
3. Review live cluster statistics (Nodes, Namespaces, Total Pods, Running Pods, Unhealthy Pods).
4. Select `opspilot-demo` in the **Namespace** dropdown.
5. Click `demo-failed-worker-...` in the **Pods** table to view:
   - `CrashLoopBackOff` status and live restart count.
   - **Pod Details** (container image `busybox:1.36`, waiting reason, resource requests/limits, conditions).
   - **Container Logs** (`[ERROR] Connection refused...`) with container selector, tail line limit (`50`–`500`), **Previous** container toggle, copy button, and auto-refresh selector (`Off`, `10s`, `15s`, `30s`).
   - **Kubernetes Events** highlighting `Warning` (`BackOff`) events alongside `Normal` events.
6. Select `demo-frontend-...` or `demo-backend-...` to compare healthy pod logs and readiness.

---

## 8. Docker Networking & Remote Deployment Limitations

- **Local backend + local `kind`:** Works directly via `~/.kube/config` (`https://127.0.0.1:<port>`).
- **Docker Compose backend + local `kind`:** Inside a Docker container, `127.0.0.1` refers to the backend container, **not** the macOS/Linux host. By default, OpsPilot does **not** mount `~/.kube/config` into containers. To connect a containerized backend to a host `kind` cluster explicitly during local testing, you must pass an explicit kubeconfig targeting `host.docker.internal` (or attach the backend to the `kind` Docker network and target the control-plane container IP/port).
- **Remote / EC2-hosted backend:** A local `kind` cluster running on a developer laptop is **not** reachable from an EC2 instance. For remote/cloud deployments, deploy OpsPilot inside the target Kubernetes cluster using `k8s/backend/deployment.yml` (`KUBERNETES_MODE=in-cluster` + `opspilot-reader` ServiceAccount).

---

## 9. Known Limitations

- Read-only phase: workload restarts, scaling, and pod deletion are intentionally disabled.
- Node/pod live CPU & memory utilization gauges are out of scope for this phase (only Kubernetes `capacity` and `allocatable` / `requests` and `limits` are displayed); Prometheus integration handles time-series utilization separately.
- Polling refreshes snapshots every 10–30s when enabled rather than opening persistent WebSocket log streams.

