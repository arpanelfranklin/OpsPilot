import React from 'react';
import type { K8sContainer } from '../../types/kubernetes';

interface Props {
  containers: K8sContainer[];
  selectedContainer: string;
  onChange: (containerName: string) => void;
  disabled?: boolean;
}

export const ContainerSelector: React.FC<Props> = ({
  containers,
  selectedContainer,
  onChange,
  disabled = false,
}) => {
  return (
    <div className="flex items-center gap-2">
      <label
        htmlFor="k8s-container-select"
        className="text-[11px] font-mono text-slate-400"
      >
        Container:
      </label>
      <select
        id="k8s-container-select"
        aria-label="Container"
        value={selectedContainer}
        disabled={disabled || containers.length === 0}
        onChange={(e) => onChange(e.target.value)}
        className="bg-slate-900 border border-slate-700 text-xs text-slate-100 font-mono rounded-md px-2.5 py-1 focus:outline-none focus:border-blue-500 disabled:opacity-50"
      >
        {containers.length === 0 ? (
          <option value="">No containers</option>
        ) : (
          containers.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name} ({c.waitingReason || c.state})
            </option>
          ))
        )}
      </select>
    </div>
  );
};

