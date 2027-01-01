'use client';

import { formatMoney } from '@/lib/normalize';
import type { PriceHistoryResponse } from '@/lib/types';

interface PriceChartProps {
  history: PriceHistoryResponse | null;
  loading: boolean;
}

const W = 720;
const H = 250;
const PAD = { top: 22, right: 18, bottom: 30, left: 62 };

/** Gráfico SVG del precio medio diario de un modelo, con línea de mediana. */
export default function PriceChart({ history, loading }: PriceChartProps) {
  if (loading) {
    return <div className="h-[250px] animate-pulse rounded-lg bg-slate-800/40" />;
  }

  if (!history || history.points.length === 0) {
    return (
      <div className="flex h-[250px] items-center justify-center rounded-lg border border-dashed border-slate-800 text-sm text-slate-500">
        Elige un modelo en la tabla o en las barras para ver su histórico de precios.
      </div>
    );
  }

  const points = history.points;
  const values = points.flatMap((point) => [point.avgPrice, point.minPrice, point.maxPrice]);
  if (history.median !== null) values.push(history.median);
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const baseSpan = rawMax - rawMin || Math.max(rawMax, 1);
  const lo = rawMin - baseSpan * 0.1;
  const hi = rawMax + baseSpan * 0.1;

  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (index: number) =>
    PAD.left + (points.length === 1 ? innerW / 2 : (index / (points.length - 1)) * innerW);
  const y = (value: number) => PAD.top + (1 - (value - lo) / (hi - lo)) * innerH;

  const linePath = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(index).toFixed(1)} ${y(point.avgPrice).toFixed(1)}`)
    .join(' ');
  const bottomY = PAD.top + innerH;
  const areaPath = `${linePath} L ${x(points.length - 1).toFixed(1)} ${bottomY.toFixed(1)} L ${x(0).toFixed(1)} ${bottomY.toFixed(1)} Z`;

  const gridFractions = [0, 0.5, 1];
  const medianY = history.median !== null ? y(history.median) : null;
  const firstDay = points[0]?.day ?? '';
  const lastDay = points[points.length - 1]?.day ?? '';
  const midDay = points[Math.floor(points.length / 2)]?.day ?? '';

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm font-medium text-slate-200">{history.modelKey}</div>
        <div className="text-xs text-slate-400">
          Mediana {history.median !== null ? formatMoney(history.median, history.currency) : '—'}
          <span className="text-slate-500"> · {history.sampleSize} muestras · {history.currency}</span>
        </div>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label={`Histórico de precios de ${history.modelKey}`}
      >
        <defs>
          <linearGradient id="priceArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#34d399" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#34d399" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Rejilla y eje Y */}
        {gridFractions.map((fraction) => {
          const value = lo + (hi - lo) * fraction;
          const gy = y(value);
          return (
            <g key={fraction}>
              <line x1={PAD.left} x2={W - PAD.right} y1={gy} y2={gy} stroke="#1e293b" strokeWidth="1" />
              <text x={PAD.left - 8} y={gy + 4} textAnchor="end" fontSize="11" fill="#94a3b8">
                {formatMoney(value, history.currency)}
              </text>
            </g>
          );
        })}

        {/* Mediana del modelo */}
        {medianY !== null && (
          <g>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={medianY}
              y2={medianY}
              stroke="#fbbf24"
              strokeWidth="1.2"
              strokeDasharray="5 5"
              opacity="0.85"
            />
            <text x={W - PAD.right} y={medianY - 6} textAnchor="end" fontSize="11" fill="#fbbf24">
              mediana {formatMoney(history.median, history.currency)}
            </text>
          </g>
        )}

        {/* Área y línea de precio medio */}
        <path d={areaPath} fill="url(#priceArea)" />
        <path d={linePath} fill="none" stroke="#34d399" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />

        {/* Puntos con tooltip nativo */}
        {points.map((point, index) => (
          <circle key={point.day} cx={x(index)} cy={y(point.avgPrice)} r="3.2" fill="#0f172a" stroke="#34d399" strokeWidth="2">
            <title>
              {`${point.day}: ${formatMoney(point.avgPrice, history.currency)} · min ${formatMoney(point.minPrice, history.currency)} · max ${formatMoney(point.maxPrice, history.currency)} · ${point.count} muestras`}
            </title>
          </circle>
        ))}

        {/* Eje X */}
        <text x={PAD.left} y={H - 8} fontSize="11" fill="#64748b" textAnchor="start">
          {firstDay.slice(5)}
        </text>
        {points.length > 2 && (
          <text x={PAD.left + innerW / 2} y={H - 8} fontSize="11" fill="#64748b" textAnchor="middle">
            {midDay.slice(5)}
          </text>
        )}
        <text x={W - PAD.right} y={H - 8} fontSize="11" fill="#64748b" textAnchor="end">
          {lastDay.slice(5)}
        </text>
      </svg>
    </div>
  );
}
