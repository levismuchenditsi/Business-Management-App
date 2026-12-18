import React from 'react';
import {
  BookOpen,
  Calculator,
  ClipboardCheck,
  ClipboardList,
  PackagePlus,
  ReceiptText,
  RotateCcw,
  ShoppingBag,
  SlidersHorizontal,
  Truck,
  X,
} from 'lucide-react';

interface QuickAddSheetProps {
  open: boolean;
  onClose: () => void;
  onAddSale: () => void;
  onAddStockPurchase: () => void;
  onAddProduct: () => void;
  onAddExpense: () => void;
  onOpenCustomerReturn: () => void;
  onOpenStockAdjustment: () => void;
  onOpenPhysicalCount: () => void;
  onOpenCalculator: () => void;
  onOpenLedger: () => void;
  onOpenOrders?: () => void;
}

export const QuickAddSheet: React.FC<QuickAddSheetProps> = ({
  open,
  onClose,
  onAddSale,
  onAddStockPurchase,
  onAddProduct,
  onAddExpense,
  onOpenCustomerReturn,
  onOpenStockAdjustment,
  onOpenPhysicalCount,
  onOpenCalculator,
  onOpenLedger,
  onOpenOrders,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 pb-8 sm:pb-5 shadow-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Quick Actions
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Record a sale, expense, purchase, return, or stock count
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick actions"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onAddSale();
            }}
            className="flex w-full min-h-[56px] items-center gap-3.5 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-4 py-3 text-left text-white transition hover:opacity-95 active:scale-[0.99]"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/15">
              <ShoppingBag className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">Record Sale</div>
              <div className="text-xs text-slate-300 dark:text-emerald-100">
                Multi-product checkout with FIFO stock deduction
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onAddExpense();
            }}
            className="flex w-full min-h-[56px] items-center gap-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0B1528] px-4 py-3 text-left transition hover:bg-slate-100 dark:hover:bg-slate-800/80 active:scale-[0.99]"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-600/10 text-red-600 dark:text-red-400">
              <ReceiptText className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                Record Expense / Other Entry
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Operating costs, other income, or receipt photo
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onAddStockPurchase();
            }}
            className="flex w-full min-h-[56px] items-center gap-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0B1528] px-4 py-3 text-left transition hover:bg-slate-100 dark:hover:bg-slate-800/80 active:scale-[0.99]"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-600/10 text-emerald-700 dark:text-emerald-400">
              <Truck className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                Record Stock Purchase
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Create FIFO batch with shipping &amp; other costs
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onAddProduct();
            }}
            className="flex w-full min-h-[56px] items-center gap-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0B1528] px-4 py-3 text-left transition hover:bg-slate-100 dark:hover:bg-slate-800/80 active:scale-[0.99]"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
              <PackagePlus className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                Add Product
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Set SKU, min-stock alert &amp; target markup %
              </div>
            </div>
          </button>

          <div className="grid grid-cols-3 gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCustomerReturn();
              }}
              className="flex min-h-[56px] flex-col justify-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1528]/60 px-3 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
            >
              <RotateCcw className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                Return
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenStockAdjustment();
              }}
              className="flex min-h-[56px] flex-col justify-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1528]/60 px-3 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
            >
              <SlidersHorizontal className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                Adjust Stock
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPhysicalCount();
              }}
              className="flex min-h-[56px] flex-col justify-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1528]/60 px-3 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
            >
              <ClipboardCheck className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                Stock Count
              </div>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCalculator();
              }}
              className="flex min-h-[52px] items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1528]/60 px-3 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
            >
              <Calculator className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                  Pricing
                </div>
                <div className="text-[10px] text-slate-400 truncate">Calculator</div>
              </div>
            </button>

            {onOpenOrders && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOrders();
                }}
                className="flex min-h-[52px] items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1528]/60 px-3 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
              >
                <ClipboardList className="h-4 w-4 shrink-0 text-sky-700 dark:text-sky-400" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                    Orders
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">In transit</div>
                </div>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLedger();
              }}
              className="flex min-h-[52px] items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1528]/60 px-3 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
            >
              <BookOpen className="h-4 w-4 shrink-0 text-[#0B1528] dark:text-emerald-400" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                  Ledger
                </div>
                <div className="text-[10px] text-slate-400 truncate">Audit log</div>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
