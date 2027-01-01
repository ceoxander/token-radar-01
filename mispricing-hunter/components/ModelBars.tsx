'use client';

import { formatMoney } from '@/lib/normalize';
import type { ModelStat } from '@/lib/types';

interface ModelBarsProps {
  models: ModelStat[];
  selected: { modelKey: string; currency: string } | null;
  onSelect: (selection: { modelKey: string; currency: string }) => void;
}

/** Barras horizontales de mediana por modelo; al hacer clic se carga su histórico. */
export default function ModelBars({ models, selected, onSelect }: ModelBarsProps) {
  const top = models.slice(0, 10);
  const max = Math.max(...top.map((model) => model.median), 1);

  if (top.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center text-sm text-slate-500">
        Todavía no hay modelos con historial.
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {top.map((model) => {
        const active =
          selected?.modelKey === model.modelKey && selected?.currency === model.currency;
        return (
          <button
            key={`${model.modelKey}|${model.currency}`}
            type="button"
            onClick={() => onSelect({ modelKey: model.modelKey, currency: model.currency })}
            className={`group w-full rounded-lg border px-3 py-2 text-left transition ${
              active
                ? 'border-emerald-500/60 bg-emerald-500/10'
                : 'border-transparent hover:border-slate-700 hover:bg-slate-800/50'
            }`}
          >
            <div className="flex items-baseline justify-between gap-3 text-xs">
              <span className="truncate font-medium text-slate-200">{model.modelKey}</span>
              <span className="shrink-0 tabular-nums text-slate-400">
                {formatMoney(model.median, model.currency)}
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all ${
                    active ? 'bg-emerald-400' : 'bg-emerald-500/60 group-hover:bg-emerald-400/80'
                  }`}
                  style={{ width: `${Math.max(4, (model.median / max) * 100)}%` }}
                />
              </div>
              {model.deals > 0 ? (
                <span className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                  {model.deals} ganga{model.deals > 1 ? 's' : ''}
                </span>
              ) : (
                <span className="shrink-0 text-[10px] text-slate-500">n={model.sampleSize}</span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
