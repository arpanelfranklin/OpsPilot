import React from 'react';
import { Activity, AlertTriangle } from 'lucide-react';
import type { K8sEvent } from '../../types/kubernetes';
import { StatusBadge } from '../common/StatusBadge';
import { EmptyState } from '../common/EmptyState';

interface Props {
  events: K8sEvent[];
  selectedPodName?: string | null;
  filterToSelectedPod: boolean;
  onToggleFilterToPod: (enabled: boolean) => void;
}

export const KubernetesEvents: React.FC<Props> = ({
  events,
  selectedPodName,
  filterToSelectedPod,
  onToggleFilterToPod,
}) => {
  return (
    <div className="tech-card overflow-hidden">
      <div className="px-5 py-3.5 border-b border-devops-border flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-amber-400" />
          <h3 className="text-sm font-semibold text-slate-100">Kubernetes Events</h3>
          <span className="text-xs font-mono text-slate-400">({events.length})</span>
        </div>

        {selectedPodName && (
          <label className="flex items-center gap-2 text-xs font-mono text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={filterToSelectedPod}
              onChange={(e) => onToggleFilterToPod(e.target.checked)}
              className="rounded border-slate-700 bg-slate-900 text-blue-500 focus:ring-blue-500"
            />
            <span>Filter to pod ({selectedPodName})</span>
          </label>
        )}
      </div>

      {events.length === 0 ? (
        <div className="p-6">
          <EmptyState
            title="No Kubernetes Events"
            description="No events recorded for the current selection."
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-devops-border bg-slate-900/80 text-slate-400 font-mono">
                <th className="py-3 px-4 font-medium">Type</th>
                <th className="py-3 px-4 font-medium">Reason</th>
                <th className="py-3 px-4 font-medium">Object</th>
                <th className="py-3 px-4 font-medium">Message</th>
                <th className="py-3 px-4 font-medium">Count</th>
                <th className="py-3 px-4 font-medium">Last Occurrence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-devops-border/60 font-mono">
              {events.map((ev, idx) => {
                const isWarning = ev.type === 'Warning';
                return (
                  <tr
                    key={`${ev.namespace}-${ev.name}-${idx}`}
                    className={
                      isWarning
                        ? 'bg-amber-950/20 hover:bg-amber-950/30 transition'
                        : 'hover:bg-slate-800/40 transition'
                    }
                  >
                    <td className="py-3 px-4">
                      <StatusBadge status={ev.type} size="sm" />
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-200">
                      <div className="flex items-center gap-1.5">
                        {isWarning && <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                        <span>{ev.reason ?? '—'}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-blue-300">{ev.involvedObject ?? '—'}</td>
                    <td className="py-3 px-4 text-slate-300 max-w-md break-words">
                      {ev.message ?? '—'}
                    </td>
                    <td className="py-3 px-4 text-slate-300">{ev.count}</td>
                    <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                      {ev.lastTimestamp
                        ? new Date(ev.lastTimestamp).toLocaleString()
                        : ev.firstTimestamp
                        ? new Date(ev.firstTimestamp).toLocaleString()
                        : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

