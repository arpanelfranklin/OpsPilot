# OpsPilot — Kubernetes Operations Intelligence Platform

OpsPilot is a full-stack Kubernetes Operations Intelligence Platform combining incident tracking, workload visibility, AI-assisted root cause analysis, and a **Live Cluster Explorer** powered directly by the official Kubernetes Java Client.

---

## Architecture

```
React 18 + TypeScript + Vite / Nginx
        │
        │  HTTP REST (/api/v1/...)
        ▼
Spring Boot 3 (Java 21) Backend
   ├── Core OpsPilot Domain (PostgreSQL + JPA)
   │     ├── /api/v1/incidents/**
   │     ├── /api/v1/workloads/**
   │     └── /api/v1/cluster/**
   └── Live Kubernetes Integration (Read-Only, Independent of JPA)
         └── /api/v1/kubernetes/**
               ├── KubernetesConfig (local kubeconfig | in-cluster ServiceAccount)
               ├── KubernetesClusterService
               ├── KubernetesNamespaceService
               ├── KubernetesWorkloadService
               ├── KubernetesLogService
               └── KubernetesEventService
                     │
                     ▼  Kubernetes Java Client (v20.0.1)
               Kubernetes API Server (kind / remote cluster)
```

---

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Axios, Lucide Icons
- **Backend:** Spring Boot 3.3.5, Java 21, Maven, Spring Data JPA, Lombok, Official Kubernetes Java Client (`io.kubernetes:client-java:20.0.1`)
- **Database:** PostgreSQL 16
- **Infrastructure:** Docker, Docker Compose, Nginx reverse proxy, Kubernetes (`k8s/`), `kind`

---

## Quick Start (Local Development + `kind` Demo)

### 1. Create and Verify a Local `kind` Cluster

```bash
kind create cluster --name opspilot-demo
kubectl get nodes
kubectl get namespaces
```

### 2. Deploy the Read-Only RBAC & Demo Workloads

```bash
# Apply OpsPilot namespace and least-privilege read-only RBAC
kubectl apply -f k8s/base/namespace.yml
kubectl apply -f k8s/opspilot/serviceaccount.yaml
kubectl apply -f k8s/opspilot/role.yaml
kubectl apply -f k8s/opspilot/rolebinding.yaml

# Deploy demo workloads (healthy frontend, healthy backend, failing worker)
kubectl apply -k k8s/demo/
kubectl get pods -n opspilot-demo -w
```

### 3. Start PostgreSQL & Spring Boot Backend (Local Mode)

Ensure PostgreSQL is running (or start just Postgres via Docker Compose):

```bash
docker compose up -d postgres
```

Run the Spring Boot backend using your local `~/.kube/config`:

```bash
./mvnw spring-boot:run
```

> **Java Note:** If multiple JDKs are installed on macOS, use Java 21 (`JAVA_HOME=$(/usr/libexec/java_home -v 21)` or `/opt/homebrew/opt/openjdk@21`).

### 4. Start the React Frontend

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173/live-cluster** to explore the live `kind` cluster.

### 5. Verify Endpoints Directly

```bash
curl -s http://localhost:8080/api/v1/kubernetes/connection | jq
curl -s http://localhost:8080/api/v1/kubernetes/namespaces | jq
curl -s "http://localhost:8080/api/v1/kubernetes/pods?namespace=opspilot-demo" | jq
curl -s "http://localhost:8080/api/v1/kubernetes/events?namespace=opspilot-demo" | jq
```

### 6. Cleanup Demo Workloads

```bash
kubectl delete -k k8s/demo/
# Optional: remove the entire kind cluster
kind delete cluster --name opspilot-demo
```

---

## Docker Compose & Deployment Notes

```bash
docker compose up --build
```

- Frontend runs on `http://localhost:3000` (Nginx proxies `/api/` to `http://backend:8080`).
- Backend runs on `http://localhost:8080`.
- **Important:** A local `kind` cluster bound to `127.0.0.1` on your laptop is **not** automatically reachable from inside a Docker container or from an EC2-hosted backend (`localhost` inside a container refers to the container itself). See [Kubernetes Integration Guide](docs/kubernetes-integration.md) for local, Docker, and in-cluster networking details.

---

## Running Tests

### Backend Tests

```bash
./mvnw test -Dtest=KubernetesMappersTest,KubernetesServicesTest,KubernetesControllerTest
```

### Frontend Tests & Build

```bash
cd frontend
npm test
npm run build
```

---

## Documentation

- [Live Kubernetes Integration & Cluster Explorer Guide](docs/kubernetes-integration.md)

