# Live Cluster Explorer — Implementation Summary & Run Guide

This document summarizes what was implemented for OpsPilot's **Live Cluster Explorer** (`/live-cluster`) and provides step-by-step instructions to run and demonstrate it locally with `kind`.

---

## 1. What Was Built & Updated

### Backend (Spring Boot + Kubernetes Java Client `20.0.1`)
- **Environment-Aware Client (`KubernetesConfig`):** Supports `local` mode (loads `~/.kube/config` or `$KUBECONFIG`, resolves the active context name, configures 10s connect / 15s read timeouts, and boots cleanly even if kubeconfig is missing) and `in-cluster` mode (ServiceAccount authentication).
- **Read-Only REST API (`/api/v1/kubernetes`):**
  - `GET /connection` — cluster reachability, context name, Kubernetes version, `LIVE` / `UNAVAILABLE` status.
  - `GET /namespaces` — live namespace list.
  - `GET /nodes` — live nodes with condition-derived readiness, roles, kubelet version, capacity, and allocatable resources.
  - `GET /pods?namespace=` & `GET /pods/{namespace}/{podName}` — live pods with `displayStatus` enriched from container waiting reasons (`CrashLoopBackOff`, `ImagePullBackOff`, `ErrImagePull`), resource requests/limits, and pod conditions.
  - `GET /deployments?namespace=` — live deployments with replica counts, images, and conditions.
  - `GET /services?namespace=` — live services with type, cluster/external IPs, ports, and selectors.
  - `GET /pods/{namespace}/{podName}/logs` — live and previous container logs (capped at 500 lines, validated inputs, never persisted to PostgreSQL).
  - `GET /events?namespace=` & `GET /pods/{namespace}/{podName}/events` — `Normal` and `Warning` events sorted newest-first.
- **Quantity & Validation Fixes:**
  - Fixed `PodMapper` and `NodeMapper` to format Kubernetes quantities with `toSuffixedString()` (e.g., `10m`, `32Mi`, `8Gi`).
  - Added shared input validation (`KubernetesValidation`) and clean `400`/`401`/`403`/`404`/`503` error responses (`KubernetesExceptionHandler`) without stack traces or credentials.

### Kubernetes RBAC & Demo Workloads
- **Least-Privilege Read-Only RBAC (`k8s/opspilot/`):** `opspilot-reader` ServiceAccount with `get`, `list`, `watch` permissions only (no `cluster-admin`, no wildcard verbs/resources, no write permissions). Wired into `k8s/backend/deployment.yml` and `k8s/deploy.sh`.
- **Demo Workloads (`k8s/demo/`):** `opspilot-demo` namespace containing `demo-frontend` (`nginx:1.27-alpine`), `demo-backend` (`httpd:2.4-alpine`), and `demo-failed-worker` (`busybox:1.36` that simulates a database connection error and exits `1` to enter `CrashLoopBackOff`).

### Frontend (`/live-cluster`)
- Added **Live Cluster** to the sidebar (`Sidebar.tsx`) and `/live-cluster` route (`App.tsx`).
- Implemented `LiveClusterPage.tsx` and components under `frontend/src/components/kubernetes/`:
  - `ClusterConnectionCard`, `NamespaceSelector`, `PodTable`, `PodDetailsPanel`, `ContainerSelector`, `PodLogViewer`, `KubernetesEvents`, `DeploymentTable`, `ServiceTable`, and `NodeTable`.
- Supports manual refresh, configurable polling (`Off`, `10s`, `15s`, `30s`), stale-request cancellation via `AbortController`, and explicit disconnected/error/empty states.

### Automated Tests
- **Backend (`20/20` passing):** `KubernetesMappersTest`, `KubernetesServicesTest`, `KubernetesControllerTest` (including read-only `405` verification).
- **Frontend (`5/5` passing):** `LiveClusterPage.test.tsx` (Vitest + React Testing Library) and `tsc && vite build`.

---

## 2. How to Run Locally with `kind`

### Step 1: Create the `kind` Cluster & Deploy RBAC + Demo Workloads

```bash
kind create cluster --name opspilot-demo
kubectl get nodes

# Apply OpsPilot namespace and read-only RBAC
kubectl apply -f k8s/base/namespace.yml
kubectl apply -f k8s/opspilot/serviceaccount.yaml
kubectl apply -f k8s/opspilot/role.yaml
kubectl apply -f k8s/opspilot/rolebinding.yaml

# Deploy demo workloads into opspilot-demo
kubectl apply -k k8s/demo/
kubectl get pods -n opspilot-demo
```

### Step 2: Start PostgreSQL & Spring Boot Backend

```bash
# Start PostgreSQL
docker compose up -d postgres

# Run backend using Java 21 and local ~/.kube/config
JAVA_HOME=/opt/homebrew/opt/openjdk@21 ./mvnw spring-boot:run
```

Backend runs at `http://localhost:8080`.

### Step 3: Start the React Frontend

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173/live-cluster**.

---

## 3. Faculty Demo Walkthrough

1. Open **Live Cluster** in the sidebar (`/live-cluster`).
2. Verify the **Cluster Connection Card** shows `Connected` and `LIVE`.
3. Select `opspilot-demo` in the **Namespace** dropdown.
4. Click `demo-failed-worker-...` in the **Pods** table to inspect:
   - `CrashLoopBackOff` status and restart count.
   - **Pod Details** (container state, waiting reason, resource requests/limits).
   - **Container Logs** showing `[ERROR] Connection refused` (toggle **Previous** to view prior container logs).
   - **Kubernetes Events** highlighting `Warning` (`BackOff`) events.
5. Click `demo-frontend-...` or `demo-backend-...` to compare healthy pod status and logs.

---

## 4. Running Tests & Cleanup

### Run Backend Tests
```bash
JAVA_HOME=/opt/homebrew/opt/openjdk@21 ./mvnw test -Dtest=KubernetesMappersTest,KubernetesServicesTest,KubernetesControllerTest
```

### Run Frontend Tests & Build
```bash
cd frontend
npm test
npm run build
```

### Cleanup Demo Cluster
```bash
kubectl delete -k k8s/demo/
kind delete cluster --name opspilot-demo
```
