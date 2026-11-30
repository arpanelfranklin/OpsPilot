import React from 'react';
import { FolderGit2 } from 'lucide-react';
import type { K8sNamespace } from '../../types/kubernetes';

interface Props {
  namespaces: K8sNamespace[];
  selectedNamespace: string;
  onChange: (namespace: string) => void;
  disabled?: boolean;
}

export const NamespaceSelector: React.FC<Props> = ({
  namespaces,
  selectedNamespace,
  onChange,
  disabled = false,
}) => {
  return (
    <div className="flex items-center gap-2">
      <label
        htmlFor="k8s-namespace-select"
        className="flex items-center gap-1.5 text-xs font-mono text-slate-400"
      >
        <FolderGit2 className="w-3.5 h-3.5 text-blue-400" />
        <span>Namespace:</span>
      </label>
      <select
        id="k8s-namespace-select"
        aria-label="Namespace"
        value={selectedNamespace}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="bg-slate-900 border border-slate-700 text-xs text-slate-100 font-mono rounded-lg px-3 py-1.5 focus:outline-none focus:border-blue-500 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <option value="">All Namespaces</option>
        {namespaces.map((ns) => (
          <option key={ns.name} value={ns.name}>
            {ns.name} ({ns.status})
          </option>
        ))}
      </select>
    </div>
  );
};

