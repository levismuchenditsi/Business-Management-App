import React, { useMemo, useState } from 'react';
import {
  Calculator,
  Edit3,
  Package,
  Plus,
  Search,
  Trash2,
  Truck,
} from 'lucide-react';
import type { InventoryBatch, Product } from '../types/business';
import { deleteProduct } from '../db/database';
import { getPurchaseSourceLabel } from '../utils/accounting';
import { computeSuggestedPrice, formatKsh } from '../utils/money';

interface ProductsViewProps {
  products: Product[];
  batches: InventoryBatch[];
  onAddProduct: () => void;
  onEditProduct: (product: Product) => void;
  onRestockProduct: (productId: string) => void;
  onCalculateProduct: (productId: string) => void;
}

export const ProductsView: React.FC<ProductsViewProps> = ({
  products,
  batches,
  onAddProduct,
  onEditProduct,
  onRestockProduct,
  onCalculateProduct,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmDeleteProduct, setConfirmDeleteProduct] = useState<Product | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category) set.add(p.category);
    }
    return ['All', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [products]);

  const productMetrics = useMemo(() => {
    const map = new Map<
      string,
      { stock: number; activeBatchCount: number; fifoLandedCost: number | null }
    >();

    const sortedBatches = [...batches].sort((a, b) =>
      a.purchaseDate !== b.purchaseDate
        ? a.purchaseDate.localeCompare(b.purchaseDate)
        : a.createdAt.localeCompare(b.createdAt)
    );

    for (const b of sortedBatches) {
      if (b.remainingQty <= 0) continue;
      const existing = map.get(b.productId) ?? {
        stock: 0,
        activeBatchCount: 0,
        fifoLandedCost: null,
      };
      existing.stock += b.remainingQty;
      existing.activeBatchCount += 1;
      if (existing.fifoLandedCost === null) {
        existing.fifoLandedCost = b.landedCostPerUnit;
      }
      map.set(b.productId, existing);
    }

    return map;
  }, [batches]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products
      .filter((p) => {
        if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.supplier.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [products, searchQuery, selectedCategory]);

  const handleConfirmDelete = async () => {
    if (!confirmDeleteProduct) return;
    const res = await deleteProduct(confirmDeleteProduct.id);
    setConfirmDeleteProduct(null);
    if (!res.ok && res.reason) {
      setFeedback(res.reason);
    } else {
      setFeedback(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Products</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {products.length} catalog item{products.length === 1 ? '' : 's'} · FIFO pricing
          </p>
        </div>

        <button
          type="button"
          onClick={onAddProduct}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:opacity-95 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Add Product</span>
        </button>
      </div>

      {feedback && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs font-medium text-amber-800 dark:text-amber-300">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-semibold underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Search & Category Tabs */}
      {products.length > 0 && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, SKU, category, or supplier..."
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] pl-10 pr-4 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          {categories.length > 2 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                    selectedCategory === cat
                      ? 'bg-[#0B1528] text-white dark:bg-emerald-600'
                      : 'bg-white dark:bg-[#111E36] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Product Grid / List */}
      {products.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-8 text-center space-y-3">
          <Package className="mx-auto h-8 w-8 text-slate-400" />
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            No products added yet
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            Create your first product with SKU, minimum stock alert, and target markup % (default
            100%).
          </p>
          <button
            type="button"
            onClick={onAddProduct}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white"
          >
            <Plus className="h-4 w-4" />
            <span>Add Product</span>
          </button>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          No products match "{searchQuery}".
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredProducts.map((product) => {
            const metrics = productMetrics.get(product.id) ?? {
              stock: 0,
              activeBatchCount: 0,
              fifoLandedCost: null,
            };
            const isOutOfStock = metrics.stock === 0;
            const isLowStock = !isOutOfStock && metrics.stock <= product.minStockAlert;
            const suggestedPrice =
              metrics.fifoLandedCost !== null
                ? computeSuggestedPrice(metrics.fifoLandedCost, product.targetMarkupPct)
                : null;
            const hasStoredPrice =
              typeof product.sellingPrice === 'number' && product.sellingPrice > 0;
            const belowCost =
              hasStoredPrice &&
              metrics.fifoLandedCost !== null &&
              product.sellingPrice! < metrics.fifoLandedCost;

            return (
              <article
                key={product.id}
                className={`flex flex-col justify-between rounded-2xl border p-4 space-y-3.5 ${
                  isOutOfStock
                    ? 'border-red-300 dark:border-red-900/70 bg-red-50/40 dark:bg-red-950/15'
                    : isLowStock
                      ? 'border-amber-300 dark:border-amber-900/70 bg-amber-50/40 dark:bg-amber-950/15'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36]'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528]">
                    {product.imageDataUrl ? (
                      <img
                        src={product.imageDataUrl}
                        alt={product.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="text-base font-bold text-[#0B1528] dark:text-emerald-400">
                        {product.name.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                        {product.name}
                      </h2>
                      <span
                        className={`font-mono tabular-nums text-xs font-semibold shrink-0 ${
                          isOutOfStock
                            ? 'text-red-600 dark:text-red-400'
                            : isLowStock
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {isOutOfStock
                          ? 'Out of stock'
                          : isLowStock
                            ? `${metrics.stock} · Low`
                            : `${metrics.stock} in stock`}
                      </span>
                    </div>

                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                      <span className="font-mono">{product.sku}</span> · {product.category} ·{' '}
                      {getPurchaseSourceLabel(product.defaultSourceType ?? 'local')}
                      {product.supplier ? ` · ${product.supplier}` : ''}
                    </div>

                    {product.description && (
                      <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        {product.description}
                      </p>
                    )}
                  </div>
                </div>

                {/* Pricing & Stock Summary Strip */}
                <div className="grid grid-cols-3 gap-2 border-t border-slate-100 dark:border-slate-800 pt-3 text-xs">
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      FIFO Landed
                    </div>
                    <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                      {metrics.fifoLandedCost !== null
                        ? formatKsh(metrics.fifoLandedCost)
                        : 'No stock'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {hasStoredPrice
                        ? 'Selling Price'
                        : `Markup (${product.targetMarkupPct}%)`}
                    </div>
                    <div
                      className={`mt-0.5 font-mono tabular-nums font-semibold ${
                        belowCost
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {hasStoredPrice
                        ? formatKsh(product.sellingPrice!)
                        : suggestedPrice !== null
                          ? formatKsh(suggestedPrice)
                          : '—'}
                    </div>
                    {hasStoredPrice &&
                      suggestedPrice !== null &&
                      product.sellingPrice !== suggestedPrice && (
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          Target {formatKsh(suggestedPrice)}
                        </div>
                      )}
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Min Alert
                    </div>
                    <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                      {product.minStockAlert} units
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onRestockProduct(product.id)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0B1528] dark:bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-95 whitespace-nowrap"
                    >
                      <Truck className="h-3.5 w-3.5" />
                      <span>Buy Stock</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onCalculateProduct(product.id)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
                    >
                      <Calculator className="h-3.5 w-3.5" />
                      <span>Price</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onEditProduct(product)}
                      aria-label={`Edit ${product.name}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteProduct(product)}
                      aria-label={`Delete ${product.name}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {confirmDeleteProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm product deletion"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 shadow-xl space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Delete Product?
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Are you sure you want to delete{' '}
                <strong className="text-slate-900 dark:text-white">
                  {confirmDeleteProduct.name}
                </strong>{' '}
                (<span className="font-mono">{confirmDeleteProduct.sku}</span>)? Products with
                recorded batches, sales, or adjustments are protected and cannot be deleted.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteProduct(null)}
                className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="min-h-[40px] rounded-xl bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-700"
              >
                Delete Product
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
