import React, { useEffect, useMemo, useRef } from 'react';
import Chart, {
  type ChartConfiguration,
  type ChartDataset,
  type ChartOptions,
} from 'chart.js/auto';
import { formatKsh } from '../utils/money';

export type OfflineChartType = 'line' | 'bar' | 'doughnut';

export interface OfflineChartDataset {
  label: string;
  data: number[];
  color?: string;
  backgroundColor?: string | string[];
  borderColor?: string | string[];
  fill?: boolean;
  type?: 'line' | 'bar';
}

interface OfflineChartProps {
  title: string;
  subtitle?: string;
  type: OfflineChartType;
  labels: string[];
  datasets: OfflineChartDataset[];
  isDark: boolean;
  valueFormat?: 'ksh' | 'units';
  horizontal?: boolean;
  heightClass?: string;
  emptyMessage?: string;
}

export const OfflineChart: React.FC<OfflineChartProps> = ({
  title,
  subtitle,
  type,
  labels,
  datasets,
  isDark,
  valueFormat = 'ksh',
  horizontal = false,
  heightClass = 'h-60',
  emptyMessage = 'No data for the selected period.',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartInstanceRef = useRef<Chart | null>(null);

  const hasData = useMemo(
    () =>
      labels.length > 0 &&
      datasets.some((ds) => ds.data.some((val) => Number.isFinite(val) && val !== 0)),
    [labels, datasets]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !hasData) {
      if (chartInstanceRef.current) {
        chartInstanceRef.current.destroy();
        chartInstanceRef.current = null;
      }
      return;
    }

    if (chartInstanceRef.current) {
      chartInstanceRef.current.destroy();
      chartInstanceRef.current = null;
    }

    const tickColor = isDark ? '#94A3B8' : '#64748B';
    const gridColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)';
    const legendColor = isDark ? '#CBD5E1' : '#334155';
    const tooltipBg = isDark ? '#0B1528' : '#0F172A';

    const formatVal = (v: number): string => {
      if (valueFormat === 'units') {
        return `${Math.round(v).toLocaleString('en-KE')} units`;
      }
      return formatKsh(Math.round(v));
    };

    const formatAxisVal = (v: number | string): string => {
      const n = Number(v);
      if (!Number.isFinite(n)) return String(v);
      if (valueFormat === 'units') {
        return Math.round(n).toLocaleString('en-KE');
      }
      const abs = Math.abs(n);
      if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
      if (abs >= 1_000) return `${Math.round(n / 1_000)}k`;
      return String(Math.round(n));
    };

    const builtDatasets: ChartDataset[] = datasets.map((ds) => {
      if (type === 'doughnut') {
        return {
          label: ds.label,
          data: ds.data,
          backgroundColor: ds.backgroundColor ?? [
            '#059669',
            '#0B1528',
            '#0284C7',
            '#D97706',
            '#4F46E5',
            '#0D9488',
            '#64748B',
          ],
          borderColor: isDark ? '#111E36' : '#FFFFFF',
          borderWidth: 2,
          hoverOffset: 4,
        } as ChartDataset<'doughnut'>;
      }

      const effectiveType = ds.type ?? type;
      const baseColor = ds.color ?? '#059669';

      if (effectiveType === 'line') {
        return {
          type: 'line',
          label: ds.label,
          data: ds.data,
          borderColor: (ds.borderColor as string) ?? baseColor,
          backgroundColor: (ds.backgroundColor as string) ?? 'rgba(5, 150, 105, 0.14)',
          borderWidth: 2.25,
          tension: 0.3,
          pointRadius: labels.length > 20 ? 1.5 : 3,
          pointHoverRadius: 5,
          fill: ds.fill ?? false,
        } as ChartDataset<'line'>;
      }

      return {
        type: 'bar',
        label: ds.label,
        data: ds.data,
        backgroundColor: ds.backgroundColor ?? baseColor,
        borderColor: ds.borderColor ?? baseColor,
        borderRadius: 6,
        maxBarThickness: 32,
      } as ChartDataset<'bar'>;
    });

    const options: ChartOptions = {
      responsive: true,
      maintainAspectRatio: false,
      animation: {
        duration: 240,
      },
      indexAxis: type === 'bar' && horizontal ? 'y' : 'x',
      interaction: {
        mode: type === 'doughnut' ? 'nearest' : 'index',
        intersect: type === 'doughnut',
      },
      plugins: {
        legend: {
          display: datasets.length > 1 || type === 'doughnut',
          position: type === 'doughnut' ? 'bottom' : 'top',
          labels: {
            color: legendColor,
            boxWidth: 10,
            boxHeight: 10,
            usePointStyle: true,
            pointStyle: 'circle',
            padding: 12,
            font: {
              size: 11,
              weight: 600,
            },
          },
        },
        tooltip: {
          backgroundColor: tooltipBg,
          titleColor: '#F8FAFC',
          bodyColor: '#E2E8F0',
          padding: 10,
          cornerRadius: 8,
          callbacks: {
            label: (ctx) => {
              const rawVal =
                type === 'bar' && horizontal
                  ? Number(ctx.parsed.x ?? 0)
                  : type === 'doughnut'
                    ? Number(ctx.parsed ?? 0)
                    : Number(ctx.parsed.y ?? 0);
              const prefix = ctx.dataset.label ? `${ctx.dataset.label}: ` : '';
              return `${prefix}${formatVal(rawVal)}`;
            },
          },
        },
      },
      scales:
        type === 'doughnut'
          ? undefined
          : horizontal
            ? {
                x: {
                  grid: { color: gridColor },
                  ticks: {
                    color: tickColor,
                    font: { size: 10 },
                    callback: (val) => formatAxisVal(val),
                  },
                },
                y: {
                  grid: { display: false },
                  ticks: {
                    color: tickColor,
                    font: { size: 11 },
                  },
                },
              }
            : {
                x: {
                  grid: { display: false },
                  ticks: {
                    color: tickColor,
                    font: { size: 10 },
                    maxRotation: 0,
                    autoSkip: true,
                    maxTicksLimit: 8,
                  },
                },
                y: {
                  grid: { color: gridColor },
                  ticks: {
                    color: tickColor,
                    font: { size: 10 },
                    callback: (val) => formatAxisVal(val),
                  },
                },
              },
    };

    const config: ChartConfiguration = {
      type,
      data: {
        labels,
        datasets: builtDatasets,
      },
      options,
    };

    chartInstanceRef.current = new Chart(canvas, config);

    return () => {
      if (chartInstanceRef.current) {
        chartInstanceRef.current.destroy();
        chartInstanceRef.current = null;
      }
    };
  }, [type, labels, datasets, isDark, valueFormat, horizontal, hasData]);

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4 sm:p-5 flex flex-col">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h3>
        {subtitle && (
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
        )}
      </div>

      {!hasData ? (
        <div
          className={`${heightClass} flex items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 px-4 text-center`}
        >
          {emptyMessage}
        </div>
      ) : (
        <div className={`relative w-full ${heightClass}`}>
          <canvas ref={canvasRef} aria-label={title} />
        </div>
      )}
    </div>
  );
};
