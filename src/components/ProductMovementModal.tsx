import React, { useMemo } from 'react';
import { X } from 'lucide-react';
import type {
  CustomerReturn,
  ProductReconciliationRow,
  Sale,
  SaleReversal,
  StockAdjustment,
  StockPurchase,
} from '../types/business';
import { buildProductMovementHistory } from '../utils/reconciliation';
import { formatNairobiDate } from '../utils/format';
import { formatKsh } from '../utils/money';

interface ProductMovementModalProps {
  row: ProductReconciliationRow | null;
  purchases: StockPurchase[];
  sales: Sale[];
  saleReversals: SaleReversal[];
  customerReturns: CustomerReturn[];
  stockAdjustments: StockAdjustment[];
  onClose: () => void;
}

export const ProductMovementModal: React.FC<ProductMovementModalProps> = ({
  row,
  purchases,
  sales,
  saleReversals,
  customerReturns,
  stockAdjustments,
  onClose,
}) => {
  const movements = useMemo(() => {
    if (!row) return [];
    return buildProductMovementHistory(
      row.product.id,
      purchases,
      sales,
      saleReversals,
      customerReturns,
      stockAdjustments
    );
  }, [row, purchases, sales, saleReversals, customerReturns, stockAdjustments]);

  if (!row) return null;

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
            <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {row.product.sku} · Stock Movement History
            </div>
            <h2 className="mt-0.5 text-lg font-semibold text-slate-900 dark:text-white">
              {row.product.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close movement history"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Reconciliation Summary */}
          <div className="rounded-xl bg-[#0B1528] dark:bg-[#070E1B] p-4 text-white text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-slate-300">Current Reconciled Stock</span>
              <span className="font-mono tabular-nums text-base font-bold text-emerald-400">
                {row.reconciledStock} units ({formatKsh(row.stockValueAtCost)})
              </span>
            </div>
            <div className="font-mono tabular-nums text-[11px] text-slate-300 border-t border-white/10 pt-2 space-y-1">
              <div>
                Open {row.openingQty} + Purch {row.purchasedQty} − Net Sold {row.netSoldQty} −
                Dmg/Lost {row.damagedLostQty}{' '}
                {row.otherAdjustmentNetQty >= 0
                  ? `+ Other ${row.otherAdjustmentNetQty}`
                  : `− Other ${Math.abs(row.otherAdjustmentNetQty)}`}{' '}
                = {row.reconciledStock}
              </div>
              <div className="text-slate-400">
                Net sold {row.netSoldQty} (sold {row.grossSoldQty} - returned {row.returnedQty})
              </div>
            </div>
          </div>

          {movements.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
              No stock movements recorded for this product yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
              {movements.map((m) => (
                <div
                  key={m.id}
                  className="flex items-start justify-between gap-3 px-4 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {m.type}{' '}
                      <span className="font-mono font-normal text-slate-500 dark:text-slate-400">
                        · {m.reference}
                      </span>
                    </div>
                    <div className="mt-0.5 text-slate-500 dark:text-slate-400">
                      {formatNairobiDate(m.date)}
                      {m.note ? ` · ${m.note}` : ''}
                    </div>
                  </div>

                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div
                      className={`text-sm font-bold ${
                        m.quantityDelta > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Bal {m.runningBalance}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
