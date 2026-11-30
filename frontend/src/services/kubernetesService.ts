import api from './api';
import type {
  K8sConnection, K8sNamespace, K8sNode, K8sPod,
  K8sDeployment, K8sService, K8sEvent, PodLog, PodLogOptions
} from '../types/kubernetes';

const BASE = '/kubernetes';

export const kubernetesService = {
  /** Check cluster connectivity */
  getConnection: (signal?: AbortSignal): Promise<K8sConnection> =>
    api.get(`${BASE}/connection`, { signal }).then(r => r.data),

  /** List all namespaces */
  getNamespaces: (signal?: AbortSignal): Promise<K8sNamespace[]> =>
    api.get(`${BASE}/namespaces`, { signal }).then(r => r.data),

  /** List all nodes */
  getNodes: (signal?: AbortSignal): Promise<K8sNode[]> =>
    api.get(`${BASE}/nodes`, { signal }).then(r => r.data),

  /** List pods — optionally filter by namespace */
  getPods: (namespace?: string, signal?: AbortSignal): Promise<K8sPod[]> =>
    api.get(`${BASE}/pods`, { params: namespace ? { namespace } : {}, signal }).then(r => r.data),

  /** Get details for a single pod */
  getPodDetails: (namespace: string, podName: string, signal?: AbortSignal): Promise<K8sPod> =>
    api.get(`${BASE}/pods/${encodeURIComponent(namespace)}/${encodeURIComponent(podName)}`, { signal }).then(r => r.data),

  /** List deployments — optionally filter by namespace */
  getDeployments: (namespace?: string, signal?: AbortSignal): Promise<K8sDeployment[]> =>
    api.get(`${BASE}/deployments`, { params: namespace ? { namespace } : {}, signal }).then(r => r.data),

  /** List services — optionally filter by namespace */
  getServices: (namespace?: string, signal?: AbortSignal): Promise<K8sService[]> =>
    api.get(`${BASE}/services`, { params: namespace ? { namespace } : {}, signal }).then(r => r.data),

  /** Get pod logs */
  getPodLogs: (
    namespace: string,
    podName: string,
    options: PodLogOptions = {},
    signal?: AbortSignal
  ): Promise<PodLog> =>
    api.get(`${BASE}/pods/${encodeURIComponent(namespace)}/${encodeURIComponent(podName)}/logs`, {
      params: {
        ...(options.container ? { container: options.container } : {}),
        tailLines: options.tailLines ?? 100,
        previous: options.previous ?? false,
      },
      signal,
    }).then(r => r.data),

  /** List events — optionally filter by namespace */
  getEvents: (namespace?: string, signal?: AbortSignal): Promise<K8sEvent[]> =>
    api.get(`${BASE}/events`, { params: namespace ? { namespace } : {}, signal }).then(r => r.data),

  /** List events for a specific pod */
  getPodEvents: (namespace: string, podName: string, signal?: AbortSignal): Promise<K8sEvent[]> =>
    api.get(`${BASE}/pods/${encodeURIComponent(namespace)}/${encodeURIComponent(podName)}/events`, { signal }).then(r => r.data),
};
