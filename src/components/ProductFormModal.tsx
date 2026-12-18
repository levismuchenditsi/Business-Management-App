import React, { useEffect, useMemo, useState } from 'react';
import { ImagePlus, Trash2, X } from 'lucide-react';
import type { InventoryBatch, Product, PurchaseSourceType } from '../types/business';
import { saveProduct } from '../db/database';
import { sortBatchesFifo } from '../utils/fifo';
import { compressImageToDataUrl } from '../utils/format';
import {
  computeSuggestedPrice,
  formatKsh,
  MARKUP_PRESETS,
  parseWholeInt,
  parseWholeKsh,
} from '../utils/money';

interface ProductFormModalProps {
  open: boolean;
  productToEdit?: Product | null;
  batches?: InventoryBatch[];
  defaultMarkupPct?: number;
  onClose: () => void;
  onSaved?: (product: Product) => void;
}

export const ProductFormModal: React.FC<ProductFormModalProps> = ({
  open,
  productToEdit,
  batches = [],
  defaultMarkupPct = 100,
  onClose,
  onSaved,
}) => {
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState('');
  const [supplier, setSupplier] = useState('');
  const [description, setDescription] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | undefined>(undefined);
  const [minStockAlert, setMinStockAlert] = useState('5');
  const [targetMarkupPct, setTargetMarkupPct] = useState(String(defaultMarkupPct));
  const [sellingPrice, setSellingPrice] = useState('');
  const [defaultSourceType, setDefaultSourceType] = useState<PurchaseSourceType>('local');
  const [isCustomMarkup, setIsCustomMarkup] = useState(false);
  const [skuManuallyEdited, setSkuManuallyEdited] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (productToEdit) {
      setName(productToEdit.name);
      setSku(productToEdit.sku);
      setCategory(productToEdit.category);
      setSupplier(productToEdit.supplier);
      setDescription(productToEdit.description);
      setImageDataUrl(productToEdit.imageDataUrl);
      setMinStockAlert(String(productToEdit.minStockAlert));
      setTargetMarkupPct(String(productToEdit.targetMarkupPct));
      setSellingPrice(
        typeof productToEdit.sellingPrice === 'number' && productToEdit.sellingPrice > 0
          ? String(productToEdit.sellingPrice)
          : ''
      );
      setDefaultSourceType(productToEdit.defaultSourceType ?? 'local');
      setIsCustomMarkup(
        !MARKUP_PRESETS.includes(
          productToEdit.targetMarkupPct as (typeof MARKUP_PRESETS)[number]
        )
      );
      setSkuManuallyEdited(true);
    } else {
      setName('');
      setSku('');
      setCategory('');
      setSupplier('');
      setDescription('');
      setImageDataUrl(undefined);
      setMinStockAlert('5');
      setTargetMarkupPct(String(defaultMarkupPct));
      setSellingPrice('');
      setDefaultSourceType('local');
      setIsCustomMarkup(
        !MARKUP_PRESETS.includes(defaultMarkupPct as (typeof MARKUP_PRESETS)[number])
      );
      setSkuManuallyEdited(false);
    }
  }, [open, productToEdit, defaultMarkupPct]);

  const currentMarkupInt = parseWholeInt(targetMarkupPct, 0);

  const referenceBatchCost = useMemo(() => {
    if (!productToEdit) return null;
    const productBatches = sortBatchesFifo(
      batches.filter((b) => b.productId === productToEdit.id)
    );
    const active = productBatches.find((b) => b.remainingQty > 0);
    const ref = active ?? productBatches[productBatches.length - 1];
    return ref ? ref.landedCostPerUnit : null;
  }, [batches, productToEdit]);

  const suggestedPriceFromBatch =
    referenceBatchCost !== null
      ? computeSuggestedPrice(referenceBatchCost, currentMarkupInt)
      : null;

  if (!open) return null;

  const handleNameChange = (val: string) => {
    setName(val);
    if (!skuManuallyEdited && !productToEdit) {
      const generated = val
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 14);
      setSku(generated);
    }
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 480);
      setImageDataUrl(dataUrl);
      setError(null);
    } catch {
      setError('Could not process that image. Please choose a valid JPG, PNG, or WebP file.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Product name is required.');
      return;
    }
    if (!sku.trim()) {
      setError('SKU is required.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const trimmedSellingPrice = sellingPrice.trim();
      const parsedSellingPrice =
        trimmedSellingPrice !== '' && parseWholeKsh(trimmedSellingPrice) > 0
          ? parseWholeKsh(trimmedSellingPrice)
          : undefined;

      const saved = await saveProduct({
        id: productToEdit?.id,
        name,
        sku,
        category,
        supplier,
        description,
        imageDataUrl,
        minStockAlert: parseWholeInt(minStockAlert, 0),
        targetMarkupPct: parseWholeInt(targetMarkupPct, 0),
        sellingPrice: parsedSellingPrice,
        defaultSourceType,
      });
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save product.');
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
        className="flex max-h-[92vh] w-full sm:max-w-lg flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            {productToEdit ? 'Edit Product' : 'Add Product'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product modal"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {error && (
            <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Optional Image Picker */}
          <div className="flex items-center gap-4">
            <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528]">
              {imageDataUrl ? (
                <img
                  src={imageDataUrl}
                  alt={name || 'Product preview'}
                  className="h-full w-full object-cover"
                />
              ) : (
                <ImagePlus className="h-6 w-6 text-slate-400" />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition">
                <span>{imageDataUrl ? 'Change Photo' : 'Add Photo (Optional)'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleImagePick(e)}
                  className="sr-only"
                />
              </label>
              {imageDataUrl && (
                <button
                  type="button"
                  onClick={() => setImageDataUrl(undefined)}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-xl px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Remove</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Product Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g. Maasai Leather Tote"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                SKU *
              </label>
              <input
                type="text"
                required
                value={sku}
                onChange={(e) => {
                  setSkuManuallyEdited(true);
                  setSku(e.target.value.toUpperCase());
                }}
                placeholder="e.g. MLT-001"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2.5 font-mono text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Category
              </label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Bags & Accessories"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Default Supplier
              </label>
              <input
                type="text"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                placeholder="e.g. Kariokor Crafts Ltd"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Default Purchase Source
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'local', label: 'Local (KSh)' },
                  { id: 'import_sea', label: 'Import — Sea' },
                  { id: 'import_air', label: 'Import — Air' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDefaultSourceType(opt.id)}
                  className={`min-h-[42px] rounded-xl border px-2 text-xs font-semibold transition whitespace-nowrap ${
                    defaultSourceType === opt.id
                      ? 'border-[#0B1528] bg-[#0B1528] text-white dark:border-emerald-500 dark:bg-emerald-600'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Defaults new purchases for this product. Changing it never affects past batches, sales, or costs.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Min-Stock Alert (Units)
            </label>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={minStockAlert}
              onChange={(e) => setMinStockAlert(e.target.value.replace(/[^0-9]/g, ''))}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2.5 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
            />
          </div>

          {/* Target Markup % */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Target Markup %
              </label>
              <span className="font-mono tabular-nums text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {currentMarkupInt}%
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {MARKUP_PRESETS.map((preset) => {
                const active = !isCustomMarkup && currentMarkupInt === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setIsCustomMarkup(false);
                      setTargetMarkupPct(String(preset));
                    }}
                    className={`min-h-[42px] rounded-xl border font-mono tabular-nums text-xs font-semibold transition whitespace-nowrap ${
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
                className={`min-h-[42px] rounded-xl border text-xs font-semibold transition whitespace-nowrap ${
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
                  value={targetMarkupPct}
                  onChange={(e) => setTargetMarkupPct(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="Enter custom markup %"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2.5 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
                <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">%</span>
              </div>
            )}
          </div>

          {/* Selling Price (KSh) */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Selling Price (Whole KSh, Optional)
              </label>
              {suggestedPriceFromBatch !== null && (
                <button
                  type="button"
                  onClick={() => setSellingPrice(String(suggestedPriceFromBatch))}
                  className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  Use suggested ({formatKsh(suggestedPriceFromBatch)})
                </button>
              )}
            </div>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={sellingPrice}
              onChange={(e) => setSellingPrice(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder={
                suggestedPriceFromBatch !== null
                  ? `Auto (${formatKsh(suggestedPriceFromBatch)}) if blank`
                  : 'Auto from stock batch + markup if blank'
              }
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2.5 font-mono tabular-nums text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Stored on the product (not per batch) and still editable on each sale line.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional notes on size, color, or packaging"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-3 pt-2 pb-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[46px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[46px] rounded-xl bg-[#0B1528] dark:bg-emerald-600 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-50"
            >
              {saving ? 'Saving...' : productToEdit ? 'Save Changes' : 'Save Product'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
