import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Boxes,
  Clock,
  FolderTree,
  Layers,
  Network,
  Radio,
  RefreshCw,
  Server,
  ShieldCheck,
} from 'lucide-react';
import axios from 'axios';
import { kubernetesService } from '../services/kubernetesService';
import type {
  K8sConnection,
  K8sDeployment,
  K8sEvent,
  K8sNamespace,
  K8sNode,
  K8sPod,
  K8sService,
  K8sStatus,
  PodLog,
} from '../types/kubernetes';
import { ClusterConnectionCard } from '../components/kubernetes/ClusterConnectionCard';
import { NamespaceSelector } from '../components/kubernetes/NamespaceSelector';
import { NodeTable } from '../components/kubernetes/NodeTable';
import { PodTable } from '../components/kubernetes/PodTable';
import { PodDetailsPanel } from '../components/kubernetes/PodDetailsPanel';
import { PodLogViewer } from '../components/kubernetes/PodLogViewer';
import { KubernetesEvents } from '../components/kubernetes/KubernetesEvents';
import { DeploymentTable } from '../components/kubernetes/DeploymentTable';
import { ServiceTable } from '../components/kubernetes/ServiceTable';
import { LoadingState } from '../components/common/LoadingState';

type ExplorerTab = 'pods' | 'deployments' | 'services' | 'nodes' | 'events';

function extractErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { error?: string; message?: string } | undefined;
    if (data?.error) return data.error;
    if (data?.message) return data.message;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function isAbortError(err: unknown): boolean {
  return (
    axios.isCancel(err) ||
    (err instanceof Error && (err.name === 'AbortError' || err.name === 'CanceledError'))
  );
}

export const LiveClusterPage: React.FC = () => {
  const [connection, setConnection] = useState<K8sConnection | null>(null);
  const [connStatus, setConnStatus] = useState<K8sStatus>('connecting');
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);
  const [pollIntervalMs, setPollIntervalMs] = useState<number>(0);

  const [namespaces, setNamespaces] = useState<K8sNamespace[]>([]);
  const [nodes, setNodes] = useState<K8sNode[]>([]);
  const [selectedNamespace, setSelectedNamespace] = useState<string>('');

  const [pods, setPods] = useState<K8sPod[]>([]);
  const [deployments, setDeployments] = useState<K8sDeployment[]>([]);
  const [services, setServices] = useState<K8sService[]>([]);
  const [events, setEvents] = useState<K8sEvent[]>([]);

  const [activeTab, setActiveTab] = useState<ExplorerTab>('pods');
  const [resourcesLoading, setResourcesLoading] = useState<boolean>(false);
  const [resourcesError, setResourcesError] = useState<string | null>(null);

  const [selectedPod, setSelectedPod] = useState<K8sPod | null>(null);
  const [podDetailsLoading, setPodDetailsLoading] = useState<boolean>(false);
  const [selectedContainer, setSelectedContainer] = useState<string>('');
  const [tailLines, setTailLines] = useState<number>(100);
  const [previousLogs, setPreviousLogs] = useState<boolean>(false);
  const [podLog, setPodLog] = useState<PodLog | null>(null);
  const [logsLoading, setLogsLoading] = useState<boolean>(false);
  const [logsError, setLogsError] = useState<string | null>(null);

  const [filterEventsToPod, setFilterEventsToPod] = useState<boolean>(false);
  const [podEvents, setPodEvents] = useState<K8sEvent[]>([]);

  const clusterAbortRef = useRef<AbortController | null>(null);
  const logsAbortRef = useRef<AbortController | null>(null);
  const podDetailAbortRef = useRef<AbortController | null>(null);

  const loadNamespacedResources = useCallback(async (namespace: string, signal?: AbortSignal) => {
    setResourcesLoading(true);
    setResourcesError(null);
    try {
      const nsArg = namespace || undefined;
      const [podList, depList, svcList, evList] = await Promise.all([
        kubernetesService.getPods(nsArg, signal),
        kubernetesService.getDeployments(nsArg, signal),
        kubernetesService.getServices(nsArg, signal),
        kubernetesService.getEvents(nsArg, signal),
      ]);
      if (signal?.aborted) return;

      setPods(podList);
      setDeployments(depList);
      setServices(svcList);
      setEvents(evList);
      setLastRefreshed(new Date());

      setSelectedPod((prev) => {
        if (!prev) return null;
        return podList.find((p) => p.name === prev.name && p.namespace === prev.namespace) ?? null;
      });
    } catch (err) {
      if (isAbortError(err)) return;
      setResourcesError(extractErrorMessage(err, 'Failed to fetch Kubernetes resources'));
    } finally {
      if (!signal?.aborted) {
        setResourcesLoading(false);
      }
    }
  }, []);

  const refreshAll = useCallback(async () => {
    clusterAbortRef.current?.abort();
    const controller = new AbortController();
    clusterAbortRef.current = controller;

    setConnStatus('connecting');
    setResourcesError(null);

    try {
      const conn = await kubernetesService.getConnection(controller.signal);
      if (controller.signal.aborted) return;

      setConnection(conn);
      if (!conn.connected) {
        setConnStatus('disconnected');
        setNamespaces([]);
        setNodes([]);
        setPods([]);
        setDeployments([]);
        setServices([]);
        setEvents([]);
        setSelectedPod(null);
        return;
      }

      setResourcesLoading(true);
      setConnStatus('connected');
      const [nsList, nodeList] = await Promise.all([
        kubernetesService.getNamespaces(controller.signal),
        kubernetesService.getNodes(controller.signal),
      ]);
      if (controller.signal.aborted) return;

      setNamespaces(nsList);
      setNodes(nodeList);
      await loadNamespacedResources(selectedNamespace, controller.signal);
    } catch (err) {
      if (isAbortError(err)) return;
      setConnStatus('error');
      setConnection({
        connected: false,
        dataSource: 'UNAVAILABLE',
        message: extractErrorMessage(err, 'Unable to reach OpsPilot Kubernetes API'),
      });
    }
  }, [loadNamespacedResources, selectedNamespace]);

  // Initial connection check & load
  useEffect(() => {
    refreshAll();
    return () => {
      clusterAbortRef.current?.abort();
      logsAbortRef.current?.abort();
      podDetailAbortRef.current?.abort();
    };
  }, [refreshAll]);

  // Configurable polling
  useEffect(() => {
    if (pollIntervalMs <= 0) return;
    const id = window.setInterval(() => {
      refreshAll();
    }, pollIntervalMs);
    return () => window.clearInterval(id);
  }, [pollIntervalMs, refreshAll]);

  // Handle namespace dropdown change
  const handleNamespaceChange = (nextNs: string) => {
    setSelectedNamespace(nextNs);
    setSelectedPod(null);
    setPodLog(null);
    setLogsError(null);
    setFilterEventsToPod(false);
    setPodEvents([]);
  };

  // Load pod logs whenever selected pod, container, tailLines, or previous changes
  const fetchPodLogs = useCallback(
    async (pod: K8sPod, container: string, lines: number, prev: boolean) => {
      logsAbortRef.current?.abort();
      const controller = new AbortController();
      logsAbortRef.current = controller;

      setLogsLoading(true);
      setLogsError(null);
      try {
        const res = await kubernetesService.getPodLogs(
          pod.namespace,
          pod.name,
          { container: container || undefined, tailLines: lines, previous: prev },
          controller.signal
        );
        if (!controller.signal.aborted) {
          setPodLog(res);
        }
      } catch (err) {
        if (isAbortError(err)) return;
        setPodLog(null);
        setLogsError(extractErrorMessage(err, 'Failed to load container logs'));
      } finally {
        if (!controller.signal.aborted) {
          setLogsLoading(false);
        }
      }
    },
    []
  );

  // Select pod handler — fetch live pod details + pod events + logs
  const handleSelectPod = async (pod: K8sPod) => {
    podDetailAbortRef.current?.abort();
    const controller = new AbortController();
    podDetailAbortRef.current = controller;

    const firstContainer = pod.containers[0]?.name ?? '';
    setSelectedPod(pod);
    setSelectedContainer(firstContainer);
    setPreviousLogs(false);
    setPodDetailsLoading(true);

    try {
      const [details, pEvents] = await Promise.all([
        kubernetesService.getPodDetails(pod.namespace, pod.name, controller.signal),
        kubernetesService.getPodEvents(pod.namespace, pod.name, controller.signal),
      ]);
      if (controller.signal.aborted) return;
      setSelectedPod(details);
      setPodEvents(pEvents);
      const resolvedContainer = details.containers[0]?.name ?? firstContainer;
      setSelectedContainer(resolvedContainer);
      fetchPodLogs(details, resolvedContainer, tailLines, false);
    } catch (err) {
      if (isAbortError(err)) return;
      fetchPodLogs(pod, firstContainer, tailLines, false);
    } finally {
      if (!controller.signal.aborted) {
        setPodDetailsLoading(false);
      }
    }
  };

  const handleContainerChange = (nextContainer: string) => {
    setSelectedContainer(nextContainer);
    if (selectedPod) {
      fetchPodLogs(selectedPod, nextContainer, tailLines, previousLogs);
    }
  };

  const handleTailLinesChange = (nextLines: number) => {
    setTailLines(nextLines);
    if (selectedPod) {
      fetchPodLogs(selectedPod, selectedContainer, nextLines, previousLogs);
    }
  };

  const handleTogglePrevious = (nextPrev: boolean) => {
    setPreviousLogs(nextPrev);
    if (selectedPod) {
      fetchPodLogs(selectedPod, selectedContainer, tailLines, nextPrev);
    }
  };

  // Cluster summary stats from live K8s responses
  const stats = useMemo(() => {
    const runningPods = pods.filter((p) => p.displayStatus === 'Running').length;
    const unhealthyPods = pods.filter(
      (p) => p.displayStatus !== 'Running' && p.displayStatus !== 'Succeeded'
    ).length;
    return {
      nodes: nodes.length,
      namespaces: namespaces.length,
      totalPods: pods.length,
      runningPods,
      unhealthyPods,
    };
  }, [nodes.length, namespaces.length, pods]);

  const displayedEvents = filterEventsToPod && selectedPod ? podEvents : events;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Radio className="w-5 h-5 text-emerald-400" />
            <h1 className="text-xl font-bold font-mono text-white tracking-tight">
              Live Cluster Explorer
            </h1>
            <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-emerald-950/70 text-emerald-300 border border-emerald-700/50">
              <ShieldCheck className="w-3 h-3" />
              Read-Only
            </span>
          </div>
          <p className="text-xs text-slate-400 font-mono mt-1">
            Direct Kubernetes API inspection for namespaces, nodes, pods, deployments, container logs, and cluster events.
          </p>
        </div>

        {/* Refresh & Polling Controls */}
        <div className="flex flex-wrap items-center gap-3">
          {lastRefreshed && (
            <span className="flex items-center gap-1.5 text-xs font-mono text-slate-400">
              <Clock className="w-3.5 h-3.5" />
              Refreshed {lastRefreshed.toLocaleTimeString()}
            </span>
          )}
          <select
            aria-label="Polling interval"
            value={pollIntervalMs}
            onChange={(e) => setPollIntervalMs(Number(e.target.value))}
            className="bg-slate-900 border border-slate-700 text-xs text-slate-200 font-mono rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-blue-500"
          >
            <option value={0}>Auto-refresh: Off</option>
            <option value={10000}>Every 10s</option>
            <option value={15000}>Every 15s</option>
            <option value={30000}>Every 30s</option>
          </select>
          <button
            type="button"
            onClick={refreshAll}
            disabled={connStatus === 'connecting'}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-medium bg-blue-600 hover:bg-blue-500 text-white transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${connStatus === 'connecting' ? 'animate-spin' : ''}`} />
            <span>Sync Cluster</span>
          </button>
        </div>
      </div>

      {/* Connection Status Card */}
      <ClusterConnectionCard
        connection={connection}
        status={connStatus}
        lastRefreshed={lastRefreshed}
        onRefresh={refreshAll}
      />

      {/* Live Cluster Statistics */}
      {connStatus === 'connected' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="tech-card p-4">
            <div className="flex items-center justify-between text-xs font-mono text-slate-400">
              <span>Nodes</span>
              <Server className="w-4 h-4 text-blue-400" />
            </div>
            <div className="text-2xl font-bold font-mono text-white mt-1">{stats.nodes}</div>
          </div>
          <div className="tech-card p-4">
            <div className="flex items-center justify-between text-xs font-mono text-slate-400">
              <span>Namespaces</span>
              <FolderTree className="w-4 h-4 text-indigo-400" />
            </div>
            <div className="text-2xl font-bold font-mono text-white mt-1">{stats.namespaces}</div>
          </div>
          <div className="tech-card p-4">
            <div className="flex items-center justify-between text-xs font-mono text-slate-400">
              <span>Total Pods</span>
              <Layers className="w-4 h-4 text-slate-300" />
            </div>
            <div className="text-2xl font-bold font-mono text-white mt-1">{stats.totalPods}</div>
          </div>
          <div className="tech-card p-4">
            <div className="flex items-center justify-between text-xs font-mono text-slate-400">
              <span>Running Pods</span>
              <Activity className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-2xl font-bold font-mono text-emerald-400 mt-1">{stats.runningPods}</div>
          </div>
          <div className="tech-card p-4">
            <div className="flex items-center justify-between text-xs font-mono text-slate-400">
              <span>Unhealthy Pods</span>
              <AlertOctagon className="w-4 h-4 text-rose-400" />
            </div>
            <div
              className={`text-2xl font-bold font-mono mt-1 ${
                stats.unhealthyPods > 0 ? 'text-rose-400' : 'text-slate-300'
              }`}
            >
              {stats.unhealthyPods}
            </div>
          </div>
        </div>
      )}

      {/* Namespace Filter & Tabs */}
      {connStatus === 'connected' && (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-devops-border pb-3">
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
              {(
                [
                  { id: 'pods', label: 'Pods', count: pods.length, icon: Layers },
                  { id: 'deployments', label: 'Deployments', count: deployments.length, icon: Boxes },
                  { id: 'services', label: 'Services', count: services.length, icon: Network },
                  { id: 'nodes', label: 'Nodes', count: nodes.length, icon: Server },
                  { id: 'events', label: 'Events', count: events.length, icon: Activity },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md transition ${
                      active
                        ? 'bg-blue-600 text-white font-medium'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                    <span className="px-1.5 py-0.2 rounded bg-black/30 text-[10px]">{tab.count}</span>
                  </button>
                );
              })}
            </div>

            <NamespaceSelector
              namespaces={namespaces}
              selectedNamespace={selectedNamespace}
              onChange={handleNamespaceChange}
              disabled={resourcesLoading}
            />
          </div>

          {resourcesError && (
            <div className="rounded-lg border border-rose-800/60 bg-rose-950/30 p-4 text-xs font-mono text-rose-300">
              {resourcesError}
            </div>
          )}

          {resourcesLoading ? (
            <LoadingState message="Querying live Kubernetes API..." />
          ) : (
            <>
              {activeTab === 'pods' && (
                <div className="space-y-6">
                  <PodTable
                    pods={pods}
                    selectedPod={selectedPod}
                    onSelectPod={handleSelectPod}
                  />

                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                    <PodDetailsPanel pod={selectedPod} loading={podDetailsLoading} />
                    <PodLogViewer
                      pod={selectedPod}
                      selectedContainer={selectedContainer}
                      onSelectContainer={handleContainerChange}
                      tailLines={tailLines}
                      onChangeTailLines={handleTailLinesChange}
                      previous={previousLogs}
                      onTogglePrevious={handleTogglePrevious}
                      podLog={podLog}
                      loading={logsLoading}
                      error={logsError}
                      onRefresh={() => {
                        if (selectedPod) {
                          fetchPodLogs(selectedPod, selectedContainer, tailLines, previousLogs);
                        }
                      }}
                    />
                  </div>

                  <KubernetesEvents
                    events={displayedEvents}
                    selectedPodName={selectedPod?.name ?? null}
                    filterToSelectedPod={filterEventsToPod}
                    onToggleFilterToPod={setFilterEventsToPod}
                  />
                </div>
              )}

              {activeTab === 'deployments' && <DeploymentTable deployments={deployments} />}
              {activeTab === 'services' && <ServiceTable services={services} />}
              {activeTab === 'nodes' && <NodeTable nodes={nodes} />}
              {activeTab === 'events' && (
                <KubernetesEvents
                  events={displayedEvents}
                  selectedPodName={selectedPod?.name ?? null}
                  filterToSelectedPod={filterEventsToPod}
                  onToggleFilterToPod={setFilterEventsToPod}
                />
              )}
            </>
          )}
        </>
      )}
    </div>
  );
};

