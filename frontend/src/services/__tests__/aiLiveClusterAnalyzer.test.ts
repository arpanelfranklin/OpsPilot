import { describe, it, expect, vi, beforeEach } from 'vitest';
import { tryAnswerWithLiveCluster } from '../aiLiveClusterAnalyzer';
import { kubernetesService } from '../kubernetesService';

vi.mock('../kubernetesService', () => ({
  kubernetesService: {
    getConnection: vi.fn(),
    getNamespaces: vi.fn(),
    getNodes: vi.fn(),
    getPods: vi.fn(),
    getEvents: vi.fn(),
    getPodLogs: vi.fn(),
  },
}));

const mockedK8s = vi.mocked(kubernetesService);

describe('aiLiveClusterAnalyzer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('diagnoses failing pod in live kind cluster with real logs and warning events', async () => {
    mockedK8s.getConnection.mockResolvedValue({
      connected: true,
      clusterName: 'kind-kind',
      kubernetesVersion: 'v1.35.0',
      dataSource: 'LIVE',
      message: 'Successfully connected to Kubernetes',
    });
    mockedK8s.getNamespaces.mockResolvedValue([{ name: 'opspilot-demo', status: 'Active' }]);
    mockedK8s.getNodes.mockResolvedValue([
      {
        name: 'kind-control-plane',
        status: 'Ready',
        roles: 'control-plane',
        kubeletVersion: 'v1.35.0',
        capacity: { cpu: '8', memory: '4Gi' },
        allocatable: { cpu: '8', memory: '4Gi' },
      },
    ]);
    mockedK8s.getPods.mockResolvedValue([
      {
        name: 'demo-failed-worker-123',
        namespace: 'opspilot-demo',
        phase: 'Running',
        displayStatus: 'CrashLoopBackOff',
        nodeName: 'kind-worker',
        restartCount: 4,
        labels: {},
        ready: false,
        containers: [
          {
            name: 'worker',
            image: 'busybox:1.36',
            state: 'Waiting',
            waitingReason: 'CrashLoopBackOff',
            ready: false,
            restartCount: 4,
            resourceRequests: { cpu: '10m' },
            resourceLimits: { memory: '32Mi' },
          },
        ],
      },
    ]);
    mockedK8s.getEvents.mockResolvedValue([
      {
        name: 'ev-1',
        namespace: 'opspilot-demo',
        involvedObject: 'Pod/demo-failed-worker-123',
        reason: 'BackOff',
        message: 'Back-off restarting failed container worker',
        type: 'Warning',
        count: 4,
      },
    ]);
    mockedK8s.getPodLogs.mockResolvedValue({
      namespace: 'opspilot-demo',
      podName: 'demo-failed-worker-123',
      containerName: 'worker',
      previous: false,
      logs: ['[ERROR] Connection refused: dial tcp db.internal:5432'],
      retrievedAt: '2026-11-30T05:30:00Z',
      dataSource: 'LIVE',
    });

    const result = await tryAnswerWithLiveCluster('Diagnose failing pods in live cluster');

    expect(result).not.toBeNull();
    expect(result?.text).toContain('kind-kind');
    expect(result?.text).toContain('demo-failed-worker-123');
    expect(result?.text).toContain('CrashLoopBackOff');
    expect(result?.text).toContain('Connection refused');
    expect(result?.evidence?.pods?.[0].name).toBe('opspilot-demo/demo-failed-worker-123');
    expect(result?.evidence?.logs?.[0].level).toBe('FATAL');
  });

  it('keeps legacy INC-102 queries routed to the existing incident engine', async () => {
    const result = await tryAnswerWithLiveCluster('How to resolve INC-102?');
    expect(result).toBeNull();
  });
});
