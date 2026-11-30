import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LiveClusterPage } from '../LiveClusterPage';
import { kubernetesService } from '../../services/kubernetesService';
import type {
  K8sConnection,
  K8sNamespace,
  K8sNode,
  K8sPod,
  K8sDeployment,
  K8sService,
  K8sEvent,
  PodLog,
} from '../../types/kubernetes';

vi.mock('../../services/kubernetesService', () => ({
  kubernetesService: {
    getConnection: vi.fn(),
    getNamespaces: vi.fn(),
    getNodes: vi.fn(),
    getPods: vi.fn(),
    getPodDetails: vi.fn(),
    getDeployments: vi.fn(),
    getServices: vi.fn(),
    getPodLogs: vi.fn(),
    getEvents: vi.fn(),
    getPodEvents: vi.fn(),
  },
}));

const mockedService = vi.mocked(kubernetesService);

const connectedResponse: K8sConnection = {
  connected: true,
  clusterName: 'kind-opspilot-demo',
  kubernetesVersion: 'v1.31.0',
  dataSource: 'LIVE',
  message: 'Successfully connected to Kubernetes',
};

const sampleNamespaces: K8sNamespace[] = [
  { name: 'default', status: 'Active' },
  { name: 'opspilot-demo', status: 'Active' },
];

const sampleNodes: K8sNode[] = [
  {
    name: 'opspilot-demo-control-plane',
    status: 'Ready',
    roles: 'control-plane',
    kubeletVersion: 'v1.31.0',
    operatingSystem: 'linux',
    architecture: 'arm64',
    capacity: { cpu: '4', memory: '8Gi' },
    allocatable: { cpu: '4', memory: '7Gi' },
  },
];

const samplePods: K8sPod[] = [
  {
    name: 'demo-failed-worker-xyz',
    namespace: 'opspilot-demo',
    phase: 'Running',
    displayStatus: 'CrashLoopBackOff',
    podIP: '10.244.0.9',
    nodeName: 'opspilot-demo-control-plane',
    restartCount: 5,
    labels: { app: 'demo-failed-worker' },
    ready: false,
    containers: [
      {
        name: 'worker',
        image: 'busybox:1.36',
        state: 'Waiting',
        waitingReason: 'CrashLoopBackOff',
        ready: false,
        restartCount: 5,
        resourceRequests: { cpu: '10m', memory: '16Mi' },
        resourceLimits: { cpu: '50m', memory: '32Mi' },
      },
      {
        name: 'sidecar',
        image: 'busybox:1.36',
        state: 'Running',
        ready: true,
        restartCount: 0,
        resourceRequests: {},
        resourceLimits: {},
      },
    ],
    conditions: [{ type: 'Ready', status: 'False', reason: 'ContainersNotReady' }],
  },
  {
    name: 'demo-frontend-abc',
    namespace: 'opspilot-demo',
    phase: 'Running',
    displayStatus: 'Running',
    podIP: '10.244.0.10',
    nodeName: 'opspilot-demo-control-plane',
    restartCount: 0,
    labels: { app: 'demo-frontend' },
    ready: true,
    containers: [
      {
        name: 'nginx',
        image: 'nginx:1.27-alpine',
        state: 'Running',
        ready: true,
        restartCount: 0,
        resourceRequests: { cpu: '50m' },
        resourceLimits: { cpu: '100m' },
      },
    ],
  },
];

const sampleDeployments: K8sDeployment[] = [
  {
    name: 'demo-frontend',
    namespace: 'opspilot-demo',
    desiredReplicas: 1,
    readyReplicas: 1,
    availableReplicas: 1,
    updatedReplicas: 1,
    images: ['nginx:1.27-alpine'],
    condition: 'Available',
  },
];

const sampleServices: K8sService[] = [
  {
    name: 'demo-frontend',
    namespace: 'opspilot-demo',
    type: 'ClusterIP',
    clusterIP: '10.96.10.1',
    externalIPs: [],
    ports: ['80:-/TCP'],
    selector: { app: 'demo-frontend' },
  },
];

const sampleEvents: K8sEvent[] = [
  {
    name: 'ev-backoff',
    namespace: 'opspilot-demo',
    involvedObject: 'Pod/demo-failed-worker-xyz',
    reason: 'BackOff',
    message: 'Back-off restarting failed container worker',
    type: 'Warning',
    count: 5,
    lastTimestamp: '2026-11-27T10:05:00Z',
  },
  {
    name: 'ev-pulled',
    namespace: 'opspilot-demo',
    involvedObject: 'Pod/demo-frontend-abc',
    reason: 'Pulled',
    message: 'Container image nginx:1.27-alpine already present on machine',
    type: 'Normal',
    count: 1,
    lastTimestamp: '2026-11-27T10:00:00Z',
  },
];

const sampleLogs: PodLog = {
  namespace: 'opspilot-demo',
  podName: 'demo-failed-worker-xyz',
  containerName: 'worker',
  previous: false,
  logs: ['[WORKER] Starting demo-worker v1.0.0', '[ERROR] Connection refused'],
  retrievedAt: '2026-11-27T10:05:10Z',
  dataSource: 'LIVE',
};

describe('LiveClusterPage', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockedService.getConnection.mockResolvedValue(connectedResponse);
    mockedService.getNamespaces.mockResolvedValue(sampleNamespaces);
    mockedService.getNodes.mockResolvedValue(sampleNodes);
    mockedService.getPods.mockResolvedValue(samplePods);
    mockedService.getDeployments.mockResolvedValue(sampleDeployments);
    mockedService.getServices.mockResolvedValue(sampleServices);
    mockedService.getEvents.mockResolvedValue(sampleEvents);
    mockedService.getPodDetails.mockResolvedValue(samplePods[0]);
    mockedService.getPodEvents.mockResolvedValue([sampleEvents[0]]);
    mockedService.getPodLogs.mockResolvedValue(sampleLogs);
  });

  it('displays connected cluster info, stats, pods, and events', async () => {
    render(<LiveClusterPage />);

    expect(await screen.findByText('kind-opspilot-demo')).toBeInTheDocument();
    expect(screen.getByText('Connected')).toBeInTheDocument();
    expect(screen.getByText('demo-failed-worker-xyz')).toBeInTheDocument();
    expect(screen.getByText('CrashLoopBackOff')).toBeInTheDocument();
    expect(screen.getByText('BackOff')).toBeInTheDocument();
    expect(screen.getByText('Pulled')).toBeInTheDocument();
  });

  it('shows disconnected state when cluster is unavailable', async () => {
    mockedService.getConnection.mockResolvedValue({
      connected: false,
      dataSource: 'UNAVAILABLE',
      message: 'Unable to connect to Kubernetes cluster',
    });

    render(<LiveClusterPage />);

    expect(await screen.findByText('Disconnected')).toBeInTheDocument();
    expect(screen.getByText('Unable to connect to Kubernetes cluster')).toBeInTheDocument();
    expect(mockedService.getPods).not.toHaveBeenCalled();
  });

  it('refreshes resources when selecting a namespace', async () => {
    const user = userEvent.setup();
    render(<LiveClusterPage />);

    await screen.findByText('kind-opspilot-demo');
    const nsSelect = screen.getByLabelText('Namespace');
    await user.selectOptions(nsSelect, 'opspilot-demo');

    await waitFor(() => {
      expect(mockedService.getPods).toHaveBeenCalledWith('opspilot-demo', expect.any(AbortSignal));
      expect(mockedService.getDeployments).toHaveBeenCalledWith('opspilot-demo', expect.any(AbortSignal));
      expect(mockedService.getServices).toHaveBeenCalledWith('opspilot-demo', expect.any(AbortSignal));
      expect(mockedService.getEvents).toHaveBeenCalledWith('opspilot-demo', expect.any(AbortSignal));
    });
  });

  it('selects a pod, switches container, toggles previous logs, and renders log error state', async () => {
    const user = userEvent.setup();
    render(<LiveClusterPage />);

    const podRowCell = await screen.findByText('demo-failed-worker-xyz');
    await user.click(podRowCell);

    expect(await screen.findByText('[ERROR] Connection refused')).toBeInTheDocument();

    const containerSelect = screen.getByLabelText('Container');
    await user.selectOptions(containerSelect, 'sidecar');
    await waitFor(() => {
      expect(mockedService.getPodLogs).toHaveBeenCalledWith(
        'opspilot-demo',
        'demo-failed-worker-xyz',
        expect.objectContaining({ container: 'sidecar' }),
        expect.any(AbortSignal)
      );
    });

    mockedService.getPodLogs.mockRejectedValueOnce(new Error('Previous container logs are not available'));
    const previousToggle = screen.getByLabelText('Previous');
    await user.click(previousToggle);

    expect(await screen.findByText('Unable to load container logs')).toBeInTheDocument();
    expect(screen.getByText('Previous container logs are not available')).toBeInTheDocument();
  });

  it('shows empty states and refreshes when Sync Cluster is clicked', async () => {
    const user = userEvent.setup();
    mockedService.getPods.mockResolvedValue([]);
    mockedService.getEvents.mockResolvedValue([]);

    render(<LiveClusterPage />);

    expect(await screen.findByText('No Pods Found')).toBeInTheDocument();
    expect(screen.getByText('No Kubernetes Events')).toBeInTheDocument();

    const syncButton = screen.getByRole('button', { name: /Sync Cluster/i });
    await user.click(syncButton);

    await waitFor(() => {
      expect(mockedService.getConnection).toHaveBeenCalledTimes(2);
    });
  });
});

