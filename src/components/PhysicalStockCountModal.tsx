import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, ClipboardCheck, X } from 'lucide-react';
import type { AdjustmentType, InventoryBatch, Product } from '../types/business';
import { recordPhysicalStockCount } from '../db/database';
import { getAvailableStockMap } from '../utils/fifo';
import { getNairobiTodayDate } from '../utils/format';
import { parseWholeInt } from '../utils/money';

interface PhysicalStockCountModalProps {
  open: boolean;
  products: Product[];
  batches: InventoryBatch[];
  onClose: () => void;
  onSaved?: () => void;
}

interface CountDraftRow {
  selected: boolean;
  countedQty: string;
  adjustmentType: AdjustmentType;
  reason: string;
}

export const PhysicalStockCountModal: React.FC<PhysicalStockCountModalProps> = ({
  open,
  products,
  batches,
  onClose,
  onSaved,
}) => {
  const [countDate, setCountDate] = useState(getNairobiTodayDate());
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState<Record<string, CountDraftRow>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stockMap = useMemo(() => getAvailableStockMap(batches), [batches]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setCountDate(getNairobiTodayDate());
    setNotes('');
    const initial: Record<string, CountDraftRow> = {};
    for (const p of products) {
      const sysQty = stockMap.get(p.id) ?? 0;
      initial[p.id] = {
        selected: true,
        countedQty: String(sysQty),
        adjustmentType: 'Other',
        reason: '',
      };
    }
    setRows(initial);
  }, [open, products, stockMap]);

  const summary = useMemo(() => {
    let selectedCount = 0;
    let shortages = 0;
    let surpluses = 0;
    let matches = 0;

    for (const p of products) {
      const r = rows[p.id];
      if (!r?.selected) continue;
      selectedCount += 1;
      const sysQty = stockMap.get(p.id) ?? 0;
      const counted = parseWholeInt(r.countedQty, 0);
      const diff = counted - sysQty;
      if (diff < 0) shortages += 1;
      else if (diff > 0) surpluses += 1;
      else matches += 1;
    }
    return { selectedCount, shortages, surpluses, matches };
  }, [products, rows, stockMap]);

  if (!open) return null;

  const toggleAll = (selected: boolean) => {
    setRows((prev) => {
      const next = { ...prev };
      for (const id of Object.keys(next)) {
        next[id] = { ...next[id], selected };
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const entries = products
      .filter((p) => rows[p.id]?.selected)
      .map((p) => {
        const r = rows[p.id];
        return {
          productId: p.id,
          countedQty: parseWholeInt(r.countedQty, 0),
          adjustmentType: r.adjustmentType,
          reason: r.reason,
        };
      });

    if (entries.length === 0) {
      setError('Select at least one product to include in the stock count.');
      return;
    }

    for (const entry of entries) {
      const sysQty = stockMap.get(entry.productId) ?? 0;
      if (entry.countedQty !== sysQty && !entry.reason.trim()) {
        const prod = products.find((p) => p.id === entry.productId);
        setError(`Enter a reason for the difference on ${prod?.name ?? 'selected product'}.`);
        return;
      }
    }

    setSaving(true);
    try {
      await recordPhysicalStockCount({
        countDate,
        notes,
        entries,
      });
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save stock count.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[94vh] w-full sm:max-w-2xl flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Physical Stock Count
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Saves differences as new adjustment entries with explanations
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close stock count modal"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {products.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
            Add products before performing a physical stock count.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Count Date (EAT)
                </label>
                <input
                  type="date"
                  required
                  value={countDate}
                  onChange={(e) => setCountDate(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Count Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Monthly shelf check"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-xs pt-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Products ({summary.selectedCount} selected)
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => toggleAll(true)}
                  className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => toggleAll(false)}
                  className="font-semibold text-slate-500 dark:text-slate-400 hover:underline"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              {products.map((product) => {
                const r = rows[product.id];
                if (!r) return null;
                const systemQty = stockMap.get(product.id) ?? 0;
                const countedInt = parseWholeInt(r.countedQty, 0);
                const diff = countedInt - systemQty;

                return (
                  <div
                    key={product.id}
                    className={`rounded-xl border p-3.5 space-y-2.5 transition ${
                      !r.selected
                        ? 'border-slate-200/60 dark:border-slate-800/60 opacity-60 bg-slate-50/50 dark:bg-[#0B1528]/40'
                        : diff < 0
                          ? 'border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/15'
                          : diff > 0
                            ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/15'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1528]/70'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={r.selected}
                          onChange={(e) =>
                            setRows((prev) => ({
                              ...prev,
                              [product.id]: { ...r, selected: e.target.checked },
                            }))
                          }
                          className="h-4 w-4 rounded accent-emerald-600"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {product.name}
                          </div>
                          <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {product.sku} · System Qty: {systemQty}
                          </div>
                        </div>
                      </label>

                      {r.selected && (
                        <div className="flex items-center gap-3">
                          <div className="w-24">
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                              Counted
                            </label>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              step={1}
                              value={r.countedQty}
                              onChange={(e) =>
                                setRows((prev) => ({
                                  ...prev,
                                  [product.id]: {
                                    ...r,
                                    countedQty: e.target.value.replace(/[^0-9]/g, ''),
                                  },
                                }))
                              }
                              className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-2.5 py-1 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                            />
                          </div>

                          <div className="w-24 text-right font-mono tabular-nums text-xs font-semibold">
                            {diff === 0 ? (
                              <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                                <Check className="h-3.5 w-3.5" /> Match
                              </span>
                            ) : diff < 0 ? (
                              <span className="text-red-600 dark:text-red-400">
                                Shortage {diff}
                              </span>
                            ) : (
                              <span className="text-emerald-700 dark:text-emerald-400">
                                Surplus +{diff}
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {r.selected && diff !== 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 border-t border-slate-200/70 dark:border-slate-800 pt-2.5">
                        {diff < 0 && (
                          <select
                            value={r.adjustmentType}
                            onChange={(e) =>
                              setRows((prev) => ({
                                ...prev,
                                [product.id]: {
                                  ...r,
                                  adjustmentType: e.target.value as AdjustmentType,
                                },
                              }))
                            }
                            aria-label={`Shortage type for ${product.name}`}
                            className="min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none"
                          >
                            <option value="Other">Shortage (Other)</option>
                            <option value="Damaged">Damaged (Loss)</option>
                            <option value="Lost">Lost (Loss)</option>
                          </select>
                        )}
                        <input
                          type="text"
                          required
                          value={r.reason}
                          onChange={(e) =>
                            setRows((prev) => ({
                              ...prev,
                              [product.id]: { ...r, reason: e.target.value },
                            }))
                          }
                          placeholder={
                            diff < 0
                              ? 'Explain shortage (required)...'
                              : 'Explain surplus (required)...'
                          }
                          className={`${
                            diff < 0 ? 'sm:col-span-2' : 'sm:col-span-3'
                          } min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none`}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="rounded-xl bg-[#0B1528] dark:bg-[#070E1B] p-4 text-white text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-semibold">
                <ClipboardCheck className="h-4 w-4 text-emerald-400" />
                Count Summary
              </span>
              <span className="font-mono tabular-nums text-slate-200">
                {summary.matches} matched · {summary.shortages} shortages · {summary.surpluses}{' '}
                surpluses
              </span>
            </div>

            <div className="flex items-center gap-3 pb-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 min-h-[46px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || summary.selectedCount === 0}
                className="flex-1 min-h-[46px] rounded-xl bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {saving ? 'Saving Count...' : 'Save Stock Count'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
