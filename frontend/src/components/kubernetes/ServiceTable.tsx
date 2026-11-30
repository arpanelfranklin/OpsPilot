import React from 'react';
import { Network } from 'lucide-react';
import type { K8sService } from '../../types/kubernetes';
import { EmptyState } from '../common/EmptyState';

interface Props {
  services: K8sService[];
}

export const ServiceTable: React.FC<Props> = ({ services }) => {
  if (services.length === 0) {
    return (
      <div className="tech-card p-6">
        <EmptyState
          title="No Services Found"
          description="No Kubernetes services exist in the selected namespace."
        />
      </div>
    );
  }

  return (
    <div className="tech-card overflow-hidden">
      <div className="px-5 py-3.5 border-b border-devops-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Network className="w-4 h-4 text-blue-400" />
          <h3 className="text-sm font-semibold text-slate-100">Services</h3>
        </div>
        <span className="text-xs font-mono text-slate-400">{services.length} total</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-devops-border bg-slate-900/80 text-slate-400 font-mono">
              <th className="py-3 px-4 font-medium">Service</th>
              <th className="py-3 px-4 font-medium">Namespace</th>
              <th className="py-3 px-4 font-medium">Type</th>
              <th className="py-3 px-4 font-medium">Cluster IP</th>
              <th className="py-3 px-4 font-medium">External IPs</th>
              <th className="py-3 px-4 font-medium">Ports</th>
              <th className="py-3 px-4 font-medium">Selectors</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-devops-border/60 font-mono">
            {services.map((svc) => {
              const selectors = Object.entries(svc.selector ?? {})
                .map(([k, v]) => `${k}=${v}`)
                .join(', ');
              return (
                <tr key={`${svc.namespace}/${svc.name}`} className="hover:bg-slate-800/40 transition">
                  <td className="py-3 px-4 font-semibold text-slate-100">{svc.name}</td>
                  <td className="py-3 px-4 text-slate-400">{svc.namespace}</td>
                  <td className="py-3 px-4 text-slate-300">{svc.type}</td>
                  <td className="py-3 px-4 text-slate-300">{svc.clusterIP ?? '—'}</td>
                  <td className="py-3 px-4 text-slate-400">
                    {svc.externalIPs?.length ? svc.externalIPs.join(', ') : '—'}
                  </td>
                  <td className="py-3 px-4 text-blue-300">
                    {svc.ports?.length ? svc.ports.join(', ') : '—'}
                  </td>
                  <td className="py-3 px-4 text-slate-400">{selectors || '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

