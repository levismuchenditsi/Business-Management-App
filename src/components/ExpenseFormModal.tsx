import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ImagePlus, Trash2, X } from 'lucide-react';
import type {
  EntryKind,
  ExpenseCategory,
  ExpenseEntry,
  SalePaymentMethod,
} from '../types/business';
import { recordExpense, reverseAndEditExpense } from '../db/database';
import { compressImageToDataUrl, getNairobiTodayDate } from '../utils/format';
import { parseWholeKsh } from '../utils/money';

interface ExpenseFormModalProps {
  open: boolean;
  categories: ExpenseCategory[];
  entryToEdit?: ExpenseEntry | null;
  initialEntryKind?: EntryKind;
  onClose: () => void;
  onOpenManageCategories?: () => void;
  onSaved?: () => void;
}

const PAYMENT_METHODS: SalePaymentMethod[] = ['Cash', 'M-Pesa', 'Bank transfer', 'Other'];

const ENTRY_KIND_OPTIONS: Array<{ value: EntryKind; label: string; hint: string }> = [
  {
    value: 'operating_expense',
    label: 'Operating Expense',
    hint: 'Day-to-day running costs (reduces Net Profit only)',
  },
  {
    value: 'other_income',
    label: 'Other Income',
    hint: 'Non-operating income (adds to Net Profit)',
  },
  {
    value: 'other_expense',
    label: 'Other Expense',
    hint: 'Non-operating expense (reduces Net Profit separately)',
  },
];

export const ExpenseFormModal: React.FC<ExpenseFormModalProps> = ({
  open,
  categories,
  entryToEdit,
  initialEntryKind = 'operating_expense',
  onClose,
  onOpenManageCategories,
  onSaved,
}) => {
  const [entryKind, setEntryKind] = useState<EntryKind>(initialEntryKind);
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getNairobiTodayDate());
  const [paymentMethod, setPaymentMethod] = useState<SalePaymentMethod>('M-Pesa');
  const [recipient, setRecipient] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [receiptPhotoDataUrl, setReceiptPhotoDataUrl] = useState<string | undefined>(undefined);
  const [editReason, setEditReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const availableCategories = useMemo(() => {
    return categories
      .filter(
        (c) =>
          c.entryKind === entryKind &&
          (!c.isArchived || (entryToEdit && entryToEdit.categoryId === c.id))
      )
      .sort((a, b) => {
        if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }, [categories, entryKind, entryToEdit]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (entryToEdit) {
      setEntryKind(entryToEdit.entryKind);
      setDescription(entryToEdit.description);
      setCategoryId(entryToEdit.categoryId);
      setAmount(String(entryToEdit.amount));
      setDate(entryToEdit.date);
      setPaymentMethod(entryToEdit.paymentMethod);
      setRecipient(entryToEdit.recipient);
      setReferenceNumber(entryToEdit.referenceNumber);
      setNotes(entryToEdit.notes);
      setReceiptPhotoDataUrl(entryToEdit.receiptPhotoDataUrl);
      setEditReason('');
    } else {
      setEntryKind(initialEntryKind);
      setDescription('');
      setAmount('');
      setDate(getNairobiTodayDate());
      setPaymentMethod('M-Pesa');
      setRecipient('');
      setReferenceNumber('');
      setNotes('');
      setReceiptPhotoDataUrl(undefined);
      setEditReason('');
      const firstCat = categories.find(
        (c) => c.entryKind === initialEntryKind && !c.isArchived
      );
      setCategoryId(firstCat?.id ?? '');
    }
  }, [open, entryToEdit, initialEntryKind, categories]);

  useEffect(() => {
    if (!open) return;
    const valid = availableCategories.some((c) => c.id === categoryId);
    if (!valid && availableCategories.length > 0) {
      setCategoryId(availableCategories[0].id);
    }
  }, [open, availableCategories, categoryId]);

  if (!open) return null;

  const handlePhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 720);
      setReceiptPhotoDataUrl(dataUrl);
      setError(null);
    } catch {
      setError('Could not process that receipt photo. Choose a JPG, PNG, or WebP image.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!description.trim()) {
      setError('Enter a description.');
      return;
    }
    if (!categoryId) {
      setError('Select a category.');
      return;
    }
    const cleanAmount = parseWholeKsh(amount);
    if (cleanAmount <= 0) {
      setError('Amount must be greater than KSh 0.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        entryKind,
        description,
        categoryId,
        amount: cleanAmount,
        date,
        paymentMethod,
        recipient,
        referenceNumber,
        notes,
        receiptPhotoDataUrl,
      };

      if (entryToEdit) {
        await reverseAndEditExpense(
          entryToEdit.id,
          payload,
          editReason.trim() || 'Updated entry details'
        );
      } else {
        await recordExpense(payload);
      }

      onSaved?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save entry.');
    } finally {
      setSaving(false);
    }
  };

  const selectedHint =
    ENTRY_KIND_OPTIONS.find((opt) => opt.value === entryKind)?.hint ?? '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[94vh] w-full sm:max-w-lg flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              {entryToEdit ? `Edit ${entryToEdit.entryRef} (Reversal + New)` : 'Record Expense / Other Entry'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {selectedHint}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close expense modal"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {entryToEdit && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              Saving creates a reversal record for <strong className="font-mono">{entryToEdit.entryRef}</strong>{' '}
              and logs a fresh replacement entry so your audit trail stays intact.
            </div>
          )}

          {/* Entry Kind Selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Entry Classification
            </label>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 dark:bg-[#0B1528] p-1">
              {ENTRY_KIND_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setEntryKind(opt.value)}
                  className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                    entryKind === opt.value
                      ? 'bg-white dark:bg-[#111E36] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Description *
            </label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                entryKind === 'other_income'
                  ? 'e.g. Monthly interest earned'
                  : 'e.g. Shop rent for December or rider delivery'
              }
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Category *
                </label>
                {onOpenManageCategories && (
                  <button
                    type="button"
                    onClick={onOpenManageCategories}
                    className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    Manage categories
                  </button>
                )}
              </div>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                required
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
              >
                {availableCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.isArchived ? ' (Archived)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Amount (whole KSh) *
              </label>
              <input
                type="number"
                inputMode="numeric"
                required
                min={1}
                step={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="e.g. 500"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Date (EAT) *
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Payment Method
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as SalePaymentMethod)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {entryKind === 'other_income' ? 'Payer / Source' : 'Recipient / Supplier'}
              </label>
              <input
                type="text"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder={
                  entryKind === 'other_income' ? 'e.g. KCB Bank' : 'e.g. Kenya Power / Landlord'
                }
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Receipt / Reference No.
              </label>
              <input
                type="text"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder="e.g. M-Pesa TJ48K9 / INV-10"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional details..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          {/* Optional Receipt Photo Stored Locally in IndexedDB */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Receipt Photo (optional, saved offline)
            </label>
            {receiptPhotoDataUrl ? (
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] p-2.5">
                <img
                  src={receiptPhotoDataUrl}
                  alt="Receipt preview"
                  className="h-16 w-16 rounded-lg object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                />
                <div className="flex-1 min-w-0 text-xs text-slate-600 dark:text-slate-300">
                  Receipt photo attached locally in IndexedDB.
                </div>
                <button
                  type="button"
                  onClick={() => setReceiptPhotoDataUrl(undefined)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
                  aria-label="Remove receipt photo"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <label className="flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition">
                <ImagePlus className="h-4 w-4" />
                <span>Attach Receipt Photo</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handlePhotoPick(e)}
                  className="sr-only"
                />
              </label>
            )}
          </div>

          {entryToEdit && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Reason for Edit (audit log)
              </label>
              <input
                type="text"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="e.g. Corrected receipt amount"
                className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
              />
            </div>
          )}

          {entryKind === 'operating_expense' && (
            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Reminder: Shipping and acquisition costs on stock purchases belong on the purchase
              record (landed cost → COGS when sold), never here as operating expenses.
            </p>
          )}
        </form>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 dark:border-slate-800 px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={(e) => void handleSubmit(e)}
            className="min-h-[44px] rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-5 py-2 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-50"
          >
            {saving ? 'Saving...' : entryToEdit ? 'Reverse & Save Edit' : 'Save Entry'}
          </button>
        </div>
      </div>
    </div>
  );
};
