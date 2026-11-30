import React from 'react';
import { Boxes } from 'lucide-react';
import type { K8sDeployment } from '../../types/kubernetes';
import { StatusBadge } from '../common/StatusBadge';
import { EmptyState } from '../common/EmptyState';
import { formatRelativeAge } from './PodTable';

interface Props {
  deployments: K8sDeployment[];
}

export const DeploymentTable: React.FC<Props> = ({ deployments }) => {
  if (deployments.length === 0) {
    return (
      <div className="tech-card p-6">
        <EmptyState
          title="No Deployments Found"
          description="No deployments exist in the selected namespace."
        />
      </div>
    );
  }

  return (
    <div className="tech-card overflow-hidden">
      <div className="px-5 py-3.5 border-b border-devops-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Boxes className="w-4 h-4 text-blue-400" />
          <h3 className="text-sm font-semibold text-slate-100">Deployments</h3>
        </div>
        <span className="text-xs font-mono text-slate-400">{deployments.length} total</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-devops-border bg-slate-900/80 text-slate-400 font-mono">
              <th className="py-3 px-4 font-medium">Deployment</th>
              <th className="py-3 px-4 font-medium">Namespace</th>
              <th className="py-3 px-4 font-medium">Ready</th>
              <th className="py-3 px-4 font-medium">Up-to-date</th>
              <th className="py-3 px-4 font-medium">Available</th>
              <th className="py-3 px-4 font-medium">Condition</th>
              <th className="py-3 px-4 font-medium">Images</th>
              <th className="py-3 px-4 font-medium">Age</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-devops-border/60 font-mono">
            {deployments.map((d) => {
              const healthy = d.readyReplicas === d.desiredReplicas && d.desiredReplicas > 0;
              return (
                <tr key={`${d.namespace}/${d.name}`} className="hover:bg-slate-800/40 transition">
                  <td className="py-3 px-4 font-semibold text-slate-100">{d.name}</td>
                  <td className="py-3 px-4 text-slate-400">{d.namespace}</td>
                  <td className="py-3 px-4">
                    <span className={healthy ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
                      {d.readyReplicas}/{d.desiredReplicas}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-slate-300">{d.updatedReplicas}</td>
                  <td className="py-3 px-4 text-slate-300">{d.availableReplicas}</td>
                  <td className="py-3 px-4">
                    {d.condition ? <StatusBadge status={d.condition} size="sm" /> : <span className="text-slate-500">—</span>}
                  </td>
                  <td className="py-3 px-4 text-slate-400 max-w-xs truncate">
                    {d.images.join(', ') || '—'}
                  </td>
                  <td className="py-3 px-4 text-slate-400">{formatRelativeAge(d.creationTimestamp)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

