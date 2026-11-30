import React, { useState } from 'react';
import { Terminal, RefreshCw, Copy, Check, AlertTriangle, Loader2 } from 'lucide-react';
import type { K8sPod, PodLog } from '../../types/kubernetes';
import { ContainerSelector } from './ContainerSelector';

interface Props {
  pod: K8sPod | null;
  selectedContainer: string;
  onSelectContainer: (container: string) => void;
  tailLines: number;
  onChangeTailLines: (lines: number) => void;
  previous: boolean;
  onTogglePrevious: (previous: boolean) => void;
  podLog: PodLog | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export const PodLogViewer: React.FC<Props> = ({
  pod,
  selectedContainer,
  onSelectContainer,
  tailLines,
  onChangeTailLines,
  previous,
  onTogglePrevious,
  podLog,
  loading,
  error,
  onRefresh,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!podLog?.logs?.length) return;
    try {
      await navigator.clipboard.writeText(podLog.logs.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in non-HTTPS contexts
    }
  };

  return (
    <div className="tech-card overflow-hidden flex flex-col">
      {/* Terminal Toolbar */}
      <div className="px-4 py-3 border-b border-devops-border bg-slate-900/90 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Terminal className="w-4 h-4 text-emerald-400 shrink-0" />
          <div className="text-xs font-mono truncate">
            <span className="font-semibold text-white">Container Logs</span>
            {pod && (
              <span className="text-slate-400 ml-2">
                {pod.namespace} / <span className="text-blue-400">{pod.name}</span>
                {selectedContainer ? (
                  <>
                    {' '}
                    / <span className="text-emerald-400">{selectedContainer}</span>
                  </>
                ) : null}
              </span>
            )}
          </div>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {pod && (
            <ContainerSelector
              containers={pod.containers}
              selectedContainer={selectedContainer}
              onChange={onSelectContainer}
              disabled={loading}
            />
          )}

          <label className="flex items-center gap-1.5 text-[11px] font-mono text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={previous}
              onChange={(e) => onTogglePrevious(e.target.checked)}
              disabled={!pod || loading}
              className="rounded border-slate-700 bg-slate-900 text-blue-500 focus:ring-blue-500"
            />
            <span>Previous</span>
          </label>

          <select
            aria-label="Tail lines"
            value={tailLines}
            onChange={(e) => onChangeTailLines(Number(e.target.value))}
            disabled={!pod || loading}
            className="bg-slate-900 border border-slate-700 text-xs text-slate-100 font-mono rounded-md px-2 py-1 focus:outline-none focus:border-blue-500"
          >
            <option value={50}>50 lines</option>
            <option value={100}>100 lines</option>
            <option value={200}>200 lines</option>
            <option value={500}>500 lines</option>
          </select>

          <button
            type="button"
            onClick={onRefresh}
            disabled={!pod || loading}
            className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-mono bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleCopy}
            disabled={!podLog?.logs?.length}
            className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-mono bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition disabled:opacity-50"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-400">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Terminal Output */}
      <div className="bg-slate-950 p-4 min-h-[260px] max-h-[420px] overflow-y-auto font-mono text-xs">
        {!pod ? (
          <div className="h-52 flex items-center justify-center text-slate-500">
            Select a pod to view live container logs.
          </div>
        ) : loading ? (
          <div className="h-52 flex items-center justify-center gap-2 text-blue-400">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Fetching logs from Kubernetes API…</span>
          </div>
        ) : error ? (
          <div className="rounded-lg border border-rose-800/60 bg-rose-950/30 p-4 text-rose-300 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-rose-200">Unable to load container logs</div>
              <div className="text-rose-300/90 mt-1">{error}</div>
            </div>
          </div>
        ) : !podLog || podLog.logs.length === 0 ? (
          <div className="h-52 flex items-center justify-center text-slate-500">
            No log lines returned for this container{previous ? ' (previous instance)' : ''}.
          </div>
        ) : (
          <pre className="whitespace-pre-wrap break-words text-slate-200 leading-relaxed">
            {podLog.logs.map((line, idx) => (
              <div key={idx} className="hover:bg-slate-900/70 px-1 rounded">
                <span className="select-none text-slate-600 mr-3 inline-block w-8 text-right">
                  {idx + 1}
                </span>
                <span>{line}</span>
              </div>
            ))}
          </pre>
        )}
      </div>

      {/* Footer Metadata */}
      {podLog && !error && (
        <div className="px-4 py-2 border-t border-devops-border bg-slate-900/60 flex items-center justify-between text-[11px] font-mono text-slate-400">
          <span>
            Source: <span className="text-emerald-400">{podLog.dataSource}</span> ·{' '}
            {podLog.logs.length} line{podLog.logs.length === 1 ? '' : 's'}
            {podLog.previous ? ' (previous container)' : ''}
          </span>
          <span>
            Retrieved: {new Date(podLog.retrievedAt).toLocaleTimeString()}
          </span>
        </div>
      )}
    </div>
  );
};

