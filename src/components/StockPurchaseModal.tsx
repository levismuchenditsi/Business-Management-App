import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type {
  AllocationMethod,
  AppSettings,
  PaymentStatus,
  Product,
  PurchaseOrderStatus,
  PurchaseSourceType,
  SalePaymentMethod,
  StockPurchase,
} from '../types/business';
import { recordStockPurchase } from '../db/database';
import { getPurchaseSourceType } from '../utils/accounting';
import { getNairobiTodayDate } from '../utils/format';
import {
  allocatePurchaseCosts,
  computeSuggestedPrice,
  formatKsh,
  parseWholeInt,
  parseWholeKsh,
} from '../utils/money';
import { addDaysYmd } from '../utils/performance';

interface StockPurchaseModalProps {
  open: boolean;
  products: Product[];
  purchases?: StockPurchase[];
  settings?: AppSettings;
  preselectedProductId?: string | null;
  onClose: () => void;
  onOpenAddProduct: () => void;
  onSaved?: () => void;
}

interface DraftLine {
  key: string;
  productId: string;
  quantity: string;
  unitPurchaseCost: string;
  manualShipping: string;
  manualOther: string;
}

export const StockPurchaseModal: React.FC<StockPurchaseModalProps> = ({
  open,
  products,
  purchases = [],
  settings,
  preselectedProductId,
  onClose,
  onOpenAddProduct,
  onSaved,
}) => {
  const seaLeadDays = Math.max(1, settings?.importSeaLeadDays ?? 45);
  const airLeadDays = Math.max(1, settings?.importAirLeadDays ?? 14);

  const [sourceType, setSourceType] = useState<PurchaseSourceType>('local');
  const [orderStatus, setOrderStatus] = useState<PurchaseOrderStatus>('received');
  const [sourceManuallySelected, setSourceManuallySelected] = useState(false);

  const [purchaseDate, setPurchaseDate] = useState(getNairobiTodayDate());
  const [expectedArrivalDate, setExpectedArrivalDate] = useState('');
  const [expectedManuallyEdited, setExpectedManuallyEdited] = useState(false);
  const [arrivalDate, setArrivalDate] = useState(getNairobiTodayDate());

  const [supplierName, setSupplierName] = useState('');
  const [supplierReference, setSupplierReference] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('paid');
  const [amountPaidNow, setAmountPaidNow] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<SalePaymentMethod>('M-Pesa');
  const [allocationMethod, setAllocationMethod] = useState<AllocationMethod>('equal_per_unit');
  const [manualInputMode, setManualInputMode] = useState<'per_unit' | 'line_total'>('per_unit');
  const [shippingTotal, setShippingTotal] = useState('0');
  const [otherCostsTotal, setOtherCostsTotal] = useState('0');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const sortedPurchasesNewestFirst = useMemo(
    () =>
      [...purchases].sort((a, b) =>
        b.createdAt !== a.createdAt
          ? b.createdAt.localeCompare(a.createdAt)
          : b.purchaseDate.localeCompare(a.purchaseDate)
      ),
    [purchases]
  );

  const resolveDefaultSourceType = (sup: string, prodId?: string): PurchaseSourceType => {
    const cleanSup = sup.trim().toLowerCase();
    if (cleanSup) {
      const lastForSupplier = sortedPurchasesNewestFirst.find(
        (p) => p.supplierName.trim().toLowerCase() === cleanSup
      );
      if (lastForSupplier) {
        return getPurchaseSourceType(lastForSupplier);
      }
    }
    const prod = prodId ? productMap.get(prodId) : undefined;
    return prod?.defaultSourceType ?? 'local';
  };

  const getDefaultExpectedDate = (baseDate: string, src: PurchaseSourceType): string => {
    if (src === 'import_sea') return addDaysYmd(baseDate, seaLeadDays);
    if (src === 'import_air') return addDaysYmd(baseDate, airLeadDays);
    return addDaysYmd(baseDate, 3);
  };

  const applySourceTypeDefaults = (
    nextSource: PurchaseSourceType,
    baseDate: string,
    manualFlag: boolean
  ) => {
    setSourceType(nextSource);
    setSourceManuallySelected(manualFlag);
    setExpectedManuallyEdited(false);
    setExpectedArrivalDate(getDefaultExpectedDate(baseDate, nextSource));
    if (nextSource === 'local') {
      setOrderStatus('received');
      setPaymentStatus('paid');
      setAmountPaidNow('0');
    } else {
      setOrderStatus('ordered');
    }
  };

  useEffect(() => {
    if (!open) return;
    setError(null);
    const today = getNairobiTodayDate();
    setPurchaseDate(today);
    setArrivalDate(today);

    const defaultProduct =
      products.find((p) => p.id === preselectedProductId) ?? products[0] ?? null;
    const initSupplier = defaultProduct?.supplier ?? '';
    setSupplierName(initSupplier);
    setSupplierReference('');
    setPaymentStatus('paid');
    setAmountPaidNow('0');
    setPaymentMethod('M-Pesa');
    setAllocationMethod('equal_per_unit');
    setManualInputMode('per_unit');
    setShippingTotal('0');
    setOtherCostsTotal('0');
    setNotes('');
    setLines(
      defaultProduct
        ? [
            {
              key: crypto.randomUUID(),
              productId: defaultProduct.id,
              quantity: '1',
              unitPurchaseCost: '',
              manualShipping: '0',
              manualOther: '0',
            },
          ]
        : []
    );

    const initialSource = resolveDefaultSourceType(initSupplier, defaultProduct?.id);
    applySourceTypeDefaults(initialSource, today, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, preselectedProductId, products]);

  const previewAllocations = useMemo(() => {
    const validLines = lines
      .map((l) => {
        const prod = productMap.get(l.productId);
        if (!prod) return null;
        const qty = parseWholeInt(l.quantity, 1);
        const unitCost = parseWholeKsh(l.unitPurchaseCost);
        const rawShip = parseWholeKsh(l.manualShipping);
        const rawOther = parseWholeKsh(l.manualOther);
        return {
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          quantity: qty,
          unitPurchaseCost: unitCost,
          manualShippingTotal: manualInputMode === 'per_unit' ? rawShip * qty : rawShip,
          manualOtherTotal: manualInputMode === 'per_unit' ? rawOther * qty : rawOther,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return allocatePurchaseCosts(
      validLines,
      parseWholeKsh(shippingTotal),
      parseWholeKsh(otherCostsTotal),
      allocationMethod
    );
  }, [lines, productMap, shippingTotal, otherCostsTotal, allocationMethod, manualInputMode]);

  const totals = useMemo(() => {
    const totalUnits = previewAllocations.reduce((acc, l) => acc + l.quantity, 0);
    const totalPurchase = previewAllocations.reduce((acc, l) => acc + l.linePurchaseCost, 0);
    const totalShipping = previewAllocations.reduce((acc, l) => acc + l.allocatedShippingTotal, 0);
    const totalOther = previewAllocations.reduce((acc, l) => acc + l.allocatedOtherTotal, 0);
    const totalLanded = previewAllocations.reduce((acc, l) => acc + l.lineLandedCostTotal, 0);
    return { totalUnits, totalPurchase, totalShipping, totalOther, totalLanded };
  }, [previewAllocations]);

  if (!open) return null;

  const isLocal = sourceType === 'local';
  const isImmediateStock = orderStatus === 'received' || orderStatus === 'arrived';

  const handleSupplierChange = (nextSup: string) => {
    setSupplierName(nextSup);
    if (!sourceManuallySelected) {
      const autoSource = resolveDefaultSourceType(nextSup, lines[0]?.productId);
      if (autoSource !== sourceType) {
        applySourceTypeDefaults(autoSource, purchaseDate, false);
      }
    }
  };

  const handlePurchaseDateChange = (nextDate: string) => {
    setPurchaseDate(nextDate);
    if (!expectedManuallyEdited && nextDate) {
      setExpectedArrivalDate(getDefaultExpectedDate(nextDate, sourceType));
    }
  };

  const addLine = () => {
    const firstProd = products[0];
    if (!firstProd) return;
    setLines((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        productId: firstProd.id,
        quantity: '1',
        unitPurchaseCost: '',
        manualShipping: '0',
        manualOther: '0',
      },
    ]);
  };

  const removeLine = (key: string) => {
    setLines((prev) => prev.filter((l) => l.key !== key));
  };

  const updateLine = (key: string, patch: Partial<DraftLine>, lineIndex: number) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    if (lineIndex === 0 && patch.productId && !sourceManuallySelected) {
      const autoSource = resolveDefaultSourceType(supplierName, patch.productId);
      if (autoSource !== sourceType) {
        applySourceTypeDefaults(autoSource, purchaseDate, false);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (products.length === 0) {
      setError('Add at least one product before recording a stock purchase.');
      return;
    }
    if (lines.length === 0) {
      setError('Add at least one product line.');
      return;
    }

    for (const l of lines) {
      if (!l.productId || !productMap.has(l.productId)) {
        setError('Select a valid product on every line.');
        return;
      }
      if (parseWholeInt(l.quantity, 0) <= 0) {
        setError('Quantity must be at least 1 unit on every line.');
        return;
      }
      if (l.unitPurchaseCost.trim() === '') {
        setError('Enter the unit purchase price (KSh) on every line.');
        return;
      }
    }

    if (!isLocal && orderStatus === 'arrived' && arrivalDate && arrivalDate < purchaseDate) {
      setError('Arrival date cannot be earlier than the order date.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const preparedLines = lines.map((l) => {
        const prod = productMap.get(l.productId)!;
        const qty = parseWholeInt(l.quantity, 1);
        const unitCost = parseWholeKsh(l.unitPurchaseCost);
        const rawShip = parseWholeKsh(l.manualShipping);
        const rawOther = parseWholeKsh(l.manualOther);
        return {
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          quantity: qty,
          unitPurchaseCost: unitCost,
          manualShippingTotal: manualInputMode === 'per_unit' ? rawShip * qty : rawShip,
          manualOtherTotal: manualInputMode === 'per_unit' ? rawOther * qty : rawOther,
        };
      });

      const effectiveOrderStatus: PurchaseOrderStatus = isLocal
        ? orderStatus === 'ordered'
          ? 'ordered'
          : 'received'
        : orderStatus === 'shipped' || orderStatus === 'arrived'
          ? orderStatus
          : 'ordered';

      await recordStockPurchase({
        purchaseDate: isLocal && effectiveOrderStatus === 'received' ? purchaseDate : purchaseDate,
        sourceType,
        orderStatus: effectiveOrderStatus,
        expectedArrivalDate:
          !isLocal || effectiveOrderStatus === 'ordered' ? expectedArrivalDate || undefined : undefined,
        arrivalDate:
          effectiveOrderStatus === 'arrived'
            ? arrivalDate || getNairobiTodayDate()
            : effectiveOrderStatus === 'received'
              ? purchaseDate
              : undefined,
        supplierName,
        supplierReference,
        paymentStatus: isLocal ? 'paid' : paymentStatus,
        amountPaidNow:
          !isLocal && paymentStatus === 'partial' ? parseWholeKsh(amountPaidNow) : undefined,
        paymentMethod,
        shippingTotal: parseWholeKsh(shippingTotal),
        otherCostsTotal: parseWholeKsh(otherCostsTotal),
        allocationMethod,
        notes,
        lines: preparedLines,
      });

      onSaved?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save stock purchase.');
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
              {isImmediateStock ? 'Record Stock Purchase' : 'Record Purchase Order'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isImmediateStock
                ? 'Creates a FIFO inventory batch per product line immediately'
                : 'Tracks order in transit — stock & FIFO batches are created only when marked arrived'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close stock purchase modal"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {products.length === 0 ? (
          <div className="p-6 text-center space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              You need at least one product before recording a stock purchase.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAddProduct();
              }}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white"
            >
              Add First Product
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
            {error && (
              <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            {/* Source Type Selector */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Source Type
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
                    onClick={() => applySourceTypeDefaults(opt.id, purchaseDate, true)}
                    className={`min-h-[42px] rounded-xl border px-2 text-xs font-semibold transition whitespace-nowrap ${
                      sourceType === opt.id
                        ? 'border-[#0B1528] bg-[#0B1528] text-white dark:border-emerald-500 dark:bg-emerald-600'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Fields conditioned by Source Type */}
            {isLocal ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Order Status
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-[#0B1528] p-1">
                    {[
                      { id: 'received' as const, label: 'Received' },
                      { id: 'ordered' as const, label: 'Ordered' },
                    ].map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setOrderStatus(st.id)}
                        className={`min-h-[36px] rounded-lg text-xs font-semibold transition ${
                          orderStatus === st.id
                            ? 'bg-white dark:bg-[#111E36] text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {orderStatus === 'ordered' ? 'Order Date (EAT)' : 'Purchase Date (EAT)'}
                  </label>
                  <input
                    type="date"
                    required
                    value={purchaseDate}
                    onChange={(e) => handlePurchaseDateChange(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                {orderStatus === 'ordered' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Expected Arrival Date
                    </label>
                    <input
                      type="date"
                      value={expectedArrivalDate}
                      onChange={(e) => {
                        setExpectedManuallyEdited(true);
                        setExpectedArrivalDate(e.target.value);
                      }}
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Supplier Name
                  </label>
                  <input
                    type="text"
                    value={supplierName}
                    onChange={(e) => handleSupplierChange(e.target.value)}
                    placeholder="e.g. Kamukunji Wholesalers"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Supplier Reference / Receipt
                  </label>
                  <input
                    type="text"
                    value={supplierReference}
                    onChange={(e) => setSupplierReference(e.target.value)}
                    placeholder="e.g. INV-2041 or M-Pesa Ref"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Payment Method (Paid on the spot)
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as SalePaymentMethod)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="Cash">Cash</option>
                    <option value="M-Pesa">M-Pesa</option>
                    <option value="Bank transfer">Bank transfer</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Import Order Status
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 dark:bg-[#0B1528] p-1">
                    {[
                      { id: 'ordered' as const, label: 'Ordered' },
                      { id: 'shipped' as const, label: 'Shipped' },
                      { id: 'arrived' as const, label: 'Arrived' },
                    ].map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setOrderStatus(st.id)}
                        className={`min-h-[36px] rounded-lg text-xs font-semibold transition ${
                          orderStatus === st.id
                            ? 'bg-white dark:bg-[#111E36] text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Order Date (EAT)
                  </label>
                  <input
                    type="date"
                    required
                    value={purchaseDate}
                    onChange={(e) => handlePurchaseDateChange(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Expected Arrival ({sourceType === 'import_sea' ? `+${seaLeadDays}d sea` : `+${airLeadDays}d air`})
                  </label>
                  <input
                    type="date"
                    required
                    value={expectedArrivalDate}
                    onChange={(e) => {
                      setExpectedManuallyEdited(true);
                      setExpectedArrivalDate(e.target.value);
                    }}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                {orderStatus === 'arrived' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Arrival Date (EAT)
                    </label>
                    <input
                      type="date"
                      required
                      value={arrivalDate}
                      onChange={(e) => setArrivalDate(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Supplier Name
                  </label>
                  <input
                    type="text"
                    value={supplierName}
                    onChange={(e) => handleSupplierChange(e.target.value)}
                    placeholder="e.g. Guangzhou Sourcing Ltd"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Supplier Reference / Waybill
                  </label>
                  <input
                    type="text"
                    value={supplierReference}
                    onChange={(e) => setSupplierReference(e.target.value)}
                    placeholder="e.g. PO-882 / AWB-441"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Payment Status
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 dark:bg-[#0B1528] p-1">
                    {(['paid', 'partial', 'unpaid'] as PaymentStatus[]).map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setPaymentStatus(status)}
                        className={`min-h-[36px] rounded-lg text-xs font-semibold capitalize transition ${
                          paymentStatus === status
                            ? 'bg-white dark:bg-[#111E36] text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {status}
                      </button>
                    ))}
                  </div>
                </div>

                {paymentStatus !== 'unpaid' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Payment Method
                    </label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as SalePaymentMethod)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                    >
                      <option value="Cash">Cash</option>
                      <option value="M-Pesa">M-Pesa</option>
                      <option value="Bank transfer">Bank transfer</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                )}

                {paymentStatus === 'partial' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Amount Paid Now (whole KSh)
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={totals.totalLanded}
                      step={1}
                      value={amountPaidNow}
                      onChange={(e) => setAmountPaidNow(e.target.value.replace(/[^0-9]/g, ''))}
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}

            {!isImmediateStock && (
              <div className="rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50 dark:bg-sky-950/30 px-3.5 py-2.5 text-xs text-sky-900 dark:text-sky-200 leading-relaxed">
                Stock does <strong>not</strong> increase yet. Batches are created when you mark this
                order as <strong>Arrived</strong> on the Orders screen. Any amount paid now shows
                as <strong>Cash tied up in transit</strong> (not inventory value or expense).
              </div>
            )}

            {/* Shipping Allocation Method */}
            <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Shipping &amp; Cost Allocation Method
                </label>
                {allocationMethod === 'manual' && (
                  <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#0B1528] p-0.5">
                    <button
                      type="button"
                      onClick={() => setManualInputMode('per_unit')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                        manualInputMode === 'per_unit'
                          ? 'bg-white dark:bg-[#111E36] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      Per Unit
                    </button>
                    <button
                      type="button"
                      onClick={() => setManualInputMode('line_total')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                        manualInputMode === 'line_total'
                          ? 'bg-white dark:bg-[#111E36] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      Line Total
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'equal_per_unit' as const, label: 'Equal / unit' },
                  { id: 'proportional_value' as const, label: 'By value' },
                  { id: 'manual' as const, label: 'Manual' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAllocationMethod(opt.id)}
                    className={`min-h-[42px] rounded-xl border px-2 text-xs font-semibold transition whitespace-nowrap ${
                      allocationMethod === opt.id
                        ? 'border-[#0B1528] bg-[#0B1528] text-white dark:border-emerald-500 dark:bg-emerald-600'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {allocationMethod !== 'manual' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Total Shipping (KSh)
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={1}
                      value={shippingTotal}
                      onChange={(e) => setShippingTotal(e.target.value.replace(/[^0-9]/g, ''))}
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Total Other Costs (KSh)
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={1}
                      value={otherCostsTotal}
                      onChange={(e) => setOtherCostsTotal(e.target.value.replace(/[^0-9]/g, ''))}
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Product Lines */}
            <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Products in {isImmediateStock ? 'Purchase' : 'Order'} ({lines.length})
                </span>
                <button
                  type="button"
                  onClick={addLine}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Product Line</span>
                </button>
              </div>

              <div className="space-y-3">
                {lines.map((line, idx) => {
                  const preview = previewAllocations[idx];
                  const prod = productMap.get(line.productId);
                  const suggestedPrice =
                    preview && prod
                      ? computeSuggestedPrice(preview.landedCostPerUnit, prod.targetMarkupPct)
                      : 0;

                  return (
                    <div
                      key={line.key}
                      className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-[#0B1528]/70 p-3.5 space-y-3"
                    >
                      <div className="flex items-center gap-2">
                        <select
                          value={line.productId}
                          onChange={(e) =>
                            updateLine(line.key, { productId: e.target.value }, idx)
                          }
                          className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 py-2 text-sm font-medium text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                        >
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.sku})
                            </option>
                          ))}
                        </select>
                        {lines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeLine(line.key)}
                            aria-label="Remove product line"
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                            Quantity (Units)
                          </label>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            step={1}
                            required
                            value={line.quantity}
                            onChange={(e) =>
                              updateLine(
                                line.key,
                                {
                                  quantity: e.target.value.replace(/[^0-9]/g, ''),
                                },
                                idx
                              )
                            }
                            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                            Unit Price (KSh)
                          </label>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step={1}
                            required
                            placeholder="1000"
                            value={line.unitPurchaseCost}
                            onChange={(e) =>
                              updateLine(
                                line.key,
                                {
                                  unitPurchaseCost: e.target.value.replace(/[^0-9]/g, ''),
                                },
                                idx
                              )
                            }
                            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                          />
                        </div>
                      </div>

                      {allocationMethod === 'manual' && (
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                              Shipping ({manualInputMode === 'per_unit' ? 'KSh/unit' : 'Line Total'})
                            </label>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              step={1}
                              value={line.manualShipping}
                              onChange={(e) =>
                                updateLine(
                                  line.key,
                                  {
                                    manualShipping: e.target.value.replace(/[^0-9]/g, ''),
                                  },
                                  idx
                                )
                              }
                              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                              Other ({manualInputMode === 'per_unit' ? 'KSh/unit' : 'Line Total'})
                            </label>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              step={1}
                              value={line.manualOther}
                              onChange={(e) =>
                                updateLine(
                                  line.key,
                                  {
                                    manualOther: e.target.value.replace(/[^0-9]/g, ''),
                                  },
                                  idx
                                )
                              }
                              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                            />
                          </div>
                        </div>
                      )}

                      {preview && prod && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 dark:border-slate-800 pt-2.5 text-xs">
                          <div className="text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                            {formatKsh(preview.unitPurchaseCost)} +{' '}
                            {formatKsh(preview.allocatedShippingPerUnit)} ship +{' '}
                            {formatKsh(preview.allocatedOtherPerUnit)} other ={' '}
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {formatKsh(preview.landedCostPerUnit)}/unit
                            </span>
                          </div>
                          <div className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                            Sell @ {formatKsh(suggestedPrice)} ({prod.targetMarkupPct}%)
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {isLocal ? 'Purchase Notes (Optional)' : 'Order / Clearing Notes (Optional)'}
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Transport details, clearing agent, courier name, or batch notes"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            {/* Summary Strip */}
            <div className="rounded-xl bg-[#0B1528] dark:bg-[#070E1B] p-4 text-white space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>Total Units</span>
                <span className="font-mono tabular-nums font-semibold text-white">
                  {totals.totalUnits}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>Stock Purchase Cost</span>
                <span className="font-mono tabular-nums">{formatKsh(totals.totalPurchase)}</span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>Shipping + Other Allocated</span>
                <span className="font-mono tabular-nums">
                  {formatKsh(totals.totalShipping + totals.totalOther)}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-white/15 pt-2 text-sm font-semibold">
                <span>
                  {isImmediateStock ? 'Total Landed Batch Cost' : 'Total Order Landed Value'}
                </span>
                <span className="font-mono tabular-nums text-emerald-400">
                  {formatKsh(totals.totalLanded)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 pb-2">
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
                className="flex-1 min-h-[46px] rounded-xl bg-emerald-600 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
              >
                {saving
                  ? 'Saving...'
                  : isImmediateStock
                    ? 'Save Stock Purchase'
                    : 'Save Purchase Order'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
