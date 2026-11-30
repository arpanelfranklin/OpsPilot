import React from 'react';
import { Layers } from 'lucide-react';
import type { K8sPod } from '../../types/kubernetes';
import { StatusBadge } from '../common/StatusBadge';
import { EmptyState } from '../common/EmptyState';

interface Props {
  pods: K8sPod[];
  selectedPod: K8sPod | null;
  onSelectPod: (pod: K8sPod) => void;
}

export function formatRelativeAge(timestamp?: string): string {
  if (!timestamp) return '—';
  const created = Date.parse(timestamp);
  if (Number.isNaN(created)) return timestamp;
  const diffSec = Math.max(0, Math.floor((Date.now() - created) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d`;
}

export const PodTable: React.FC<Props> = ({ pods, selectedPod, onSelectPod }) => {
  if (pods.length === 0) {
    return (
      <div className="tech-card p-6">
        <EmptyState
          title="No Pods Found"
          description="No pods exist in the selected namespace."
        />
      </div>
    );
  }

  return (
    <div className="tech-card overflow-hidden">
      <div className="px-5 py-3.5 border-b border-devops-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-blue-400" />
          <h3 className="text-sm font-semibold text-slate-100">Pods</h3>
        </div>
        <span className="text-xs font-mono text-slate-400">
          Click a pod to inspect details, logs &amp; events
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-devops-border bg-slate-900/80 text-slate-400 font-mono">
              <th className="py-3 px-4 font-medium">Pod Name</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium">Namespace</th>
              <th className="py-3 px-4 font-medium">Node</th>
              <th className="py-3 px-4 font-medium">Pod IP</th>
              <th className="py-3 px-4 font-medium">Restarts</th>
              <th className="py-3 px-4 font-medium">Age</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-devops-border/60 font-mono">
            {pods.map((pod) => {
              const isSelected =
                selectedPod?.name === pod.name && selectedPod?.namespace === pod.namespace;
              return (
                <tr
                  key={`${pod.namespace}/${pod.name}`}
                  onClick={() => onSelectPod(pod)}
                  className={`cursor-pointer transition ${
                    isSelected
                      ? 'bg-blue-950/40 border-l-2 border-l-blue-500'
                      : 'hover:bg-slate-800/40'
                  }`}
                >
                  <td className="py-3 px-4 font-semibold text-slate-100">{pod.name}</td>
                  <td className="py-3 px-4">
                    <StatusBadge status={pod.displayStatus} size="sm" />
                  </td>
                  <td className="py-3 px-4 text-slate-400">{pod.namespace}</td>
                  <td className="py-3 px-4 text-slate-300">{pod.nodeName ?? '—'}</td>
                  <td className="py-3 px-4 text-slate-400">{pod.podIP ?? '—'}</td>
                  <td className="py-3 px-4">
                    <span
                      className={
                        pod.restartCount > 0
                          ? 'text-rose-400 font-bold px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-800/50'
                          : 'text-slate-400'
                      }
                    >
                      {pod.restartCount}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-slate-400" title={pod.creationTimestamp ?? ''}>
                    {formatRelativeAge(pod.creationTimestamp)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

