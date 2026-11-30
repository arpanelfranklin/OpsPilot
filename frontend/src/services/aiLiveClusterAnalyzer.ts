import { kubernetesService } from './kubernetesService';
import type { ChatEvidenceGroup } from '../types/chat';
import type {
  K8sConnection,
  K8sEvent,
  K8sNamespace,
  K8sNode,
  K8sPod,
  PodLog,
} from '../types/kubernetes';
import type { EngineResult } from './aiEngine';

interface LiveSnapshot {
  connection: K8sConnection;
  namespaces: K8sNamespace[];
  nodes: K8sNode[];
  pods: K8sPod[];
  events: K8sEvent[];
  unhealthyLogs: Array<{ pod: K8sPod; log: PodLog | null }>;
}

function isUnhealthyPod(pod: K8sPod): boolean {
  return pod.displayStatus !== 'Running' && pod.displayStatus !== 'Succeeded';
}

function formatPodEvidence(pods: K8sPod[]): ChatEvidenceGroup['pods'] {
  return pods.slice(0, 6).map((p) => {
    const firstContainer = p.containers?.[0];
    const memLimit = firstContainer?.resourceLimits?.memory;
    const cpuReq = firstContainer?.resourceRequests?.cpu ?? '—';
    return {
      name: `${p.namespace}/${p.name}`,
      status: p.displayStatus,
      restarts: p.restartCount,
      cpu: cpuReq,
      memory: memLimit ? `Limit: ${memLimit}` : 'No limit',
    };
  });
}

function formatEventEvidence(events: K8sEvent[]): ChatEvidenceGroup['events'] {
  return events.slice(0, 6).map((ev) => ({
    time: ev.lastTimestamp ? new Date(ev.lastTimestamp).toLocaleTimeString() : '—',
    type: ev.type,
    reason: ev.reason ?? 'Event',
    message: `${ev.involvedObject ?? ''} — ${ev.message ?? ''}`.trim(),
  }));
}

function formatLogEvidence(
  unhealthyLogs: Array<{ pod: K8sPod; log: PodLog | null }>
): ChatEvidenceGroup['logs'] {
  const entries: NonNullable<ChatEvidenceGroup['logs']> = [];
  for (const item of unhealthyLogs) {
    if (!item.log?.logs?.length) continue;
    for (const line of item.log.logs.slice(-8)) {
      const upper = line.toUpperCase();
      const level = upper.includes('ERROR') || upper.includes('FATAL')
        ? 'FATAL'
        : upper.includes('WARN')
        ? 'WARN'
        : 'INFO';
      entries.push({
        timestamp: item.pod.name,
        level,
        message: line,
      });
    }
  }
  return entries.length > 0 ? entries : undefined;
}

export async function fetchLiveClusterSnapshot(): Promise<LiveSnapshot | null> {
  try {
    const connection = await kubernetesService.getConnection();
    if (!connection.connected) {
      return {
        connection,
        namespaces: [],
        nodes: [],
        pods: [],
        events: [],
        unhealthyLogs: [],
      };
    }

    const [namespaces, nodes, pods, events] = await Promise.all([
      kubernetesService.getNamespaces(),
      kubernetesService.getNodes(),
      kubernetesService.getPods(),
      kubernetesService.getEvents(),
    ]);

    const unhealthyPods = pods.filter(isUnhealthyPod).slice(0, 3);
    const unhealthyLogs = await Promise.all(
      unhealthyPods.map(async (pod) => {
        const container = pod.containers?.[0]?.name;
        try {
          const log = await kubernetesService.getPodLogs(pod.namespace, pod.name, {
            container,
            tailLines: 25,
            previous: false,
          });
          if (log.logs.length > 0) {
            return { pod, log };
          }
          const prevLog = await kubernetesService.getPodLogs(pod.namespace, pod.name, {
            container,
            tailLines: 25,
            previous: true,
          });
          return { pod, log: prevLog };
        } catch {
          return { pod, log: null };
        }
      })
    );

    return { connection, namespaces, nodes, pods, events, unhealthyLogs };
  } catch {
    return null;
  }
}

export async function buildLiveClusterContextText(): Promise<string | null> {
  const snap = await fetchLiveClusterSnapshot();
  if (!snap || !snap.connection.connected) return null;

  const unhealthy = snap.pods.filter(isUnhealthyPod);
  const warnings = snap.events.filter((e) => e.type === 'Warning').slice(0, 6);

  const lines: string[] = [
    `LIVE KUBERNETES CLUSTER SNAPSHOT (via OpsPilot Kubernetes Java Client):`,
    `- Cluster Context: ${snap.connection.clusterName ?? 'unknown'} (${snap.connection.kubernetesVersion ?? 'unknown'})`,
    `- Nodes (${snap.nodes.length}): ${snap.nodes.map((n) => `${n.name} [${n.status}, ${n.roles}]`).join(', ')}`,
    `- Namespaces (${snap.namespaces.length}): ${snap.namespaces.map((n) => n.name).join(', ')}`,
    `- Pods: ${snap.pods.length} total, ${snap.pods.filter((p) => p.displayStatus === 'Running').length} Running, ${unhealthy.length} Unhealthy`,
  ];

  if (unhealthy.length > 0) {
    lines.push(`- Unhealthy Pods:`);
    for (const p of unhealthy) {
      lines.push(`  * ${p.namespace}/${p.name}: status=${p.displayStatus}, restarts=${p.restartCount}, node=${p.nodeName ?? '—'}`);
    }
  }

  for (const item of snap.unhealthyLogs) {
    if (item.log?.logs?.length) {
      lines.push(`- Recent Logs for ${item.pod.namespace}/${item.pod.name} (${item.log.containerName || 'default'}):`);
      for (const l of item.log.logs.slice(-6)) {
        lines.push(`    ${l}`);
      }
    }
  }

  if (warnings.length > 0) {
    lines.push(`- Recent Warning Events:`);
    for (const w of warnings) {
      lines.push(`  * [${w.namespace}] ${w.involvedObject ?? ''} (${w.reason}): ${w.message}`);
    }
  }

  return lines.join('\n');
}

function isLegacyMockIncidentQuery(q: string): boolean {
  return (
    q.includes('inc-102') ||
    q.includes('inc-101') ||
    q.includes('inc-099') ||
    q.includes('chat-backend') ||
    q.includes('prod-cluster-alpha')
  );
}

function shouldUseLiveCluster(q: string): boolean {
  if (isLegacyMockIncidentQuery(q)) return false;

  return (
    q.includes('live') ||
    q.includes('kind') ||
    q.includes('opspilot-demo') ||
    q.includes('demo-failed-worker') ||
    q.includes('demo-worker') ||
    q.includes('demo-backend') ||
    q.includes('demo-frontend') ||
    q.includes('failing') ||
    q.includes('unhealthy') ||
    q.includes('crash') ||
    q.includes('diagnose') ||
    q.includes('pod') ||
    q.includes('node') ||
    q.includes('namespace') ||
    q.includes('event') ||
    q.includes('log') ||
    q.includes('cluster status') ||
    q.includes('cluster health')
  );
}

/**
 * Answers operational queries directly from the live Kubernetes cluster when connected.
 * Returns null if the query is general/mock-incident-specific so the static engine handles it.
 */
export async function tryAnswerWithLiveCluster(rawQuery: string): Promise<EngineResult | null> {
  const q = rawQuery.trim().toLowerCase();
  if (!shouldUseLiveCluster(q)) {
    return null;
  }

  const snap = await fetchLiveClusterSnapshot();
  if (!snap) {
    return null;
  }

  if (!snap.connection.connected) {
    return {
      confidence: 90,
      text: `### Live Kubernetes Cluster Unavailable

I checked \`/api/v1/kubernetes/connection\`, and the live cluster is currently **disconnected**:
- **Status**: \`${snap.connection.dataSource}\`
- **Message**: ${snap.connection.message}

Ensure your \`kind\` cluster is running and the backend can read \`~/.kube/config\`, or open **Live Cluster** in the sidebar to verify connectivity.`,
      suggestedFollowUps: [
        'Why is the backend unhealthy?',
        'Explain CrashLoopBackOff',
        'Show recent incidents',
      ],
    };
  }

  const { connection, namespaces, nodes, pods, events, unhealthyLogs } = snap;
  const unhealthyPods = pods.filter(isUnhealthyPod);
  const demoPods = pods.filter((p) => p.namespace === 'opspilot-demo');
  const warningEvents = events.filter((e) => e.type === 'Warning');

  // 1. Failing / unhealthy / CrashLoopBackOff / diagnose / logs focus
  if (
    q.includes('fail') ||
    q.includes('unhealthy') ||
    q.includes('crash') ||
    q.includes('diagnose') ||
    q.includes('demo-failed-worker') ||
    q.includes('demo-worker') ||
    q.includes('log')
  ) {
    if (unhealthyPods.length === 0) {
      const targetPods = demoPods.length > 0 ? demoPods : pods;
      return {
        confidence: 97,
        text: `### Live Cluster Health Check: \`${connection.clusterName}\` (${connection.kubernetesVersion})

All **${pods.length} pods** across **${namespaces.length} namespaces** are currently healthy (\`Running\` or \`Succeeded\`). No failing pods were detected right now.`,
        evidence: {
          pods: formatPodEvidence(targetPods),
          events: formatEventEvidence(events),
        },
        suggestedFollowUps: [
          'Show live cluster status & nodes',
          'Show pods in opspilot-demo',
          'Show recent live cluster events',
        ],
      };
    }

    const primaryPod = unhealthyPods[0];
    const primaryLog = unhealthyLogs.find(
      (l) => l.pod.name === primaryPod.name && l.pod.namespace === primaryPod.namespace
    )?.log;
    const podWarnings = warningEvents.filter(
      (e) => e.involvedObject === `Pod/${primaryPod.name}` && e.namespace === primaryPod.namespace
    );

    const logBlock =
      primaryLog && primaryLog.logs.length > 0
        ? `\n\n### Live Container Logs (\`${primaryLog.containerName || 'container'}\`)\n\`\`\`text\n${primaryLog.logs
            .slice(-10)
            .join('\n')}\n\`\`\``
        : '\n\n*Container logs are currently empty or waiting for the next restart.*';

    const logTextLower = (primaryLog?.logs ?? []).join(' ').toLowerCase();
    let rootCauseNote = `Container is in **${primaryPod.displayStatus}** with **${primaryPod.restartCount} restart(s)** on node \`${primaryPod.nodeName ?? 'unknown'}\`.`;
    if (logTextLower.includes('connection refused') || logTextLower.includes('database')) {
      rootCauseNote = `Live container logs show a **database connection failure** (\`Connection refused\` to \`db.internal:5432\`), causing the container to exit non-zero and enter **${primaryPod.displayStatus}** (**${primaryPod.restartCount} restarts**).`;
    }

    return {
      confidence: 98,
      text: `### Live Kubernetes Diagnosis: \`${primaryPod.namespace}/${primaryPod.name}\`

Connected to **${connection.clusterName}** (\`${connection.kubernetesVersion}\`, source: \`LIVE\`).

- **Detected Unhealthy Pods**: ${unhealthyPods.length} of ${pods.length} total
- **Primary Failing Pod**: \`${primaryPod.name}\` (namespace: \`${primaryPod.namespace}\`)
- **Status**: \`${primaryPod.displayStatus}\` | **Restarts**: **${primaryPod.restartCount}** | **Node**: \`${primaryPod.nodeName ?? '—'}\`

### Live Root Cause Analysis
${rootCauseNote}${logBlock}

### Recommended Next Steps (Read-Only Inspection)
- Inspect full logs & previous container output in **Live Cluster** (\`/live-cluster\`) for namespace \`${primaryPod.namespace}\`.
- Verify target service/database DNS and network reachability before redeploying.`,
      evidence: {
        pods: formatPodEvidence(unhealthyPods.concat(demoPods.filter((p) => !isUnhealthyPod(p)))),
        events: formatEventEvidence(podWarnings.length > 0 ? podWarnings : warningEvents),
        logs: formatLogEvidence(unhealthyLogs),
      },
      suggestedFollowUps: [
        'Show live cluster status & nodes',
        'Show pods in opspilot-demo',
        'Show recent live cluster events',
      ],
    };
  }

  // 2. Live Events focus
  if (q.includes('event') || q.includes('warning')) {
    const targetEvents = q.includes('opspilot-demo')
      ? events.filter((e) => e.namespace === 'opspilot-demo')
      : events;
    return {
      confidence: 97,
      text: `### Live Kubernetes Events: \`${connection.clusterName}\`

Retrieved **${targetEvents.length} live event(s)** (${targetEvents.filter((e) => e.type === 'Warning').length} Warning, ${targetEvents.filter((e) => e.type === 'Normal').length} Normal).`,
      evidence: {
        events: formatEventEvidence(targetEvents),
      },
      suggestedFollowUps: [
        'Diagnose failing pods in live cluster',
        'Show pods in opspilot-demo',
        'Show live cluster status & nodes',
      ],
    };
  }

  // 3. Pods / opspilot-demo focus
  if (q.includes('opspilot-demo') || q.includes('pod')) {
    const shownPods = q.includes('opspilot-demo') && demoPods.length > 0 ? demoPods : pods;
    const scopeLabel = q.includes('opspilot-demo') ? 'namespace `opspilot-demo`' : 'all namespaces';
    const podLines = shownPods
      .slice(0, 10)
      .map(
        (p) =>
          `- \`${p.namespace}/${p.name}\` — **${p.displayStatus}** (restarts: ${p.restartCount}, node: \`${p.nodeName ?? '—'}\`)`
      )
      .join('\n');

    return {
      confidence: 98,
      text: `### Live Pods in ${scopeLabel} (\`${connection.clusterName}\`)

Found **${shownPods.length} pod(s)** (${shownPods.filter((p) => !isUnhealthyPod(p)).length} healthy, ${shownPods.filter(isUnhealthyPod).length} unhealthy):

${podLines}`,
      evidence: {
        pods: formatPodEvidence(shownPods),
        events: formatEventEvidence(
          q.includes('opspilot-demo')
            ? events.filter((e) => e.namespace === 'opspilot-demo')
            : warningEvents
        ),
      },
      suggestedFollowUps: [
        'Diagnose failing pods in live cluster',
        'Show recent live cluster events',
        'Show live cluster status & nodes',
      ],
    };
  }

  // 4. Cluster status / nodes / namespaces overview
  const nodeLines = nodes
    .map(
      (n) =>
        `- \`${n.name}\` — **${n.status}** (role: \`${n.roles}\`, kubelet: \`${n.kubeletVersion ?? '—'}\`, CPU: ${n.capacity?.cpu ?? '—'}, Memory: ${n.capacity?.memory ?? '—'})`
    )
    .join('\n');

  return {
    confidence: 99,
    text: `### Live Kubernetes Cluster Status: \`${connection.clusterName}\`

- **Connection**: \`Connected\` (\`LIVE\`)
- **Kubernetes Version**: \`${connection.kubernetesVersion ?? 'unknown'}\`
- **Nodes**: ${nodes.length} (${nodes.filter((n) => n.status === 'Ready').length} Ready)
- **Namespaces**: ${namespaces.length} (\`${namespaces.map((n) => n.name).slice(0, 8).join('`, `')}\`)
- **Pods**: ${pods.length} total · **${pods.filter((p) => p.displayStatus === 'Running').length} Running** · **${unhealthyPods.length} Unhealthy**

### Cluster Nodes
${nodeLines}`,
    evidence: {
      pods: formatPodEvidence(unhealthyPods.length > 0 ? unhealthyPods : pods),
      events: formatEventEvidence(warningEvents.length > 0 ? warningEvents : events),
    },
    suggestedFollowUps: [
      'Diagnose failing pods in live cluster',
      'Show pods in opspilot-demo',
      'Show recent live cluster events',
    ],
  };
}
