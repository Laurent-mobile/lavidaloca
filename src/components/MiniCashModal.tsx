// src/components/MiniCashModal.tsx
'use client';
import { useState, useEffect, useMemo } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  Wallet, Plus, TrendingDown, Package, X, CheckCircle2,
  AlertCircle, FileText, Loader2, Landmark, ShieldAlert, Info, Banknote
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
  auto_generated?: boolean;
  source_table?: string;
  source_id?: string;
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

// ✅ TOUTES les catégories de dépenses sont autorisées
// ✅ Uniformisation : 'Salaires' (au lieu de 'SALAIRE') pour cohérence avec PayslipPreviewModal
const ALL_CATEGORIES = [
  // Dépenses courantes
  { id: 'COURSES_URGENTES', label: '🛒 Courses urgentes', group: 'Courantes' },
  { id: 'FOURNITURES_BUREAU', label: '📎 Fournitures bureau', group: 'Courantes' },
  { id: 'ENTRETIEN', label: '🧹 Entretien & nettoyage', group: 'Courantes' },
  { id: 'TRANSPORT_LOCAL', label: '🚗 Transport local', group: 'Courantes' },
  { id: 'ALIMENTATION_STAFF', label: '🍽️ Alimentation staff', group: 'Courantes' },
  { id: 'PETITES_REPARATIONS', label: '🔧 Petites réparations', group: 'Courantes' },
  // Paiements fournisseurs
  { id: 'PAIEMENT_FOURNISSEUR', label: '🤝 Paiement fournisseur', group: 'Fournisseurs' },
  { id: 'ACHATS_STOCK', label: '📦 Achats stock', group: 'Fournisseurs' },
  // Maintenance
  { id: 'MAINTENANCE', label: '🔨 Maintenance (gros travaux)', group: 'Maintenance' },
  { id: 'EQUIPEMENT', label: '⚙️ Équipement', group: 'Maintenance' },
  // Salaires (✅ uniformisé avec PayslipPreviewModal.tsx)
  { id: 'Salaires', label: '💼 Salaire', group: 'Salaires' },
  { id: 'AVANCE_EMPLOYE', label: '💰 Avance employé', group: 'Salaires' },
  // Factures
  { id: 'FACTURE_EAU', label: '💧 Facture eau', group: 'Factures' },
  { id: 'FACTURE_ELEC', label: '⚡ Facture électricité', group: 'Factures' },
  { id: 'LOYER', label: '🏠 Loyer', group: 'Factures' },
  { id: 'INTERNET', label: '📡 Internet/Téléphone', group: 'Factures' },
  // Divers
  { id: 'DIVERS', label: '📦 Divers', group: 'Divers' },
];

const GROUP_COLORS: Record<string, string> = {
  'Courantes': 'bg-blue-100 text-blue-800',
  'Fournisseurs': 'bg-purple-100 text-purple-800',
  'Maintenance': 'bg-orange-100 text-orange-800',
  'Salaires': 'bg-indigo-100 text-indigo-800', // ✅ indigo pour cohérence avec mini-caisse/page.tsx
  'Factures': 'bg-red-100 text-red-800',
  'Divers': 'bg-slate-100 text-slate-800',
};

const PAYMENT_METHODS = ['CASH', 'MOBILE_MONEY', 'CARD', 'CHECK', 'TRANSFER'];

const METHOD_STYLES: Record<string, string> = {
  CASH: 'border-emerald-500 bg-emerald-50 text-emerald-700',
  CHECK: 'border-blue-500 bg-blue-50 text-blue-700',
  TRANSFER: 'border-purple-500 bg-purple-50 text-purple-700',
  MOBILE_MONEY: 'border-amber-500 bg-amber-50 text-amber-700',
  CARD: 'border-indigo-500 bg-indigo-50 text-indigo-700',
};

// ✅ Libellés lisibles pour les modes de paiement
const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: 'Espèces',
  MOBILE_MONEY: 'Mobile Money',
  CARD: 'Carte bancaire',
  CHECK: 'Chèque',
  TRANSFER: 'Virement',
  Espèces: 'Espèces',
  'Mobile Money': 'Mobile Money',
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
  const [bankAccounts, setBankAccounts] = useState<any[]>([]);
  const [selectedBankAccountId, setSelectedBankAccountId] = useState('');

  const [expenseForm, setExpenseForm] = useState({
    category: 'COURSES_URGENTES',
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

  // ✅ Regroupement des catégories par groupe
  const categoriesByGroup = useMemo(() => {
    const groups: Record<string, typeof ALL_CATEGORIES> = {};
    ALL_CATEGORIES.forEach(cat => {
      if (!groups[cat.group]) groups[cat.group] = [];
      groups[cat.group].push(cat);
    });
    return groups;
  }, []);

  // ✅ Helper : libellé lisible d'une catégorie (ID → label)
  const categoryLabel = (catId: string) => {
    const found = ALL_CATEGORIES.find(c => c.id === catId);
    return found ? found.label : catId;
  };

  // ✅ Helper : groupe d'une catégorie
  const categoryGroup = (catId: string) => {
    const found = ALL_CATEGORIES.find(c => c.id === catId);
    return found ? found.group : 'Divers';
  };

  useEffect(() => {
    if (isOpen && siteId) {
      loadData();
      loadStockItems();
      loadBankAccounts();
    }
  }, [isOpen, siteId]);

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
        .order('created_at', { ascending: false })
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
    if (amount <= 0) {
      alert('Le montant doit être supérieur à 0');
      return;
    }

    // ✅ CONTRÔLE STRICT DU SOLDE
    if (amount > balance) {
      const deficit = amount - balance;
      const proceed = confirm(
        `⚠️ SOLDE INSUFFISANT !\n\n` +
        `💰 Solde actuel : ${money(balance)} fcfa\n` +
        `💸 Montant demandé : ${money(amount)} fcfa\n` +
        `❌ Déficit : ${money(deficit)} fcfa\n\n` +
        `Voulez-vous quand même enregistrer cette dépense ?\n` +
        `(La mini caisse passera en solde négatif)`
      );
      if (!proceed) return;
    } else if (amount > balance * 0.8) {
      const remaining = balance - amount;
      const proceed = confirm(
        `⚠️ ATTENTION — Dépense importante\n\n` +
        `💰 Solde actuel : ${money(balance)} fcfa\n` +
        `💸 Montant : ${money(amount)} fcfa\n` +
        `📉 Solde restant : ${money(remaining)} fcfa (${((remaining / balance) * 100).toFixed(1)}%)\n\n` +
        `Pensez à doter la caisse prochainement.\n` +
        `Continuer ?`
      );
      if (!proceed) return;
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
          payment_method: PAYMENT_METHOD_LABELS[expenseForm.payment_method] || expenseForm.payment_method,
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
        const { data: item } = await supabase
          .from('stock_items')
          .select('id, name, current_stock, unit')
          .eq('id', expenseForm.stock_item_id)
          .single();

        if (item) {
          const newStock = Number(item.current_stock || 0) + qty;
          await supabase.from('stock_items').update({ current_stock: newStock }).eq('id', item.id);

          await supabase.from('stock_movements').insert({
            site_id: siteId,
            stock_item_id: item.id,
            movement_type: 'IN',
            quantity: qty,
            reason: `Achat mini caisse: ${expenseForm.description}`,
            performed_by: user?.id,
          });

          alert(
            `✅ Dépense enregistrée et stock mis à jour\n` +
            `📦 +${qty} ${item.name} (${item.unit})\n` +
            `📊 Nouveau stock : ${newStock} ${item.unit}\n` +
            `💰 Nouveau solde caisse : ${money(balance - amount)} fcfa`
          );
        }
      } else {
        alert(`✅ Dépense enregistrée\n💰 Nouveau solde caisse : ${money(balance - amount)} fcfa`);
      }

      setExpenseForm({
        category: 'COURSES_URGENTES',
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

  const handleAddDot = async () => {
    if (!dotForm.amount) {
      alert('Montant obligatoire');
      return;
    }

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

      if (dotForm.payment_method !== 'CASH' && selectedBankAccountId && dotData?.id) {
        const isCheck = dotForm.payment_method === 'CHECK';
        const now = new Date().toISOString();

        const { error: bankErr } = await supabase
          .from('bank_transactions')
          .insert({
            site_id: siteId,
            bank_account_id: selectedBankAccountId,
            reference: dotForm.reference,
            transaction_type: isCheck ? 'CHECK' : 'TRANSFER',
            direction: 'EXPENSE',
            amount: amount,
            counterparty: 'Mini Caisse - Ravitaillement',
            description: `Ravitaillement mini caisse par ${isCheck ? 'chèque' : 'virement'} N° ${dotForm.reference}`,
            transaction_date: new Date().toISOString().split('T')[0],
            status: 'RECONCILED',
            reconciled_at: now,
            source_table: 'mini_cash_dots',
            source_id: dotData.id,
            notes: `🔄 Ravitaillement automatique — Mini caisse dotée de ${money(amount)} fcfa`,
          });

        if (bankErr) {
          console.warn('Transaction bancaire non créée:', bankErr.message);
          alert(`⚠️ Dotation enregistrée mais transaction bancaire échouée : ${bankErr.message}`);
        } else {
          const { data: account } = await supabase
            .from('bank_accounts')
            .select('current_balance')
            .eq('id', selectedBankAccountId)
            .single();

          if (account) {
            const newBankBalance = Number(account.current_balance) - amount;
            await supabase
              .from('bank_accounts')
              .update({ current_balance: newBankBalance })
              .eq('id', selectedBankAccountId);
          }
        }
      }

      const methodLabel = dotForm.payment_method === 'CASH' ? 'espèces'
        : dotForm.payment_method === 'CHECK' ? `chèque N° ${dotForm.reference}`
        : `virement N° ${dotForm.reference}`;

      let successMsg = `✅ Caisse dotée de ${money(amount)} fcfa par ${methodLabel}`;
      if (dotForm.payment_method !== 'CASH') {
        successMsg += `\n🏦 Transaction bancaire créée et AUTO-RAPPROCHÉE\n💰 Compte bancaire débité immédiatement`;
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

  if (!isOpen) return null;

  const balanceStatus = balance <= 0
    ? { color: 'bg-red-50 border-red-300 text-red-900', label: '🚨 SOLDE NÉGATIF — Doter URGEMMENT', icon: '🚨' }
    : balance < 10000
    ? { color: 'bg-orange-50 border-orange-300 text-orange-900', label: '⚠️ Solde faible', icon: '⚠️' }
    : balance < 50000
    ? { color: 'bg-amber-50 border-amber-300 text-amber-900', label: '💡 Solde modéré', icon: '💡' }
    : { color: 'bg-emerald-50 border-emerald-300 text-emerald-900', label: '✅ Solde suffisant', icon: '✅' };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay">
      <div className="app-card-solid w-full max-w-4xl max-h-[90vh] flex flex-col rounded-xl overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-amber-600 to-orange-600 text-white px-6 py-4 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            <Wallet className="w-6 h-6" />
            <div>
              <h2 className="text-xl font-bold">Mini Caisse</h2>
              <p className="text-xs text-amber-100">Tous les décaissements de l'établissement</p>
            </div>
          </div>
          <button onClick={onClose} className="hover:bg-white/20 p-2 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Onglets */}
        <div className="flex gap-2 border-b border-[var(--app-border)] px-6 pt-4 flex-shrink-0">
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
                  : 'app-text-secondary hover:app-text'
              }`}
            >
              <tab.icon className="w-4 h-4" /> {tab.label}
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
                  {/* ✅ Solde avec indicateur visuel */}
                  <div className={`p-6 rounded-xl border-2 ${balanceStatus.color}`}>
                    <div className="flex items-center justify-between mb-2">
                      <div className="text-sm font-medium">Solde actuel</div>
                      <div className="text-2xl">{balanceStatus.icon}</div>
                    </div>
                    <div className="text-4xl font-bold">{money(balance)} FCFA</div>
                    <div className="text-xs mt-2 font-semibold">{balanceStatus.label}</div>
                  </div>

                  {/* ✅ Info : toutes les dépenses passent par ici */}
                  <div className="bg-blue-50 border-2 border-blue-200 rounded-xl p-4">
                    <div className="flex items-start gap-3">
                      <Info className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <h4 className="font-bold text-blue-900 text-sm mb-2">
                          💡 La mini caisse centralise TOUS les paiements
                        </h4>
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-xs">
                          {Object.entries(categoriesByGroup).map(([group, cats]) => (
                            <div key={group}>
                              <div className={`font-semibold mb-1 px-2 py-0.5 rounded inline-block ${GROUP_COLORS[group]}`}>
                                {group}
                              </div>
                              <ul className="space-y-0.5 text-blue-800 ml-1">
                                {cats.slice(0, 4).map(c => (
                                  <li key={c.id}>• {c.label}</li>
                                ))}
                                {cats.length > 4 && (
                                  <li className="text-blue-600 italic">+ {cats.length - 4} autres</li>
                                )}
                              </ul>
                            </div>
                          ))}
                        </div>
                      </div>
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
                    <h3 className="font-bold app-text mb-3 flex items-center gap-2">
                      <TrendingDown className="w-5 h-5 text-red-600" /> Dernières dépenses
                    </h3>
                    {expenses.length === 0 ? (
                      <p className="text-sm app-text-muted text-center py-4">Aucune dépense enregistrée</p>
                    ) : (
                      <div className="space-y-2 max-h-60 overflow-y-auto">
                        {expenses.slice(0, 10).map(exp => (
                          <div
                            key={exp.id}
                            className="bg-[var(--app-card-hover)] border border-[var(--app-border)] rounded-lg p-3 flex items-center justify-between"
                          >
                            <div className="flex-1 min-w-0">
                              <div className="font-medium app-text text-sm truncate">{exp.description}</div>
                              <div className="text-xs app-text-muted mt-0.5 flex items-center gap-2 flex-wrap">
                                <span className={`px-1.5 py-0.5 rounded text-[10px] ${GROUP_COLORS[categoryGroup(exp.category)]}`}>
                                  {categoryLabel(exp.category)}
                                </span>
                                <span>{new Date(exp.expense_date).toLocaleDateString('fr-FR')}</span>
                                {exp.impact_stock && <span className="text-amber-600">📦 Stock</span>}
                                {/* ✅ Badge source si auto-généré */}
                                {exp.auto_generated && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-medium">
                                    {exp.source_table === 'employee_payslips' ? '👤 Salaire' :
                                     exp.source_table === 'expenses' ? '📒 Dépense' :
                                     exp.source_table === 'suppliers' ? '🤝 Fournisseur' : '🤖 Auto'}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="text-right flex-shrink-0 ml-3">
                              <div className="font-bold text-red-600">-{money(exp.amount)} fcfa</div>
                              <div className="text-xs app-text-muted">{exp.payment_method}</div>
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
                  <div className={`p-4 rounded-lg border-2 ${balanceStatus.color}`}>
                    <div className="flex items-center gap-3">
                      <Banknote className="w-6 h-6" />
                      <div className="flex-1">
                        <div className="font-bold">Solde disponible : {money(balance)} fcfa</div>
                        <div className="text-xs mt-0.5">{balanceStatus.label}</div>
                      </div>
                    </div>
                  </div>

                  <h3 className="font-bold app-text flex items-center gap-2">
                    <TrendingDown className="w-5 h-5 text-red-600" /> Nouvelle dépense
                  </h3>

                  <div>
                    <label className="block text-sm font-medium app-text-secondary mb-1">
                      Catégorie de dépense *
                    </label>
                    <select
                      value={expenseForm.category}
                      onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}
                      className="w-full app-input px-3 py-2"
                    >
                      {Object.entries(categoriesByGroup).map(([group, cats]) => (
                        <optgroup key={group} label={`── ${group} ──`}>
                          {cats.map(cat => (
                            <option key={cat.id} value={cat.id}>{cat.label}</option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    {/* ✅ Avertissement si dépense salaire manuelle */}
                    {expenseForm.category === 'Salaires' && (
                      <div className="mt-2 bg-amber-50 border border-amber-200 rounded-lg p-2 text-xs text-amber-800 flex items-start gap-2">
                        <ShieldAlert className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                        <span>
                          Pour un salaire payé en espèces/mobile money, passez par le module <b>Employés → Bulletin de paie</b>.
                          La dépense sera automatiquement créée ici avec le badge <b>👤 Salaire</b>.
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium app-text-secondary mb-1">
                        Montant (FCFA) *
                      </label>
                      <input
                        type="number"
                        value={expenseForm.amount}
                        onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                        placeholder="0"
                        className="w-full app-input px-3 py-2"
                      />
                      {expenseForm.amount && Number(expenseForm.amount) > 0 && (
                        <div className={`text-xs mt-1 font-medium ${
                          Number(expenseForm.amount) > balance
                            ? 'text-red-600'
                            : Number(expenseForm.amount) > balance * 0.8
                            ? 'text-amber-600'
                            : 'text-emerald-600'
                        }`}>
                          {Number(expenseForm.amount) > balance
                            ? `⚠️ Dépassera le solde de ${money(Number(expenseForm.amount) - balance)} fcfa`
                            : `✅ Reste après : ${money(balance - Number(expenseForm.amount))} fcfa`}
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block text-sm font-medium app-text-secondary mb-1">
                        Mode de paiement
                      </label>
                      <select
                        value={expenseForm.payment_method}
                        onChange={(e) => setExpenseForm({ ...expenseForm, payment_method: e.target.value })}
                        className="w-full app-input px-3 py-2"
                      >
                        {PAYMENT_METHODS.map(m => (
                          <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m] || m}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium app-text-secondary mb-1">
                      Description *
                    </label>
                    <input
                      type="text"
                      value={expenseForm.description}
                      onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
                      placeholder="Ex: Paiement facture Orca, Réparation clim chambre 201..."
                      className="w-full app-input px-3 py-2"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium app-text-secondary mb-1">
                        Fournisseur / Bénéficiaire
                      </label>
                      <input
                        type="text"
                        value={expenseForm.provider_name}
                        onChange={(e) => setExpenseForm({ ...expenseForm, provider_name: e.target.value })}
                        placeholder="Nom du fournisseur..."
                        className="w-full app-input px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium app-text-secondary mb-1">
                        N° Reçu / Facture
                      </label>
                      <input
                        type="text"
                        value={expenseForm.receipt_number}
                        onChange={(e) => setExpenseForm({ ...expenseForm, receipt_number: e.target.value })}
                        placeholder="Optionnel"
                        className="w-full app-input px-3 py-2"
                      />
                    </div>
                  </div>

                  <div className="border border-[var(--app-border)] rounded-lg p-4 bg-[var(--app-card-hover)]">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={expenseForm.impact_stock}
                        onChange={(e) => setExpenseForm({ ...expenseForm, impact_stock: e.target.checked })}
                        className="w-4 h-4"
                      />
                      <Package className="w-4 h-4 app-text-secondary" />
                      <span className="text-sm font-medium app-text">Cette dépense impacte le stock</span>
                    </label>
                    {expenseForm.impact_stock && (
                      <div className="mt-3 space-y-3">
                        <div>
                          <label className="block text-xs font-medium app-text-secondary mb-1">Article *</label>
                          <select
                            value={expenseForm.stock_item_id}
                            onChange={(e) => setExpenseForm({ ...expenseForm, stock_item_id: e.target.value })}
                            className="w-full app-input px-3 py-2"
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
                          <label className="block text-xs font-medium app-text-secondary mb-1">
                            Quantité achetée *
                          </label>
                          <input
                            type="number"
                            value={expenseForm.stock_quantity}
                            onChange={(e) => setExpenseForm({ ...expenseForm, stock_quantity: e.target.value })}
                            placeholder="0"
                            className="w-full app-input px-3 py-2"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium app-text-secondary mb-1">Notes</label>
                    <textarea
                      value={expenseForm.notes}
                      onChange={(e) => setExpenseForm({ ...expenseForm, notes: e.target.value })}
                      rows={2}
                      placeholder="Observations supplémentaires..."
                      className="w-full app-input px-3 py-2"
                    />
                  </div>

                  <div className="flex gap-3 pt-2">
                    <button
                      onClick={() => setActiveTab('dashboard')}
                      className="flex-1 bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text border border-[var(--app-border)] font-semibold py-3 rounded-lg"
                    >
                      Annuler
                    </button>
                    <button
                      onClick={handleAddExpense}
                      disabled={loading}
                      className="flex-1 bg-red-600 hover:bg-red-700 disabled:bg-slate-300 text-white font-semibold py-3 rounded-lg flex items-center justify-center gap-2"
                    >
                      {loading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                      Enregistrer la dépense
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'dot' && (
                <div className="space-y-4">
                  <h3 className="font-bold app-text flex items-center gap-2">
                    <Plus className="w-5 h-5 text-emerald-600" /> Dotation de caisse
                  </h3>
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
                    <div className="text-sm text-amber-900">
                      <strong>Solde actuel :</strong> {money(balance)} FCFA
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium app-text-secondary mb-1">
                      Montant à ajouter (FCFA) *
                    </label>
                    <input
                      type="number"
                      value={dotForm.amount}
                      onChange={(e) => setDotForm({ ...dotForm, amount: e.target.value })}
                      placeholder="0"
                      className="w-full app-input px-3 py-2 text-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium app-text-secondary mb-1">
                      Mode de paiement *
                    </label>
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
                              : 'border-[var(--app-border)] app-text-secondary hover:bg-[var(--app-card-hover)]'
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
                        <label className="block text-sm font-medium app-text-secondary mb-1">
                          {dotForm.payment_method === 'CHECK' ? 'N° de chèque *' : 'N° de virement *'}
                        </label>
                        <input
                          type="text"
                          value={dotForm.reference}
                          onChange={(e) => setDotForm({ ...dotForm, reference: e.target.value })}
                          className="w-full app-input px-3 py-2"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium app-text-secondary mb-1">
                          <Landmark className="w-4 h-4 inline mr-1" /> Compte bancaire de dépôt *
                        </label>
                        {bankAccounts.length === 0 ? (
                          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm text-amber-900">
                            ⚠️ Aucun compte bancaire configuré.
                          </div>
                        ) : (
                          <select
                            value={selectedBankAccountId}
                            onChange={(e) => setSelectedBankAccountId(e.target.value)}
                            className="w-full app-input px-3 py-2"
                            required
                          >
                            {bankAccounts.map(acc => (
                              <option key={acc.id} value={acc.id}>
                                🏦 {acc.bank_name} - {acc.account_name} ({acc.account_number})
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </>
                  )}

                  <div>
                    <label className="block text-sm font-medium app-text-secondary mb-1">Notes</label>
                    <textarea
                      value={dotForm.notes}
                      onChange={(e) => setDotForm({ ...dotForm, notes: e.target.value })}
                      rows={2}
                      className="w-full app-input px-3 py-2"
                    />
                  </div>

                  <div className="flex gap-3 pt-2">
                    <button
                      onClick={() => setActiveTab('dashboard')}
                      className="flex-1 bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text border border-[var(--app-border)] font-semibold py-3 rounded-lg"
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
                </div>
              )}

              {activeTab === 'history' && (
                <div className="space-y-4">
                  <h3 className="font-bold app-text flex items-center gap-2">
                    <FileText className="w-5 h-5 app-text-secondary" /> Historique complet
                  </h3>
                  <div className="flex gap-2 flex-wrap">
                    <button
                      onClick={() => setHistoryFilter('all')}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium ${
                        historyFilter === 'all' ? 'bg-slate-900 text-white' : 'bg-[var(--app-card-hover)] app-text'
                      }`}
                    >
                      📋 Tout ({dots.length + expenses.length})
                    </button>
                    <button
                      onClick={() => setHistoryFilter('dots')}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium ${
                        historyFilter === 'dots' ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      💰 Dotations ({dots.length})
                    </button>
                    <button
                      onClick={() => setHistoryFilter('expenses')}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium ${
                        historyFilter === 'expenses' ? 'bg-red-600 text-white' : 'bg-red-50 text-red-700'
                      }`}
                    >
                      💸 Dépenses ({expenses.length})
                    </button>
                  </div>

                  <div className="overflow-x-auto border border-[var(--app-border)] rounded-lg">
                    <table className="w-full text-sm">
                      <thead className="bg-[var(--app-card-hover)] border-b border-[var(--app-border)]">
                        <tr>
                          <th className="px-3 py-2 text-left text-xs font-semibold">Date</th>
                          <th className="px-3 py-2 text-left text-xs font-semibold">Type</th>
                          <th className="px-3 py-2 text-left text-xs font-semibold">Description</th>
                          <th className="px-3 py-2 text-left text-xs font-semibold">Catégorie</th>
                          <th className="px-3 py-2 text-right text-xs font-semibold">Montant</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--app-border)]">
                        {[
                          ...dots.map(d => ({
                            type: 'dot' as const,
                            date: d.dot_date,
                            description: `Dotation (${PAYMENT_METHOD_LABELS[d.payment_method || 'CASH'] || d.payment_method || 'Espèces'})`,
                            category: 'DOTATION',
                            amount: Number(d.amount),
                          })),
                          ...expenses.map(e => ({
                            type: 'expense' as const,
                            date: e.expense_date,
                            description: e.description,
                            category: e.category,
                            amount: Number(e.amount),
                          })),
                        ]
                          .filter(item => historyFilter === 'all' || (historyFilter === 'dots' && item.type === 'dot') || (historyFilter === 'expenses' && item.type === 'expense'))
                          .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                          .map((item, idx) => (
                            <tr
                              key={idx}
                              className={item.type === 'dot' ? 'bg-emerald-50/30' : 'bg-red-50/30'}
                            >
                              <td className="px-3 py-2">
                                {new Date(item.date).toLocaleDateString('fr-FR')}
                              </td>
                              <td className="px-3 py-2">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                                    item.type === 'dot'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-red-100 text-red-800'
                                  }`}
                                >
                                  {item.type === 'dot' ? '💰 Dotation' : '💸 Dépense'}
                                </span>
                              </td>
                              <td className="px-3 py-2 app-text">{item.description}</td>
                              <td className="px-3 py-2">
                                <span className={`text-xs px-2 py-0.5 rounded ${GROUP_COLORS[categoryGroup(item.category)]}`}>
                                  {item.category === 'DOTATION' ? 'Dotation' : categoryLabel(item.category)}
                                </span>
                              </td>
                              <td
                                className={`px-3 py-2 text-right font-bold ${
                                  item.type === 'dot' ? 'text-emerald-600' : 'text-red-600'
                                }`}
                              >
                                {item.type === 'dot' ? '+' : '-'}
                                {money(item.amount)} fcfa
                              </td>
                            </tr>
                          ))}
                      </tbody>
                      <tfoot className="bg-[var(--app-card-hover)] font-bold">
                        <tr>
                          <td colSpan={4} className="px-3 py-2 text-right">SOLDE ACTUEL :</td>
                          <td className={`px-3 py-2 text-right text-lg ${balance >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                            {money(balance)} fcfa
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
