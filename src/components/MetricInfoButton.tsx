import React from 'react';
import { Info, X } from 'lucide-react';

export interface MetricInfoButtonProps {
  id: string;
  title: string;
  meaning: string;
  formula: string;
  activeId: string | null;
  onToggle: (id: string) => void;
}

export const MetricInfoButton: React.FC<MetricInfoButtonProps> = ({
  id,
  title,
  meaning,
  formula,
  activeId,
  onToggle,
}) => {
  const isOpen = activeId === id;
  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => onToggle(id)}
        aria-label={`Explain ${title}`}
        aria-expanded={isOpen}
        className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border text-xs transition ${
          isOpen
            ? 'border-emerald-600 bg-emerald-600 text-white'
            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
        }`}
      >
        <Info className="h-3.5 w-3.5" />
      </button>
      {isOpen && (
        <div
          role="region"
          aria-label={`${title} explanation`}
          className="fixed inset-x-4 bottom-24 z-50 mx-auto max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] p-4 shadow-xl lg:absolute lg:inset-x-auto lg:bottom-auto lg:right-0 lg:top-8 lg:w-80"
        >
          <div className="flex items-start justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-900 dark:text-white">{title}</h4>
            <button
              type="button"
              onClick={() => onToggle(id)}
              aria-label="Close explanation"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {meaning}
          </p>
          <div className="mt-2 rounded-lg bg-slate-50 dark:bg-[#0B1528] border border-slate-200/80 dark:border-slate-800 px-2.5 py-2 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-800 dark:text-slate-100">
              How it is calculated:{' '}
            </span>
            {formula}
          </div>
        </div>
      )}
    </div>
  );
};
