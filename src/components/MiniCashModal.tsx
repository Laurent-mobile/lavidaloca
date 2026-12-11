'use client';
import { useState, useEffect, useMemo } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  Wallet, Plus, TrendingDown, Package, X, CheckCircle2,
  AlertCircle, FileText, Loader2, Landmark
} from 'lucide-react';

interface Props {
  siteId: string;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

interface Expense {
  id: string;
  expense_date: string;
  category: string;
  description: string;
  amount: number;
  payment_method: string;
  provider_name?: string;
  impact_stock: boolean;
  stock_item_id?: string;
  stock_quantity?: number;
  notes?: string;
  created_at: string;
  stock_items?: { name: string; unit: string };
}

interface Dot {
  id: string;
  dot_date: string;
  amount: number;
  payment_method?: string;
  reference?: string;
  balance_after: number;
  notes?: string;
  created_at: string;
}

interface HistoryItem {
  id: string;
  type: 'dot' | 'expense';
  date: string;
  description: string;
  amount: number;
  balanceAfter: number | null;
  paymentMethod: string;
  reference: string | null | undefined;
  category: string | null;
  provider: string | null | undefined;
  impactStock: boolean;
  stockQty: number | null | undefined;
}

const CATEGORIES = [
  'Fournitures bureau',
  'Entretien & nettoyage',
  'Courses urgentes',
  'Transport',
  'Réparations',
  'Alimentation staff',
  'Divers',
];

const PAYMENT_METHODS = ['CASH', 'MOBILE_MONEY', 'CARD'];

// ✅ Classes Tailwind statiques (les classes construites dynamiquement sont purgées au build)
const METHOD_STYLES: Record<string, string> = {
  CASH: 'border-emerald-500 bg-emerald-50 text-emerald-700',
  CHECK: 'border-blue-500 bg-blue-50 text-blue-700',
  TRANSFER: 'border-purple-500 bg-purple-50 text-purple-700',
};

const money = (n: number) => Number(n || 0).toLocaleString('fr-FR');

export default function MiniCashModal({ siteId, isOpen, onClose, onSuccess }: Props) {
  const supabase = createClient();
  const [activeTab, setActiveTab] = useState<'dashboard' | 'expense' | 'history' | 'dot'>('dashboard');
  const [balance, setBalance] = useState(0);
  const [totalDots, setTotalDots] = useState(0);
  const [totalExpenses, setTotalExpenses] = useState(0);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [dots, setDots] = useState<Dot[]>([]);
  const [stockItems, setStockItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'dots' | 'expenses'>('all');

  // Comptes bancaires pour dotations chèque/virement
  const [bankAccounts, setBankAccounts] = useState<any[]>([]);
  const [selectedBankAccountId, setSelectedBankAccountId] = useState('');

  const [expenseForm, setExpenseForm] = useState({
    category: 'Courses urgentes',
    description: '',
    amount: '',
    payment_method: 'CASH',
    provider_name: '',
    receipt_number: '',
    impact_stock: false,
    stock_item_id: '',
    stock_quantity: '',
    notes: '',
  });

  const [dotForm, setDotForm] = useState({
    amount: '',
    payment_method: 'CASH',
    reference: '',
    notes: '',
  });

  useEffect(() => {
    if (isOpen && siteId) {
      loadData();
      loadStockItems();
      loadBankAccounts();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, siteId]);

  // ✅ Fusion et tri des dotations + dépenses pour l'historique unifié
  // IMPORTANT : ce hook doit rester AVANT tout return conditionnel
  const unifiedHistory = useMemo<HistoryItem[]>(() => {
    const dotsList: HistoryItem[] = dots.map(d => ({
      id: d.id,
      type: 'dot' as const,
      date: d.created_at || d.dot_date,
      description: 'Dotation de caisse',
      amount: Number(d.amount),
      balanceAfter: Number(d.balance_after),
      paymentMethod: d.payment_method || 'CASH',
      reference: d.reference,
      category: null,
      provider: null,
      impactStock: false,
      stockQty: null,
    }));

    const expensesList: HistoryItem[] = expenses.map(e => ({
      id: e.id,
      type: 'expense' as const,
      date: e.created_at || e.expense_date,
      description: e.description,
      amount: Number(e.amount),
      balanceAfter: null,
      paymentMethod: e.payment_method,
      reference: null,
      category: e.category,
      provider: e.provider_name,
      impactStock: e.impact_stock,
      stockQty: e.stock_quantity,
    }));

    const combined = [...dotsList, ...expensesList].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );

    if (historyFilter === 'dots') return combined.filter(i => i.type === 'dot');
    if (historyFilter === 'expenses') return combined.filter(i => i.type === 'expense');
    return combined;
  }, [dots, expenses, historyFilter]);

  const loadData = async () => {
    setLoading(true);
    try {
      const { data: balanceData } = await supabase.rpc('get_mini_cash_balance', { p_site_id: siteId });
      setBalance(Number(balanceData) || 0);

      const { data: dotsData } = await supabase.from('mini_cash_dots').select('amount').eq('site_id', siteId);
      setTotalDots(dotsData?.reduce((s, d) => s + Number(d.amount), 0) || 0);

      const { data: expData } = await supabase.from('mini_cash_expenses').select('amount').eq('site_id', siteId);
      setTotalExpenses(expData?.reduce((s, e) => s + Number(e.amount), 0) || 0);

      const { data: recentExpenses } = await supabase
        .from('mini_cash_expenses')
        .select('*, stock_items(name, unit)')
        .eq('site_id', siteId)
        .order('expense_date', { ascending: false })
        .limit(50);
      setExpenses(recentExpenses || []);

      const { data: recentDots } = await supabase
        .from('mini_cash_dots')
        .select('*')
        .eq('site_id', siteId)
        .order('dot_date', { ascending: false })
        .limit(20);
      setDots(recentDots || []);
    } catch (e) {
      console.error('Erreur chargement:', e);
    }
    setLoading(false);
  };

  const loadStockItems = async () => {
    const { data } = await supabase
      .from('stock_items')
      .select('id, name, unit, current_stock')
      .eq('site_id', siteId)
      .eq('is_active', true)
      .order('name');
    setStockItems(data || []);
  };

  // Charger les comptes bancaires
  const loadBankAccounts = async () => {
    try {
      const { data } = await supabase
        .from('bank_accounts')
        .select('id, bank_name, account_name, account_number')
        .eq('site_id', siteId)
        .eq('is_active', true)
        .order('bank_name');
      setBankAccounts(data || []);
      if (data && data.length > 0 && !selectedBankAccountId) {
        setSelectedBankAccountId(data[0].id);
      }
    } catch (e) {
      console.error('Erreur chargement comptes bancaires:', e);
    }
  };

  const handleAddExpense = async () => {
    if (!expenseForm.description || !expenseForm.amount) {
      alert('Description et montant obligatoires');
      return;
    }

    const amount = Number(expenseForm.amount);
    if (amount > balance) {
      if (!confirm(`⚠️ Le montant (${money(amount)} fcfa) dépasse le solde (${money(balance)} fcfa). Continuer ?`)) {
        return;
      }
    }

    if (expenseForm.impact_stock) {
      if (!expenseForm.stock_item_id) {
        alert('⚠️ Veuillez sélectionner un article de stock.');
        return;
      }
      if (!expenseForm.stock_quantity || Number(expenseForm.stock_quantity) <= 0) {
        alert('⚠️ Veuillez saisir une quantité achetée valide.');
        return;
      }
    }

    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();

      const { error: expErr } = await supabase
        .from('mini_cash_expenses')
        .insert({
          site_id: siteId,
          expense_date: new Date().toISOString().split('T')[0],
          category: expenseForm.category,
          description: expenseForm.description,
          amount: amount,
          payment_method: expenseForm.payment_method,
          provider_name: expenseForm.provider_name || null,
          receipt_number: expenseForm.receipt_number || null,
          impact_stock: expenseForm.impact_stock,
          stock_item_id: expenseForm.impact_stock ? expenseForm.stock_item_id : null,
          stock_quantity: expenseForm.impact_stock ? Number(expenseForm.stock_quantity) : null,
          notes: expenseForm.notes || null,
          created_by: user?.id,
        });

      if (expErr) throw expErr;

      if (expenseForm.impact_stock && expenseForm.stock_item_id) {
        const qty = Number(expenseForm.stock_quantity);

        const { data: item, error: findErr } = await supabase
          .from('stock_items')
          .select('id, name, current_stock, unit')
          .eq('id', expenseForm.stock_item_id)
          .single();

        if (findErr || !item) {
          throw new Error(`Article de stock introuvable (ID: ${expenseForm.stock_item_id})`);
        }

        const newStock = Number(item.current_stock || 0) + qty;

        const { error: updateErr } = await supabase
          .from('stock_items')
          .update({ current_stock: newStock })
          .eq('id', item.id);

        if (updateErr) throw updateErr;

        try {
          await supabase
            .from('stock_movements')
            .insert({
              site_id: siteId,
              stock_item_id: item.id,
              movement_type: 'IN',
              quantity: qty,
              reason: `Achat mini caisse: ${expenseForm.description}`,
              performed_by: user?.id,
            });
        } catch (moveErr: any) {
          console.warn('Mouvement de stock non créé:', moveErr.message);
        }

        alert(`✅ Dépense enregistrée\n📦 +${qty} ${item.name} (${item.unit}) ajoutés au stock\n📊 Nouveau stock : ${newStock} ${item.unit}`);
      } else {
        alert('✅ Dépense enregistrée');
      }

      setExpenseForm({
        category: 'Courses urgentes',
        description: '',
        amount: '',
        payment_method: 'CASH',
        provider_name: '',
        receipt_number: '',
        impact_stock: false,
        stock_item_id: '',
        stock_quantity: '',
        notes: '',
      });
      setActiveTab('dashboard');
      loadData();
      onSuccess?.();
    } catch (e: any) {
      console.error('Erreur mini caisse:', e);
      alert('Erreur: ' + e.message);
    }
    setLoading(false);
  };

  // Dotation avec création automatique de transaction bancaire
  const handleAddDot = async () => {
    if (!dotForm.amount) {
      alert('Montant obligatoire');
      return;
    }

    // Validation pour chèque/virement
    if (dotForm.payment_method !== 'CASH') {
      if (!dotForm.reference) {
        alert('⚠️ La référence (N° chèque ou N° virement) est obligatoire.');
        return;
      }
      if (!selectedBankAccountId) {
        alert('⚠️ Veuillez sélectionner le compte bancaire de dépôt.');
        return;
      }
    }

    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const amount = Number(dotForm.amount);
      const newBalance = balance + amount;

      // 1. Insérer la dotation dans mini_cash_dots
      const { data: dotData, error: dotErr } = await supabase
        .from('mini_cash_dots')
        .insert({
          site_id: siteId,
          dot_date: new Date().toISOString().split('T')[0],
          amount: amount,
          payment_method: dotForm.payment_method,
          reference: dotForm.reference || null,
          balance_after: newBalance,
          notes: dotForm.notes || null,
          created_by: user?.id,
        })
        .select('id')
        .single();

      if (dotErr) throw dotErr;

      // 2. SI CHÈQUE OU VIREMENT → Créer la transaction bancaire automatiquement
      if (dotForm.payment_method !== 'CASH' && selectedBankAccountId && dotData?.id) {
        const isCheck = dotForm.payment_method === 'CHECK';

        const { error: bankErr } = await supabase
          .from('bank_transactions')
          .insert({
            site_id: siteId,
            bank_account_id: selectedBankAccountId,
            reference: dotForm.reference,
            transaction_type: isCheck ? 'CHECK' : 'TRANSFER',
            direction: 'INCOME',
            amount: amount,
            counterparty: 'Mini Caisse - Dotation',
            description: `Dotation mini caisse par ${isCheck ? 'chèque' : 'virement'} N° ${dotForm.reference}${dotForm.notes ? ' - ' + dotForm.notes : ''}`,
            transaction_date: new Date().toISOString().split('T')[0],
            status: 'PENDING',
            source_table: 'mini_cash_dots',
            source_id: dotData.id,
            notes: `Dotation mini caisse - Solde après: ${newBalance} fcfa`,
          });

        if (bankErr) {
          console.warn('Transaction bancaire non créée:', bankErr.message);
          alert(`⚠️ Dotation enregistrée mais transaction bancaire échouée : ${bankErr.message}`);
        }
      }

      const methodLabel = dotForm.payment_method === 'CASH' ? 'espèces'
        : dotForm.payment_method === 'CHECK' ? `chèque N° ${dotForm.reference}`
        : `virement N° ${dotForm.reference}`;

      let successMsg = `✅ Caisse dotée de ${money(amount)} fcfa par ${methodLabel}`;
      if (dotForm.payment_method !== 'CASH') {
        successMsg += `\n🏦 Transaction bancaire créée (statut: En attente de rapprochement)`;
      }
      alert(successMsg);

      setDotForm({ amount: '', payment_method: 'CASH', reference: '', notes: '' });
      setSelectedBankAccountId(bankAccounts[0]?.id || '');
      setActiveTab('dashboard');
      loadData();
      onSuccess?.();
    } catch (e: any) {
      console.error('Erreur dotation:', e);
      alert('Erreur: ' + e.message);
    }
    setLoading(false);
  };

  // ✅ Le return conditionnel vient APRÈS tous les hooks
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col">
        <div className="bg-gradient-to-r from-amber-600 to-orange-600 text-white px-6 py-4 flex items-center justify-between rounded-t-xl flex-shrink-0">
          <div className="flex items-center gap-3">
            <Wallet className="w-6 h-6" />
            <div>
              <h2 className="text-xl font-bold">Mini Caisse</h2>
              <p className="text-xs text-amber-100">Gestion des besoins courants</p>
            </div>
          </div>
          <button onClick={onClose} className="hover:bg-white/20 p-2 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex gap-2 border-b border-slate-200 px-6 pt-4 flex-shrink-0">
          {[
            { id: 'dashboard', label: 'Tableau de bord', icon: Wallet },
            { id: 'expense', label: 'Nouvelle dépense', icon: TrendingDown },
            { id: 'dot', label: 'Dotation', icon: Plus },
            { id: 'history', label: 'Historique', icon: FileText },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center gap-2 px-4 py-2 text-sm font-medium transition-colors ${
                activeTab === tab.id
                  ? 'border-b-2 border-amber-600 text-amber-700'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {loading && activeTab !== 'dashboard' ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-8 h-8 text-amber-600 animate-spin" />
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <div className="space-y-6">
                  <div className={`p-6 rounded-xl border-2 ${balance > 10000 ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'}`}>
                    <div className="text-sm text-slate-600 mb-2">Solde actuel</div>
                    <div className={`text-4xl font-bold ${balance > 10000 ? 'text-emerald-900' : 'text-red-900'}`}>
                      {money(balance)} FCFA
                    </div>
                    <div className="text-xs text-slate-500 mt-2">
                      {balance > 10000 ? '✅ Solde suffisant' : '⚠️ Solde faible — Pensez à doter la caisse'}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                      <div className="text-xs text-blue-700 mb-1">Total dotations</div>
                      <div className="text-2xl font-bold text-blue-900">{money(totalDots)} FCFA</div>
                      <div className="text-xs text-blue-600 mt-1">{dots.length} opération(s)</div>
                    </div>
                    <div className="bg-red-50 border border-red-200 rounded-lg p-4">
                      <div className="text-xs text-red-700 mb-1">Total dépenses</div>
                      <div className="text-2xl font-bold text-red-900">{money(totalExpenses)} FCFA</div>
                      <div className="text-xs text-red-600 mt-1">{expenses.length} opération(s)</div>
                    </div>
                  </div>

                  <div>
                    <h3 className="font-bold text-slate-900 mb-3 flex items-center gap-2">
                      <TrendingDown className="w-5 h-5 text-red-600" />
                      Dernières dépenses
                    </h3>
                    {expenses.length === 0 ? (
                      <p className="text-sm text-slate-500 text-center py-4">Aucune dépense enregistrée</p>
                    ) : (
                      <div className="space-y-2 max-h-60 overflow-y-auto">
                        {expenses.slice(0, 10).map(exp => (
                          <div key={exp.id} className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex items-center justify-between">
                            <div className="flex-1 min-w-0">
                              <div className="font-medium text-slate-900 text-sm truncate">{exp.description}</div>
                              <div className="text-xs text-slate-500 mt-0.5">
                                {exp.category} • {new Date(exp.expense_date).toLocaleDateString('fr-FR')}
                                {exp.impact_stock && <span className="ml-2 text-amber-600">📦 Stock impacté</span>}
                              </div>
                            </div>
                            <div className="text-right flex-shrink-0 ml-3">
                              <div className="font-bold text-red-600">-{money(exp.amount)} fcfa</div>
                              <div className="text-xs text-slate-500">{exp.payment_method}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'expense' && (
                <div className="space-y-4">
                  <h3 className="font-bold text-slate-900 flex items-center gap-2">
                    <TrendingDown className="w-5 h-5 text-red-600" />
                    Nouvelle dépense
                  </h3>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Catégorie *</label>
                      <select
                        value={expenseForm.category}
                        onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2"
                      >
                        {CATEGORIES.map(cat => (
                          <option key={cat} value={cat}>{cat}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Montant (FCFA) *</label>
                      <input
                        type="number"
                        value={expenseForm.amount}
                        onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                        placeholder="0"
                        className="w-full border border-slate-300 rounded-lg px-3 py-2"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Description *</label>
                    <input
                      type="text"
                      value={expenseForm.description}
                      onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
                      placeholder="Ex: Achat de papier toilette, réparation robinet..."
                      className="w-full border border-slate-300 rounded-lg px-3 py-2"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Mode de paiement</label>
                      <select
                        value={expenseForm.payment_method}
                        onChange={(e) => setExpenseForm({ ...expenseForm, payment_method: e.target.value })}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2"
                      >
                        {PAYMENT_METHODS.map(m => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Fournisseur</label>
                      <input
                        type="text"
                        value={expenseForm.provider_name}
                        onChange={(e) => setExpenseForm({ ...expenseForm, provider_name: e.target.value })}
                        placeholder="Nom du fournisseur"
                        className="w-full border border-slate-300 rounded-lg px-3 py-2"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">N° Reçu / Facture</label>
                    <input
                      type="text"
                      value={expenseForm.receipt_number}
                      onChange={(e) => setExpenseForm({ ...expenseForm, receipt_number: e.target.value })}
                      placeholder="Optionnel"
                      className="w-full border border-slate-300 rounded-lg px-3 py-2"
                    />
                  </div>

                  <div className="border border-slate-300 rounded-lg p-4 bg-slate-50">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={expenseForm.impact_stock}
                        onChange={(e) => setExpenseForm({ ...expenseForm, impact_stock: e.target.checked })}
                        className="w-4 h-4"
                      />
                      <Package className="w-4 h-4 text-slate-600" />
                      <span className="text-sm font-medium">Cette dépense impacte le stock</span>
                    </label>

                    {expenseForm.impact_stock && (
                      <div className="mt-3 space-y-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Article *</label>
                          <select
                            value={expenseForm.stock_item_id}
                            onChange={(e) => setExpenseForm({ ...expenseForm, stock_item_id: e.target.value })}
                            className="w-full border border-slate-300 rounded-lg px-3 py-2"
                          >
                            <option value="">-- Sélectionner --</option>
                            {stockItems.map(item => (
                              <option key={item.id} value={item.id}>
                                {item.name} (Stock: {item.current_stock} {item.unit})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Quantité achetée *</label>
                          <input
                            type="number"
                            value={expenseForm.stock_quantity}
                            onChange={(e) => setExpenseForm({ ...expenseForm, stock_quantity: e.target.value })}
                            placeholder="0"
                            className="w-full border border-slate-300 rounded-lg px-3 py-2"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Notes</label>
                    <textarea
                      value={expenseForm.notes}
                      onChange={(e) => setExpenseForm({ ...expenseForm, notes: e.target.value })}
                      rows={2}
                      placeholder="Observations supplémentaires..."
                      className="w-full border border-slate-300 rounded-lg px-3 py-2"
                    />
                  </div>

                  <div className="flex gap-3 pt-2">
                    <button
                      onClick={() => setActiveTab('dashboard')}
                      className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold py-3 rounded-lg"
                    >
                      Annuler
                    </button>
                    <button
                      onClick={handleAddExpense}
                      disabled={loading}
                      className="flex-1 bg-red-600 hover:bg-red-700 disabled:bg-slate-300 text-white font-semibold py-3 rounded-lg flex items-center justify-center gap-2"
                    >
                      {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                      Enregistrer la dépense
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'dot' && (
                <div className="space-y-4">
                  <h3 className="font-bold text-slate-900 flex items-center gap-2">
                    <Plus className="w-5 h-5 text-emerald-600" />
                    Dotation de caisse
                  </h3>

                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
                    <div className="text-sm text-amber-900">
                      <strong>Solde actuel :</strong> {money(balance)} FCFA
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Montant à ajouter (FCFA) *</label>
                    <input
                      type="number"
                      value={dotForm.amount}
                      onChange={(e) => setDotForm({ ...dotForm, amount: e.target.value })}
                      placeholder="0"
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Mode de paiement *</label>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { value: 'CASH', label: '💵 Espèces' },
                        { value: 'CHECK', label: '📝 Chèque' },
                        { value: 'TRANSFER', label: '🏦 Virement' },
                      ].map(method => (
                        <button
                          key={method.value}
                          type="button"
                          onClick={() => setDotForm({ ...dotForm, payment_method: method.value })}
                          className={`p-3 rounded-lg border-2 text-xs font-medium transition-colors ${
                            dotForm.payment_method === method.value
                              ? METHOD_STYLES[method.value]
                              : 'border-slate-200 text-slate-600 hover:border-slate-300'
                          }`}
                        >
                          {method.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {dotForm.payment_method !== 'CASH' && (
                    <>
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">
                          {dotForm.payment_method === 'CHECK' ? 'N° de chèque *' : 'N° de virement *'}
                        </label>
                        <input
                          type="text"
                          value={dotForm.reference}
                          onChange={(e) => setDotForm({ ...dotForm, reference: e.target.value })}
                          placeholder={dotForm.payment_method === 'CHECK' ? 'Ex: CHQ-123456' : 'Ex: VIR-789012'}
                          className="w-full border border-slate-300 rounded-lg px-3 py-2"
                          required
                        />
                      </div>

                      {/* Sélection du compte bancaire */}
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">
                          <Landmark className="w-4 h-4 inline mr-1" />
                          Compte bancaire de dépôt *
                        </label>
                        {bankAccounts.length === 0 ? (
                          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm text-amber-900">
                            ⚠️ Aucun compte bancaire configuré. Créez-en un dans le module <strong>Banque</strong>.
                          </div>
                        ) : (
                          <select
                            value={selectedBankAccountId}
                            onChange={(e) => setSelectedBankAccountId(e.target.value)}
                            className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
                            required
                          >
                            {bankAccounts.map(acc => (
                              <option key={acc.id} value={acc.id}>
                                🏦 {acc.bank_name} - {acc.account_name} ({acc.account_number})
                              </option>
                            ))}
                          </select>
                        )}
                        <p className="text-xs text-slate-500 mt-1">
                          ℹ️ Une transaction sera automatiquement créée dans ce compte (statut: En attente de rapprochement)
                        </p>
                      </div>
                    </>
                  )}

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Notes</label>
                    <textarea
                      value={dotForm.notes}
                      onChange={(e) => setDotForm({ ...dotForm, notes: e.target.value })}
                      rows={2}
                      placeholder="Ex: Dotation hebdomadaire du lundi..."
                      className="w-full border border-slate-300 rounded-lg px-3 py-2"
                    />
                  </div>

                  <div className="flex gap-3 pt-2">
                    <button
                      onClick={() => setActiveTab('dashboard')}
                      className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold py-3 rounded-lg"
                    >
                      Annuler
                    </button>
                    <button
                      onClick={handleAddDot}
                      disabled={loading}
                      className="flex-1 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-semibold py-3 rounded-lg flex items-center justify-center gap-2"
                    >
                      {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                      Doter la caisse
                    </button>
                  </div>

                  {dots.length > 0 && (
                    <div className="mt-6">
                      <h4 className="font-semibold text-slate-900 mb-3">Dernières dotations</h4>
                      <div className="space-y-2 max-h-40 overflow-y-auto">
                        {dots.map(dot => (
                          <div key={dot.id} className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 flex items-center justify-between">
                            <div>
                              <div className="text-sm font-medium text-emerald-900">
                                {new Date(dot.dot_date).toLocaleDateString('fr-FR')}
                              </div>
                              <div className="text-xs text-emerald-700 flex items-center gap-1">
                                {dot.payment_method === 'CASH' && '💵 Espèces'}
                                {dot.payment_method === 'CHECK' && `📝 Chèque N° ${dot.reference || '—'}`}
                                {dot.payment_method === 'TRANSFER' && `🏦 Virement N° ${dot.reference || '—'}`}
                              </div>
                              {dot.notes && <div className="text-xs text-emerald-600 mt-0.5">{dot.notes}</div>}
                            </div>
                            <div className="text-right">
                              <div className="font-bold text-emerald-900">+{money(dot.amount)} fcfa</div>
                              <div className="text-xs text-emerald-700">Solde: {money(dot.balance_after)}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'history' && (
                <div className="space-y-4">
                  <h3 className="font-bold text-slate-900 flex items-center gap-2">
                    <FileText className="w-5 h-5 text-slate-600" />
                    Historique complet (Dotations + Dépenses)
                  </h3>

                  {/* Filtres rapides */}
                  <div className="flex gap-2 flex-wrap">
                    <button
                      onClick={() => setHistoryFilter('all')}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                        historyFilter === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      📋 Tout ({dots.length + expenses.length})
                    </button>
                    <button
                      onClick={() => setHistoryFilter('dots')}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                        historyFilter === 'dots' ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      💰 Dotations ({dots.length})
                    </button>
                    <button
                      onClick={() => setHistoryFilter('expenses')}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                        historyFilter === 'expenses' ? 'bg-red-600 text-white' : 'bg-red-50 text-red-700 hover:bg-red-100'
                      }`}
                    >
                      💸 Dépenses ({expenses.length})
                    </button>
                  </div>

                  {/* Historique unifié */}
                  {unifiedHistory.length === 0 ? (
                    <p className="text-sm text-slate-500 text-center py-8">Aucune opération enregistrée</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">Date</th>
                            <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">Type</th>
                            <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">Description</th>
                            <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">Détail</th>
                            <th className="px-3 py-2 text-right text-xs font-semibold text-slate-600">Montant</th>
                            <th className="px-3 py-2 text-right text-xs font-semibold text-slate-600">Solde après</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {unifiedHistory.map((item) => (
                            <tr key={`${item.type}-${item.id}`} className={`hover:bg-slate-50 ${item.type === 'dot' ? 'bg-emerald-50/30' : 'bg-red-50/30'}`}>
                              <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                                {new Date(item.date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })}
                                <div className="text-[10px] text-slate-400">
                                  {new Date(item.date).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                                </div>
                              </td>
                              <td className="px-3 py-2">
                                {item.type === 'dot' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800">
                                    💰 Dotation
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
                                    💸 Dépense
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2 text-slate-900 max-w-xs truncate" title={item.description}>
                                {item.description}
                              </td>
                              <td className="px-3 py-2 text-slate-600 text-xs">
                                {item.type === 'dot' ? (
                                  <>
                                    <div>{item.paymentMethod === 'CASH' && '💵 Espèces'}</div>
                                    {item.paymentMethod === 'CHECK' && `📝 Chèque N° ${item.reference || '—'}`}
                                    {item.paymentMethod === 'TRANSFER' && `🏦 Virement N° ${item.reference || '—'}`}
                                  </>
                                ) : (
                                  <>
                                    <div className="inline-flex px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px]">
                                      {item.category}
                                    </div>
                                    {item.provider && <div className="mt-0.5">Fourn: {item.provider}</div>}
                                    {item.impactStock && <div className="text-amber-600 mt-0.5">📦 Stock +{item.stockQty}</div>}
                                  </>
                                )}
                              </td>
                              <td className={`px-3 py-2 text-right font-bold ${item.type === 'dot' ? 'text-emerald-600' : 'text-red-600'}`}>
                                {item.type === 'dot' ? '+' : '-'}{money(item.amount)} fcfa
                              </td>
                              <td className="px-3 py-2 text-right text-slate-700 font-medium">
                                {item.balanceAfter ? money(item.balanceAfter) + ' fcfa' : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="bg-slate-100 font-bold">
                          <tr>
                            <td colSpan={4} className="px-3 py-2 text-right text-slate-900">SOLDE ACTUEL :</td>
                            <td colSpan={2} className={`px-3 py-2 text-right text-lg ${balance >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                              {money(balance)} fcfa
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
