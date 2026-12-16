'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { ListCard, NameAvatar, TitleCell, formatMoney, formatShortDate } from '@/components/ui/list-kit';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
import { getCurrencySymbol } from '@/lib/utils/currency';

interface Expense {
  id: string;
  description: string;
  category: string | null;
  date_expense: string;
  amount_ht: number | null;
  amount_tva: number | null;
  amount_ttc: number;
  payment_method: string | null;
  supplier: {
    id: string;
    nom: string;
  } | null;
  supplier_invoice: {
    id: string;
    numero: string | null;
  } | null;
}

interface Category {
  id: string;
  name: string;
  color: string;
}

const paymentMethodLabels: Record<string, string> = {
  card: 'Carte bancaire',
  bank_transfer: 'Virement',
  cash: 'Espèces',
  check: 'Chèque',
  other: 'Autre',
};

export function ExpensesListView() {
  const { openTab } = useTabsStore();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [dateRange, setDateRange] = useState({
    start: '',
    end: '',
  });

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    try {
      // Load expenses
      const expensesRes = await fetch('/api/expenses');
      if (expensesRes.ok) {
        const data = await expensesRes.json();
        setExpenses(data.data || []);
      }

      // Load categories
      const categoriesRes = await fetch('/api/expenses/categories');
      if (categoriesRes.ok) {
        const data = await categoriesRes.json();
        setCategories(data.data || []);
      }
    } catch (error) {
      console.error('Error loading data:', error);
    } finally {
      setLoading(false);
    }
  }

  function formatAmount(amount: number | null) {
    if (amount === null || amount === undefined) return '-';
    return formatMoney(amount, getCurrencySymbol(DEFAULT_CURRENCY));
  }

  const filteredExpenses = expenses.filter((expense) => {
    if (selectedCategory && expense.category !== selectedCategory) return false;
    if (dateRange.start && new Date(expense.date_expense) < new Date(dateRange.start)) return false;
    if (dateRange.end && new Date(expense.date_expense) > new Date(dateRange.end)) return false;
    return true;
  });

  const totalAmount = filteredExpenses.reduce((sum, e) => sum + e.amount_ttc, 0);
  const totalHT = filteredExpenses.reduce((sum, e) => sum + (e.amount_ht || 0), 0);
  const totalTVA = filteredExpenses.reduce((sum, e) => sum + (e.amount_tva || 0), 0);

  // Group by category for stats
  const byCategory = filteredExpenses.reduce((acc, expense) => {
    const cat = expense.category || 'Non catégorisé';
    acc[cat] = (acc[cat] || 0) + expense.amount_ttc;
    return acc;
  }, {} as Record<string, number>);

  const openNewExpense = () =>
    openTab({
      type: 'new-expense',
      path: '/expenses/new',
      title: 'Nouvelle dépense',
    }, true);

  const filterField =
    'h-9 rounded-lg border border-border bg-card px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary';

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-8 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold text-foreground">Dépenses</h1>
            <p className="text-sm text-muted-foreground">
              Suivez toutes vos dépenses professionnelles
            </p>
          </div>
          <Button onClick={openNewExpense}>
            Nouvelle dépense
          </Button>
        </div>

        {/* Stats */}
        <ListCard className="grid grid-cols-2 divide-border md:grid-cols-4 md:divide-x">
          {[
            { label: 'Total TTC', value: formatAmount(totalAmount), className: 'text-[#d1304a]' },
            { label: 'Total HT', value: formatAmount(totalHT), className: 'text-foreground' },
            { label: 'Total TVA', value: formatAmount(totalTVA), className: 'text-foreground' },
            { label: 'Nombre', value: String(filteredExpenses.length), className: 'text-foreground' },
          ].map((item) => (
            <div key={item.label} className="flex flex-col gap-0.5 p-5">
              <span className="text-xs text-muted-foreground">{item.label}</span>
              <span className={`text-lg font-semibold tabular-nums ${item.className}`}>{item.value}</span>
            </div>
          ))}
        </ListCard>

        {/* Filters */}
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted-foreground">Catégorie</label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className={filterField}
            >
              <option value="">Toutes</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.name}>{cat.name}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted-foreground">Du</label>
            <input
              type="date"
              value={dateRange.start}
              onChange={(e) => setDateRange({ ...dateRange, start: e.target.value })}
              className={filterField}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted-foreground">Au</label>
            <input
              type="date"
              value={dateRange.end}
              onChange={(e) => setDateRange({ ...dateRange, end: e.target.value })}
              className={filterField}
            />
          </div>
          {(selectedCategory || dateRange.start || dateRange.end) && (
            <div className="flex items-end">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSelectedCategory('');
                  setDateRange({ start: '', end: '' });
                }}
              >
                Réinitialiser
              </Button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-4">
          {/* Main table */}
          <div className="lg:col-span-3">
            <ListCard>
              {loading ? (
                <div className="p-8 text-center text-muted-foreground">Chargement...</div>
              ) : filteredExpenses.length === 0 ? (
                <div className="flex flex-col items-center gap-4 p-8 text-center">
                  <p className="text-muted-foreground">
                    {expenses.length === 0 ? 'Aucune dépense' : 'Aucune dépense pour ces filtres'}
                  </p>
                  {expenses.length === 0 && (
                    <Button onClick={openNewExpense}>
                      Ajouter la première dépense
                    </Button>
                  )}
                </div>
              ) : (
                <Table className="table-fixed">
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="w-24">Date</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead className="w-[20%]">Catégorie</TableHead>
                      <TableHead className="w-[22%]">Fournisseur</TableHead>
                      <TableHead className="w-32 text-right">Montant TTC</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredExpenses.map((expense) => {
                      const catColor = expense.category
                        ? categories.find(c => c.name === expense.category)?.color || '#6B7280'
                        : null;
                      return (
                        <TableRow
                          key={expense.id}
                          className="cursor-pointer"
                          onClick={() => openTab({
                            type: 'expense',
                            path: `/expenses/${expense.id}`,
                            title: expense.description.substring(0, 20),
                            entityId: expense.id,
                          }, false)}
                        >
                          <TableCell className="text-muted-foreground">{formatShortDate(expense.date_expense)}</TableCell>
                          <TableCell>
                            <TitleCell title={expense.description} />
                          </TableCell>
                          <TableCell>
                            {expense.category ? (
                              <div className="flex min-w-0 items-center gap-2">
                                <span
                                  aria-hidden="true"
                                  className="h-2.5 w-2.5 flex-none rounded-full"
                                  style={{ backgroundColor: catColor || undefined }}
                                />
                                <span className="truncate text-foreground" title={expense.category}>{expense.category}</span>
                              </div>
                            ) : (
                              <span className="text-muted-foreground">-</span>
                            )}
                          </TableCell>
                          <TableCell><NameAvatar name={expense.supplier?.nom} /></TableCell>
                          <TableCell className="text-right font-semibold tabular-nums text-[#d1304a]">{formatAmount(expense.amount_ttc)}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </ListCard>
          </div>

          {/* Category breakdown */}
          <section className="flex flex-col gap-3">
            <h3 className="text-[15px] font-semibold text-foreground">Par catégorie</h3>
            <ListCard className="flex flex-col gap-3 p-5">
              {Object.entries(byCategory)
                .sort((a, b) => b[1] - a[1])
                .map(([category, amount]) => {
                  const catColor = categories.find(c => c.name === category)?.color || '#6B7280';
                  return (
                    <div key={category} className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <div
                          className="h-2.5 w-2.5 flex-none rounded-full"
                          style={{ backgroundColor: catColor }}
                        />
                        <span className="truncate text-sm text-foreground">{category}</span>
                      </div>
                      <span className="text-sm font-medium tabular-nums text-foreground">{formatAmount(amount)}</span>
                    </div>
                  );
                })}
              {Object.keys(byCategory).length === 0 && (
                <p className="text-sm text-muted-foreground">Aucune donnée</p>
              )}
            </ListCard>
          </section>
        </div>
      </div>
    </div>
  );
}
