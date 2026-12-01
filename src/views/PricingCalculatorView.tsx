import React, { useEffect, useMemo, useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import type { InventoryBatch, Product } from '../types/business';
import { saveProduct, updateProductSellingPrice } from '../db/database';
import { formatNairobiDate } from '../utils/format';
import {
  computeActualMarkupPct,
  computeLandedCostPerUnit,
  computeMarginPct,
  computeProfitPerUnit,
  computeSuggestedPrice,
  formatKsh,
  MARKUP_PRESETS,
  parseWholeInt,
  parseWholeKsh,
} from '../utils/money';

interface PricingCalculatorViewProps {
  products: Product[];
  batches: InventoryBatch[];
  initialProductId?: string | null;
}

export const PricingCalculatorView: React.FC<PricingCalculatorViewProps> = ({
  products,
  batches,
  initialProductId,
}) => {
  const [selectedProductId, setSelectedProductId] = useState<string>(initialProductId ?? '');
  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [unitPurchaseCost, setUnitPurchaseCost] = useState('1000');
  const [shippingPerUnit, setShippingPerUnit] = useState('200');
  const [otherPerUnit, setOtherPerUnit] = useState('100');
  const [markupPct, setMarkupPct] = useState('100');
  const [isCustomMarkup, setIsCustomMarkup] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) ?? null,
    [products, selectedProductId]
  );

  const productBatches = useMemo(() => {
    if (!selectedProductId) return [];
    return [...batches]
      .filter((b) => b.productId === selectedProductId)
      .sort((a, b) =>
        a.purchaseDate !== b.purchaseDate
          ? a.purchaseDate.localeCompare(b.purchaseDate)
          : a.createdAt.localeCompare(b.createdAt)
      );
  }, [batches, selectedProductId]);

  // Apply initialProductId when navigated from a product card
  useEffect(() => {
    if (initialProductId) {
      setSelectedProductId(initialProductId);
    }
  }, [initialProductId]);

  // Auto-populate from selected product + oldest active FIFO batch
  useEffect(() => {
    if (!selectedProduct) return;
    const activeBatch =
      productBatches.find((b) => b.remainingQty > 0) ?? productBatches[0] ?? null;
    setSelectedBatchId(activeBatch?.id ?? '');
    if (activeBatch) {
      setUnitPurchaseCost(String(activeBatch.unitPurchaseCost));
      setShippingPerUnit(String(activeBatch.allocatedShippingPerUnit));
      setOtherPerUnit(String(activeBatch.allocatedOtherPerUnit));
    }
    setMarkupPct(String(selectedProduct.targetMarkupPct));
    setIsCustomMarkup(
      !MARKUP_PRESETS.includes(
        selectedProduct.targetMarkupPct as (typeof MARKUP_PRESETS)[number]
      )
    );
    setSavedNotice(null);
  }, [selectedProduct, productBatches]);

  const handleBatchSelect = (batchId: string) => {
    setSelectedBatchId(batchId);
    const b = productBatches.find((item) => item.id === batchId);
    if (!b) return;
    setUnitPurchaseCost(String(b.unitPurchaseCost));
    setShippingPerUnit(String(b.allocatedShippingPerUnit));
    setOtherPerUnit(String(b.allocatedOtherPerUnit));
  };

  const resetSample = () => {
    setSelectedProductId('');
    setSelectedBatchId('');
    setUnitPurchaseCost('1000');
    setShippingPerUnit('200');
    setOtherPerUnit('100');
    setMarkupPct('100');
    setIsCustomMarkup(false);
    setSavedNotice(null);
  };

  const purchaseInt = parseWholeKsh(unitPurchaseCost);
  const shipInt = parseWholeKsh(shippingPerUnit);
  const otherInt = parseWholeKsh(otherPerUnit);
  const markupInt = parseWholeInt(markupPct, 0);

  const landedCost = computeLandedCostPerUnit(purchaseInt, shipInt, otherInt);
  const suggestedPrice = computeSuggestedPrice(landedCost, markupInt);
  const profitPerUnit = computeProfitPerUnit(suggestedPrice, landedCost);
  const actualMarkup = computeActualMarkupPct(suggestedPrice, landedCost);
  const grossMargin = computeMarginPct(suggestedPrice, landedCost);

  const handleApplyMarkupToProduct = async () => {
    if (!selectedProduct) return;
    await saveProduct({
      id: selectedProduct.id,
      name: selectedProduct.name,
      sku: selectedProduct.sku,
      category: selectedProduct.category,
      supplier: selectedProduct.supplier,
      description: selectedProduct.description,
      imageDataUrl: selectedProduct.imageDataUrl,
      minStockAlert: selectedProduct.minStockAlert,
      targetMarkupPct: markupInt,
      sellingPrice: selectedProduct.sellingPrice,
    });
    setSavedNotice(`Saved ${markupInt}% target markup to ${selectedProduct.name}.`);
  };

  const handleApplySellingPriceToProduct = async () => {
    if (!selectedProduct) return;
    await updateProductSellingPrice(selectedProduct.id, suggestedPrice);
    setSavedNotice(
      `Updated selling price for ${selectedProduct.name} to ${formatKsh(suggestedPrice)}.`
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Pricing Calculator
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Integer KSh landed cost, suggested price, profit &amp; markup vs margin
          </p>
        </div>

        <button
          type="button"
          onClick={resetSample}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Inputs */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-4">
          {products.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Load from Product (Optional)
                </label>
                <select
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                >
                  <option value="">Custom calculation</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku})
                    </option>
                  ))}
                </select>
              </div>

              {productBatches.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    FIFO Batch
                  </label>
                  <select
                    value={selectedBatchId}
                    onChange={(e) => handleBatchSelect(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                  >
                    {productBatches.map((b, idx) => (
                      <option key={b.id} value={b.id}>
                        Batch #{idx + 1} · {formatNairobiDate(b.purchaseDate)} ({b.remainingQty}{' '}
                        left)
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Purchase Cost / Unit (KSh)
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={unitPurchaseCost}
                onChange={(e) => setUnitPurchaseCost(e.target.value.replace(/[^0-9]/g, ''))}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Allocated Shipping / Unit
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={shippingPerUnit}
                onChange={(e) => setShippingPerUnit(e.target.value.replace(/[^0-9]/g, ''))}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Other Costs / Unit
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={otherPerUnit}
                onChange={(e) => setOtherPerUnit(e.target.value.replace(/[^0-9]/g, ''))}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          {/* Markup Presets */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Target Markup %
              </label>
              <span className="font-mono tabular-nums text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {markupInt}%
              </span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {MARKUP_PRESETS.map((preset) => {
                const active = !isCustomMarkup && markupInt === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setIsCustomMarkup(false);
                      setMarkupPct(String(preset));
                    }}
                    className={`min-h-[44px] rounded-xl border font-mono tabular-nums text-xs font-semibold transition whitespace-nowrap ${
                      active
                        ? 'border-[#0B1528] bg-[#0B1528] text-white dark:border-emerald-500 dark:bg-emerald-600'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {preset}%
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setIsCustomMarkup(true)}
                className={`min-h-[44px] rounded-xl border text-xs font-semibold transition whitespace-nowrap ${
                  isCustomMarkup
                    ? 'border-[#0B1528] bg-[#0B1528] text-white dark:border-emerald-500 dark:bg-emerald-600'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Custom
              </button>
            </div>

            {isCustomMarkup && (
              <div className="mt-2.5 flex items-center gap-2">
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={markupPct}
                  onChange={(e) => setMarkupPct(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="Enter custom markup %"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
                <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">%</span>
              </div>
            )}
          </div>

          {selectedProduct && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 pt-3">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Selected:{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {selectedProduct.name}
                </strong>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleApplyMarkupToProduct()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition whitespace-nowrap"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Save {markupInt}% to Product</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleApplySellingPriceToProduct()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
                >
                  <span>Set Selling Price ({formatKsh(suggestedPrice)})</span>
                </button>
              </div>
            </div>
          )}

          {savedNotice && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
              {savedNotice}
            </div>
          )}
        </section>

        {/* Right Results */}
        <section className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl bg-[#0B1528] dark:bg-[#111E36] border border-slate-800/50 p-5 text-white space-y-4">
            <div className="flex items-baseline justify-between gap-2 border-b border-white/10 pb-3">
              <div>
                <div className="text-xs text-slate-300">Landed Cost / Unit</div>
                <div className="mt-1 font-mono tabular-nums text-2xl font-bold">
                  {formatKsh(landedCost)}
                </div>
              </div>
              <div className="text-right font-mono tabular-nums text-xs text-slate-300">
                {formatKsh(purchaseInt)} + {formatKsh(shipInt)} + {formatKsh(otherInt)}
              </div>
            </div>

            <div className="flex items-baseline justify-between gap-2 border-b border-white/10 pb-3">
              <div>
                <div className="text-xs text-slate-300">
                  Suggested Selling Price ({markupInt}% markup)
                </div>
                <div className="mt-1 font-mono tabular-nums text-3xl font-bold text-emerald-400">
                  {formatKsh(suggestedPrice)}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-300">Profit / Unit</span>
              <span className="font-mono tabular-nums font-bold text-white">
                {formatKsh(profitPerUnit)}
              </span>
            </div>
          </div>

          {/* Markup vs Margin Educational Comparison */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Markup vs. Margin (Clear Comparison)
            </h2>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1528] p-3.5">
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Markup %
                </div>
                <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
                  {actualMarkup}%
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Profit ÷ Landed Cost
                  <br />
                  <span className="font-mono tabular-nums">
                    ({formatKsh(profitPerUnit)} ÷ {formatKsh(landedCost)})
                  </span>
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1528] p-3.5">
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Gross Margin %
                </div>
                <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                  {grossMargin}%
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Profit ÷ Selling Price
                  <br />
                  <span className="font-mono tabular-nums">
                    ({formatKsh(profitPerUnit)} ÷ {formatKsh(suggestedPrice)})
                  </span>
                </p>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              A 100% markup doubles your landed cost (e.g. {formatKsh(1300)} to {formatKsh(2600)}),
              which equals a 50% gross margin on the final selling price.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
};
