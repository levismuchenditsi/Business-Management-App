import React, { useState } from 'react';
import { Archive, ArchiveRestore, Check, Edit2, Plus, X } from 'lucide-react';
import type { EntryKind, ExpenseCategory } from '../types/business';
import {
  addCustomExpenseCategory,
  renameCustomExpenseCategory,
  toggleArchiveExpenseCategory,
} from '../db/database';

interface ExpenseCategoriesModalProps {
  open: boolean;
  categories: ExpenseCategory[];
  onClose: () => void;
}

const KIND_LABELS: Record<EntryKind, string> = {
  operating_expense: 'Operating Expenses',
  other_income: 'Other Income',
  other_expense: 'Other Expenses',
};

export const ExpenseCategoriesModal: React.FC<ExpenseCategoriesModalProps> = ({
  open,
  categories,
  onClose,
}) => {
  const [selectedKind, setSelectedKind] = useState<EntryKind>('operating_expense');
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const filtered = categories
    .filter((c) => c.entryKind === selectedKind)
    .sort((a, b) => {
      if (a.isArchived !== b.isArchived) return a.isArchived ? 1 : -1;
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await addCustomExpenseCategory(newName, selectedKind);
      setNewName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add category.');
    }
  };

  const handleSaveRename = async (categoryId: string) => {
    setError(null);
    try {
      await renameCustomExpenseCategory(categoryId, editingName);
      setEditingId(null);
      setEditingName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename category.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full sm:max-w-lg flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Expense Categories
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Add, rename, or archive custom categories
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close categories modal"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 dark:bg-[#0B1528] p-1">
            {(['operating_expense', 'other_income', 'other_expense'] as EntryKind[]).map(
              (kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => {
                    setSelectedKind(kind);
                    setError(null);
                  }}
                  className={`min-h-[36px] rounded-lg px-2 py-1 text-xs font-semibold transition ${
                    selectedKind === kind
                      ? 'bg-white dark:bg-[#111E36] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {KIND_LABELS[kind]}
                </button>
              )
            )}
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2 text-xs font-medium text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <form onSubmit={(e) => void handleAdd(e)} className="flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={`New custom ${KIND_LABELS[selectedKind].toLowerCase()} category`}
              className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Add</span>
            </button>
          </form>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            {filtered.map((cat) => (
              <div
                key={cat.id}
                className={`flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs ${
                  cat.isArchived
                    ? 'bg-slate-50/80 dark:bg-[#0B1528]/40 opacity-65'
                    : 'bg-white dark:bg-[#111E36]'
                }`}
              >
                {editingId === cat.id ? (
                  <div className="flex flex-1 items-center gap-2">
                    <input
                      type="text"
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      className="flex-1 min-h-[34px] rounded-lg border border-emerald-600 bg-white dark:bg-[#0B1528] px-2.5 py-1 text-xs text-slate-900 dark:text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveRename(cat.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white"
                      aria-label="Confirm rename"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500"
                      aria-label="Cancel rename"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        {cat.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {cat.isDefault ? 'Default' : 'Custom'}
                        {cat.isArchived ? ' · Archived' : ''}
                      </div>
                    </div>

                    {!cat.isDefault && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(cat.id);
                            setEditingName(cat.name);
                          }}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                          aria-label={`Rename ${cat.name}`}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void toggleArchiveExpenseCategory(cat.id, !cat.isArchived)
                          }
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                          aria-label={cat.isArchived ? `Restore ${cat.name}` : `Archive ${cat.name}`}
                        >
                          {cat.isArchived ? (
                            <ArchiveRestore className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Archive className="h-3.5 w-3.5 text-amber-600" />
                          )}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
