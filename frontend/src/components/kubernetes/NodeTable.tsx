import React from 'react';
import { Server } from 'lucide-react';
import type { K8sNode } from '../../types/kubernetes';
import { StatusBadge } from '../common/StatusBadge';
import { EmptyState } from '../common/EmptyState';

interface Props {
  nodes: K8sNode[];
}

export const NodeTable: React.FC<Props> = ({ nodes }) => {
  if (nodes.length === 0) {
    return (
      <div className="tech-card p-6">
        <EmptyState
          title="No Cluster Nodes Found"
          description="No Kubernetes nodes were returned by the live API server."
        />
      </div>
    );
  }

  return (
    <div className="tech-card overflow-hidden">
      <div className="px-5 py-3.5 border-b border-devops-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Server className="w-4 h-4 text-blue-400" />
          <h3 className="text-sm font-semibold text-slate-100">Cluster Nodes</h3>
        </div>
        <span className="text-xs font-mono text-slate-400">
          Capacity &amp; Allocatable (Live K8s API)
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-devops-border bg-slate-900/80 text-slate-400 font-mono">
              <th className="py-3 px-4 font-medium">Node Name</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium">Roles</th>
              <th className="py-3 px-4 font-medium">Kubelet</th>
              <th className="py-3 px-4 font-medium">OS / Arch</th>
              <th className="py-3 px-4 font-medium">Capacity (CPU / Mem)</th>
              <th className="py-3 px-4 font-medium">Allocatable (CPU / Mem)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-devops-border/60 font-mono">
            {nodes.map((node) => (
              <tr key={node.name} className="hover:bg-slate-800/40 transition">
                <td className="py-3 px-4 font-semibold text-slate-100">{node.name}</td>
                <td className="py-3 px-4">
                  <StatusBadge status={node.status} size="sm" />
                </td>
                <td className="py-3 px-4">
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 text-[11px]">
                    {node.roles}
                  </span>
                </td>
                <td className="py-3 px-4 text-slate-300">{node.kubeletVersion ?? '—'}</td>
                <td className="py-3 px-4 text-slate-400">
                  {node.operatingSystem ?? '—'} / {node.architecture ?? '—'}
                </td>
                <td className="py-3 px-4 text-slate-300">
                  {node.capacity?.cpu ?? '—'} CPU · {node.capacity?.memory ?? '—'}
                </td>
                <td className="py-3 px-4 text-slate-400">
                  {node.allocatable?.cpu ?? '—'} CPU · {node.allocatable?.memory ?? '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

