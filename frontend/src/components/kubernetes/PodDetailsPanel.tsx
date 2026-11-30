import React from 'react';
import { Box, Cpu, ShieldCheck, Tag } from 'lucide-react';
import type { K8sPod } from '../../types/kubernetes';
import { StatusBadge } from '../common/StatusBadge';
import { EmptyState } from '../common/EmptyState';

interface Props {
  pod: K8sPod | null;
  loading?: boolean;
}

export const PodDetailsPanel: React.FC<Props> = ({ pod, loading = false }) => {
  if (loading) {
    return (
      <div className="tech-card p-5 text-xs font-mono text-slate-400">
        Loading pod details…
      </div>
    );
  }

  if (!pod) {
    return (
      <div className="tech-card p-6">
        <EmptyState
          title="No Pod Selected"
          description="Select a pod from the table to inspect container states, resource limits, and readiness."
        />
      </div>
    );
  }

  const labelEntries = Object.entries(pod.labels ?? {});

  return (
    <div className="tech-card p-5 space-y-5">
      {/* Metadata Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-devops-border pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Box className="w-4 h-4 text-blue-400" />
            <h3 className="text-sm font-bold font-mono text-white">{pod.name}</h3>
          </div>
          <p className="text-xs font-mono text-slate-400 mt-1">
            Namespace: <span className="text-slate-200">{pod.namespace}</span> · Phase:{' '}
            <span className="text-slate-200">{pod.phase}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={pod.displayStatus} size="sm" />
          <span
            className={`text-[11px] font-mono px-2 py-0.5 rounded border ${
              pod.ready
                ? 'bg-emerald-950/60 text-emerald-400 border-emerald-800/60'
                : 'bg-amber-950/60 text-amber-400 border-amber-800/60'
            }`}
          >
            {pod.ready ? 'Ready' : 'Not Ready'}
          </span>
        </div>
      </div>

      {/* Key Metadata Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
        <div className="bg-slate-900/70 rounded-lg p-3 border border-slate-800">
          <div className="text-[10px] uppercase text-slate-500 mb-1">Node</div>
          <div className="text-slate-200 truncate">{pod.nodeName ?? '—'}</div>
        </div>
        <div className="bg-slate-900/70 rounded-lg p-3 border border-slate-800">
          <div className="text-[10px] uppercase text-slate-500 mb-1">Pod IP</div>
          <div className="text-slate-200">{pod.podIP ?? '—'}</div>
        </div>
        <div className="bg-slate-900/70 rounded-lg p-3 border border-slate-800">
          <div className="text-[10px] uppercase text-slate-500 mb-1">Restarts</div>
          <div className={pod.restartCount > 0 ? 'text-rose-400 font-bold' : 'text-slate-200'}>
            {pod.restartCount}
          </div>
        </div>
        <div className="bg-slate-900/70 rounded-lg p-3 border border-slate-800">
          <div className="text-[10px] uppercase text-slate-500 mb-1">Created</div>
          <div className="text-slate-200 truncate" title={pod.creationTimestamp ?? ''}>
            {pod.creationTimestamp ? new Date(pod.creationTimestamp).toLocaleString() : '—'}
          </div>
        </div>
      </div>

      {/* Labels */}
      {labelEntries.length > 0 && (
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase text-slate-400 mb-2">
            <Tag className="w-3.5 h-3.5 text-slate-400" />
            <span>Labels</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {labelEntries.map(([k, v]) => (
              <span
                key={k}
                className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300"
              >
                {k}={v}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Containers */}
      <div>
        <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase text-slate-400 mb-2">
          <Cpu className="w-3.5 h-3.5 text-blue-400" />
          <span>Containers ({pod.containers.length})</span>
        </div>
        <div className="space-y-2.5">
          {pod.containers.map((c) => (
            <div
              key={c.name}
              className="rounded-lg bg-slate-900/70 border border-slate-800 p-3 text-xs font-mono space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-white">{c.name}</span>
                  <span className="text-slate-400 ml-2 text-[11px]">{c.image}</span>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={c.waitingReason || c.state} size="sm" />
                  <span className="text-[11px] text-slate-400">
                    Restarts: <span className={c.restartCount > 0 ? 'text-rose-400 font-bold' : 'text-slate-200'}>{c.restartCount}</span>
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-400">
                <div>
                  Requests:{' '}
                  <span className="text-slate-300">
                    {Object.keys(c.resourceRequests ?? {}).length > 0
                      ? Object.entries(c.resourceRequests)
                          .map(([k, v]) => `${k}:${v}`)
                          .join(', ')
                      : 'none'}
                  </span>
                </div>
                <div>
                  Limits:{' '}
                  <span className="text-slate-300">
                    {Object.keys(c.resourceLimits ?? {}).length > 0
                      ? Object.entries(c.resourceLimits)
                          .map(([k, v]) => `${k}:${v}`)
                          .join(', ')
                      : 'none'}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Conditions */}
      {pod.conditions && pod.conditions.length > 0 && (
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase text-slate-400 mb-2">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Readiness &amp; Pod Conditions</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
            {pod.conditions.map((cond) => (
              <div
                key={cond.type}
                className="rounded bg-slate-900/60 border border-slate-800 px-3 py-2 flex items-center justify-between gap-2"
              >
                <span className="text-slate-300">{cond.type}</span>
                <span
                  className={
                    cond.status === 'True' ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'
                  }
                >
                  {cond.status}
                  {cond.reason ? ` (${cond.reason})` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

