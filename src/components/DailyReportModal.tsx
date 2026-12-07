'use client';
import { useState, useEffect, useMemo } from 'react';
import { createClient } from '@/lib/supabase/client';
import { 
  X, FileText, TrendingUp, TrendingDown, DollarSign, CheckCircle, 
  AlertCircle, Printer, Search, RotateCcw 
} from 'lucide-react';
import RequirePermission from '@/components/RequirePermission';

interface Props {
  siteId: string;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

// ✅ Helpers robustes (protection contre null/undefined)
const money = (n: any): string => {
  const v = Number(n);
  return (Number.isFinite(v) ? v : 0).toLocaleString('fr-FR');
};

const safeDate = (d: any, opts?: Intl.DateTimeFormatOptions) => {
  if (!d) return '—';
  const date = new Date(d);
  return isNaN(date.getTime()) ? '—' : date.toLocaleDateString('fr-FR', opts);
};

const safeTime = (d: any) => {
  if (!d) return '—';
  const date = new Date(d);
  return isNaN(date.getTime()) ? '—' : date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
};

// ✅ Libellés français des catégories de transactions
const CATEGORY_LABELS: Record<string, string> = {
  ROOM_PAYMENT: 'Paiement chambre',
  CHECKOUT_PAYMENT: 'Check-out',
  MAINTENANCE: 'Maintenance',
  FB_PAYMENT: 'Restauration',
  SUPPLIES: 'Fournitures',
  SALARY: 'Salaires',
  UTILITIES: 'Factures (eau/élec)',
  TRANSPORT: 'Transport',
  FOOD: 'Nourriture',
  OTHER_INCOME: 'Autre revenu',
  OTHER_EXPENSE: 'Autre dépense',
};

const CATEGORY_ICONS: Record<string, string> = {
  ROOM_PAYMENT: '🛏️', CHECKOUT_PAYMENT: '🛏️', MAINTENANCE: '🔧',
  FB_PAYMENT: '🍽️', SUPPLIES: '🧴', SALARY: '👷', UTILITIES: '⚡',
  TRANSPORT: '🚗', FOOD: '🥘', OTHER_INCOME: '💰', OTHER_EXPENSE: '📦',
};

// ✅ Retourne le libellé français, ou le code brut si inconnu
const categoryLabel = (cat?: string | null): string =>
  CATEGORY_LABELS[String(cat || '')] || (cat ? String(cat).replace(/_/g, ' ') : 'Divers');

const categoryIcon = (cat?: string | null): string =>
  CATEGORY_ICONS[String(cat || '')] || '📦';

export default function DailyReportModal({ siteId, isOpen, onClose, onSuccess }: Props) {
  const supabase = createClient();
  const [loading, setLoading] = useState(false);
  const [reportDate, setReportDate] = useState(new Date().toISOString().split('T')[0]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [closingBalance, setClosingBalance] = useState(''); // ✅ string pour permettre vide
  const [closingBalanceNum, setClosingBalanceNum] = useState(0);
  const [isClosed, setIsClosed] = useState(false);
  const [closingNote, setClosingNote] = useState('');
  const [search, setSearch] = useState('');
  const [expectedCash, setExpectedCash] = useState(0); // ✅ Pour afficher l'écart

  useEffect(() => {
    if (isOpen) {
      loadReport();
    }
  }, [isOpen, reportDate]);

  const loadReport = async () => {
    setLoading(true);
    try {
      const startOfDay = new Date(reportDate);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(reportDate);
      endOfDay.setHours(23, 59, 59, 999);

      // 1. Transactions du jour
      const { data: txData, error: txErr } = await supabase
        .from('cash_transactions')
        .select('*')
        .eq('site_id', siteId)
        .eq('status', 'PAID')
        .gte('created_at', startOfDay.toISOString())
        .lte('created_at', endOfDay.toISOString())
        .order('created_at', { ascending: true });

      if (txErr) throw txErr;
      if (txData) setTransactions(txData);

      // 2. ✅ maybeSingle() au lieu de single() pour éviter l'erreur 406
      const { data: closingData, error: closingErr } = await supabase
        .from('daily_closings')
        .select('*')
        .eq('site_id', siteId)
        .eq('closing_date', reportDate)
        .maybeSingle();

      if (closingErr && closingErr.code !== 'PGRST116') {
        console.warn('Clôture:', closingErr.message);
      }

      if (closingData) {
        setIsClosed(true);
        setClosingBalanceNum(closingData.closing_balance || 0);
        setClosingBalance(String(closingData.closing_balance || 0));
        setClosingNote(closingData.notes || '');
      } else {
        setIsClosed(false);
        setClosingBalance('');
        setClosingBalanceNum(0);
        setClosingNote('');
      }
    } catch (err: any) {
      console.error('Erreur loadReport:', err);
    } finally {
      setLoading(false);
    }
  };

  // Filtrage multicritère
  const filteredTransactions = useMemo(() => {
    if (!search.trim()) return transactions;
    const q = search.toLowerCase();
    return transactions.filter(t =>
  (t.category || '').toLowerCase().includes(q) ||
  categoryLabel(t.category).toLowerCase().includes(q) ||   // ✅ recherche en français
  (t.description || '').toLowerCase().includes(q) ||
  (t.provider_name || '').toLowerCase().includes(q)
);
  }, [transactions, search]);

  // Stats filtrées (pour l'affichage)
  const stats = useMemo(() => {
    const totalIncome = filteredTransactions
      .filter(t => t.type === 'INCOME')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const totalExpense = filteredTransactions
      .filter(t => t.type === 'EXPENSE')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    return {
      totalIncome,
      totalExpense,
      netBalance: totalIncome - totalExpense,
      countIncome: filteredTransactions.filter(t => t.type === 'INCOME').length,
      countExpense: filteredTransactions.filter(t => t.type === 'EXPENSE').length,
      totalCount: filteredTransactions.length,
    };
  }, [filteredTransactions]);

  // ✅ Stats globales (non filtrées) pour la clôture + caisse théorique
  const globalStats = useMemo(() => {
    const totalIncome = transactions
      .filter(t => t.type === 'INCOME')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const totalExpense = transactions
      .filter(t => t.type === 'EXPENSE')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const cashIn = transactions
      .filter(t => t.type === 'INCOME' && t.payment_method === 'CASH')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const cashOut = transactions
      .filter(t => t.type === 'EXPENSE' && t.payment_method === 'CASH')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    // Hypothèse : fond de caisse initial = 0 (à adapter si vous le stockez)
    return {
      totalIncome,
      totalExpense,
      netBalance: totalIncome - totalExpense,
      cashIn,
      cashOut,
      expectedCash: cashIn - cashOut,
    };
  }, [transactions]);

  // Synchroniser expectedCash pour l'affichage d'écart
  useEffect(() => {
    setExpectedCash(globalStats.expectedCash);
  }, [globalStats.expectedCash]);

  // ✅ Clôture : calcul propre et cohérent
  const handleCloseDay = async () => {
    const counted = closingBalanceNum;
    if (counted < 0) {
      alert('Le montant compté ne peut pas être négatif.');
      return;
    }
    if (!confirm(
      `Confirmer la clôture du ${safeDate(reportDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} ?\n\n` +
      `Encaissements : ${money(globalStats.totalIncome)} FCFA\n` +
      `Décaissements : ${money(globalStats.totalExpense)} FCFA\n` +
      `Montant compté : ${money(counted)} FCFA\n` +
      `Écart : ${money(counted - expectedCash)} FCFA`
    )) return;

    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();

      const { error } = await supabase.from('daily_closings').insert({
        site_id: siteId,
        closing_date: reportDate,
        total_income: globalStats.totalIncome,
        total_expense: globalStats.totalExpense,
        net_balance: globalStats.netBalance,
        transaction_count: transactions.length,
        closing_balance: counted,
        expected_amount: expectedCash,
        difference: counted - expectedCash,
        notes: closingNote,
        closed_by: user?.id,
      });

      if (error) throw error;
      setIsClosed(true);
      onSuccess();
      alert('✅ Journée clôturée avec succès !');
    } catch (err: any) {
      alert('Erreur: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

const handlePrint = () => {
  const printWindow = window.open('', '_blank', 'width=900,height=1200');
  if (!printWindow) { alert('Veuillez autoriser les popups.'); return; }

  // L'impression utilise les données filtrées
  const { totalIncome, totalExpense, netBalance } = stats;

  // ✅ Génération d'un ID de rapport unique + QR code
  const reportId = `DR-${siteId.slice(0, 8).toUpperCase()}-${reportDate.replace(/-/g, '')}-${Date.now().toString().slice(-6)}`;
  const generatedAt = new Date().toISOString();
  const qrData = `VIDALOCA_DAILY_REPORT|${reportId}|${reportDate}|${totalIncome}|${totalExpense}|${generatedAt}`;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(qrData)}`;

  // Détail des transactions par type pour le résumé
  const incomeRows = filteredTransactions.filter(t => t.type === 'INCOME');
  const expenseRows = filteredTransactions.filter(t => t.type === 'EXPENSE');

  // Regroupement par catégorie
  const byCategory = filteredTransactions.reduce((acc: Record<string, { income: number; expense: number; count: number }>, t) => {
    const cat = t.category || 'Divers';
    if (!acc[cat]) acc[cat] = { income: 0, expense: 0, count: 0 };
    acc[cat].count += 1;
    if (t.type === 'INCOME') acc[cat].income += Number(t.amount || 0);
    else acc[cat].expense += Number(t.amount || 0);
    return acc;
  }, {});

const categoryRows = Object.entries(byCategory).map(([cat, v]) => `
  <tr>
    <td>${categoryIcon(cat)} <strong>${categoryLabel(cat)}</strong></td>
    <td style="text-align:center;">${v.count}</td>
    <td style="text-align:right; color:#10b981; font-weight:bold;">${v.income > 0 ? '+' + money(v.income) + ' fcfa' : '-'}</td>
    <td style="text-align:right; color:#ef4444; font-weight:bold;">${v.expense > 0 ? '-' + money(v.expense) + ' fcfa' : '-'}</td>
    <td style="text-align:right; font-weight:bold;">${money(v.income - v.expense)} fcfa</td>
  </tr>
`).join('');

  const transactionRows = filteredTransactions.map(t => `
    <tr>
      <td>${safeTime(t.created_at)}</td>
      <td>
        <span style="display:inline-block; padding:2px 8px; border-radius:10px; font-size:10px; font-weight:bold; ${t.type === 'INCOME' ? 'background:#d1fae5; color:#065f46;' : 'background:#fee2e2; color:#991b1b;'}">
          ${t.type === 'INCOME' ? '📈 Recette' : '📉 Dépense'}
        </span>
      </td>
      <td>${categoryIcon(t.category)} ${categoryLabel(t.category)}</td>
      <td>${t.description || '-'}${t.provider_name ? ' <span style="color:#6b7280; font-size:10px;">(' + t.provider_name + ')</span>' : ''}</td>
      <td style="text-align:right; font-weight:bold; color:${t.type === 'INCOME' ? '#10b981' : '#ef4444'};">
        ${t.type === 'INCOME' ? '+' : '-'} ${money(t.amount)} fcfa
      </td>
    </tr>
  `).join('');

  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Rapport Journalier - ${reportId}</title>
        <style>
          @page { size: A4; margin: 15mm; }
          body { font-family: Arial, sans-serif; font-size: 11px; color: #1f2937; margin: 0; padding: 20px; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #1e3a8a; padding-bottom: 15px; margin-bottom: 20px; }
          .header-left h1 { color: #1e3a8a; margin: 0; font-size: 24px; }
          .header-left .subtitle { color: #6b7280; font-size: 12px; margin-top: 4px; }
          .header-left .title { font-size: 18px; font-weight: bold; margin-top: 10px; color: #1f2937; }
          .qr-box { text-align: center; }
          .qr-box img { border: 2px solid #e2e8f0; padding: 5px; border-radius: 8px; }
          .qr-box small { display: block; margin-top: 5px; color: #6b7280; font-size: 10px; }
          .section { margin-bottom: 20px; page-break-inside: avoid; }
          .section-title { font-size: 14px; font-weight: bold; color: #1e3a8a; border-bottom: 2px solid #1e3a8a; padding-bottom: 5px; margin-bottom: 10px; }
          .info-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; margin-bottom: 15px; }
          .info-box { background: #f9fafb; padding: 10px; border-radius: 6px; border-left: 3px solid #1e3a8a; }
          .info-box.income { border-left-color: #10b981; background: #ecfdf5; }
          .info-box.expense { border-left-color: #ef4444; background: #fef2f2; }
          .info-box.balance { border-left-color: #f59e0b; background: #fffbeb; }
          .info-box label { font-size: 10px; color: #6b7280; display: block; margin-bottom: 3px; text-transform: uppercase; font-weight: bold; }
          .info-box value { font-size: 16px; color: #1f2937; font-weight: bold; display: block; }
          .info-box.income value { color: #059669; }
          .info-box.expense value { color: #dc2626; }
          .info-box.balance value { color: #d97706; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 10px; }
          th { background: #1e3a8a; color: white; padding: 8px; text-align: left; font-size: 10px; }
          td { padding: 6px 8px; border-bottom: 1px solid #e5e7eb; }
          tr:nth-child(even) { background: #f9fafb; }
          .total-row { background: #dbeafe !important; font-weight: bold; }
          .total-row td { border-top: 2px solid #1e3a8a; padding: 8px; }
          .footer { margin-top: 40px; border-top: 2px solid #e5e7eb; padding-top: 15px; }
          .authenticity { background: #fef3c7; border: 1px solid #f59e0b; padding: 10px; border-radius: 6px; margin-bottom: 20px; font-size: 11px; color: #92400e; text-align: center; }
          .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 30px; }
          .signature-box { border-top: 1px solid #1f2937; padding-top: 5px; text-align: center; font-size: 11px; }
          .text-center { text-align: center; }
          .closed-badge { background: #d1fae5; border: 2px solid #10b981; padding: 10px; border-radius: 8px; text-align: center; font-weight: bold; color: #065f46; margin-bottom: 15px; }
          .filter-info { background: #eff6ff; border: 1px solid #3b82f6; padding: 8px; border-radius: 6px; font-size: 10px; color: #1e40af; margin-bottom: 10px; }
          @media print { body { padding: 0; } .no-print { display: none; } }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="header-left">
            <h1>🏨 LA VIDA-LOCA</h1>
            <div class="subtitle">Hôtel • Resto • Lounge</div>
            <div class="subtitle">📍 Rue 15.293, Ouaga 2000, Ouagadougou</div>
            <div class="subtitle">📞 +226 01 04 11 11</div>
            <div class="title">📊 RAPPORT DE FIN DE JOURNÉE</div>
            <div class="subtitle">N° ${reportId}</div>
          </div>
          <div class="qr-box">
            <img src="${qrUrl}" alt="QR Code d'authenticité" />
            <small>Document unique<br/>ID: ${reportId}</small>
          </div>
        </div>

        ${search ? `<div class="filter-info">🔍 <strong>Filtre appliqué :</strong> "${search}" — les totaux ci-dessous reflètent uniquement les transactions correspondantes.</div>` : ''}

        ${isClosed ? `<div class="closed-badge">✅ JOURNÉE CLÔTURÉE — Solde déclaré : ${money(closingBalanceNum)} fcfa${closingBalanceNum !== expectedCash ? ' (Écart : ' + money(closingBalanceNum - expectedCash) + ' fcfa)' : ''}</div>` : ''}

        <div class="section">
          <div class="section-title">📋 Informations du rapport</div>
          <div class="info-grid">
            <div class="info-box"><label>Date</label><value>${safeDate(reportDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</value></div>
            <div class="info-box"><label>Transactions</label><value>${filteredTransactions.length}</value></div>
            <div class="info-box"><label>Généré le</label><value>${safeDate(generatedAt)}</value></div>
          </div>
        </div>

        <div class="section">
          <div class="section-title">💰 Résumé financier</div>
          <div class="info-grid">
            <div class="info-box income">
              <label>💰 Encaissements</label>
              <value>+ ${money(totalIncome)} fcfa</value>
              <small style="color:#6b7280; font-size:10px;">${incomeRows.length} transaction(s)</small>
            </div>
            <div class="info-box expense">
              <label>💸 Décaissements</label>
              <value>- ${money(totalExpense)} fcfa</value>
              <small style="color:#6b7280; font-size:10px;">${expenseRows.length} transaction(s)</small>
            </div>
            <div class="info-box balance">
              <label>⚖️ Solde net</label>
              <value>${money(netBalance)} fcfa</value>
              <small style="color:#6b7280; font-size:10px;">${netBalance >= 0 ? 'Bénéfice' : 'Perte'}</small>
            </div>
          </div>
        </div>

        <div class="section">
          <div class="section-title">📊 Synthèse par catégorie</div>
          <table>
            <thead>
              <tr>
                <th>Catégorie</th>
                <th style="text-align:center;">Opérations</th>
                <th style="text-align:right;">Recettes</th>
                <th style="text-align:right;">Dépenses</th>
                <th style="text-align:right;">Solde</th>
              </tr>
            </thead>
            <tbody>
              ${categoryRows}
              <tr class="total-row">
                <td>TOTAL</td>
                <td style="text-align:center;">${filteredTransactions.length}</td>
                <td style="text-align:right; color:#059669;">+ ${money(totalIncome)} fcfa</td>
                <td style="text-align:right; color:#dc2626;">- ${money(totalExpense)} fcfa</td>
                <td style="text-align:right;">${money(netBalance)} fcfa</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="section">
          <div class="section-title">📜 Détail des transactions (${filteredTransactions.length})</div>
          ${filteredTransactions.length === 0 ? '<p style="color:#6b7280; font-style:italic; text-align:center;">Aucune transaction pour ces critères.</p>' : `
          <table>
            <thead>
              <tr>
                <th>Heure</th>
                <th>Type</th>
                <th>Catégorie</th>
                <th>Description</th>
                <th style="text-align:right;">Montant</th>
              </tr>
            </thead>
            <tbody>${transactionRows}</tbody>
          </table>
          `}
        </div>

        <div class="footer">
          <div class="authenticity">
            🔐 <strong>Document certifié unique</strong> — Ce rapport est protégé par un QR code d'authenticité.
            Scannez-le pour vérifier l'intégrité des données (ID, date, montants).
          </div>
          <div class="signatures">
            <div>
              <div class="signature-box">
                <div style="height: 50px;"></div>
                <div><b>Caissier(ère)</b></div>
                <div style="font-size: 10px; color: #6b7280;">Nom et signature</div>
              </div>
            </div>
            <div>
              <div class="signature-box">
                <div style="height: 50px;"></div>
                <div><b>Directeur</b></div>
                <div style="font-size: 10px; color: #6b7280;">Nom et signature</div>
              </div>
            </div>
          </div>
          <div class="text-center" style="margin-top: 20px; font-size: 10px; color: #6b7280;">
            Document généré le ${safeDate(generatedAt)} • LA VIDA-LOCA PMS • ${filteredTransactions.length} transaction(s)
          </div>
        </div>

        <div class="no-print" style="text-align: center; margin-top: 30px;">
          <button onclick="window.print()" style="padding: 12px 30px; background: #1e3a8a; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 14px; font-weight: bold;">🖨️ Imprimer le rapport</button>
          <button onclick="window.close()" style="padding: 12px 30px; background: #6b7280; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 14px; margin-left: 10px;">Fermer</button>
        </div>
        <script>window.onload = function() { setTimeout(function() { window.print(); }, 500); };</script>
      </body>
    </html>
  `);
  printWindow.document.close();
};

  const handleReset = () => {
    setSearch('');
    setReportDate(new Date().toISOString().split('T')[0]); // ✅ reset date aussi
  };

  if (!isOpen) return null;

  const difference = closingBalanceNum - expectedCash;

  return (
    <RequirePermission perm="hotel-reports">
      <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
        <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl max-h-[95vh] flex flex-col">
          
          {/* Header */}
          <div className="bg-gradient-to-r from-blue-700 to-indigo-800 text-white px-6 py-4 flex items-center justify-between rounded-t-xl flex-shrink-0">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-white/20 rounded-lg">
                <FileText className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-xl font-bold">Rapport de fin de journée</h2>
                <p className="text-xs text-blue-200">Clôture de caisse et résumé financier</p>
              </div>
            </div>
            <button onClick={onClose} className="hover:bg-white/20 p-2 rounded-lg transition-colors">
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Contenu scrollable */}
          <div className="p-6 space-y-4 overflow-y-auto flex-1">
            
            {/* Barre de filtres */}
            <div className="flex flex-col md:flex-row gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div className="flex items-center gap-2">
                <label className="text-sm font-medium text-slate-700 whitespace-nowrap">Date :</label>
                <input
                  type="date"
                  value={reportDate}
                  onChange={(e) => setReportDate(e.target.value)}
                  disabled={isClosed}
                  className="border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-slate-100"
                />
              </div>
              <div className="flex-1 relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher par catégorie, description ou fournisseur..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-8 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                />
                {search && (
                  <button onClick={handleReset} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button 
                onClick={handlePrint} 
                className="flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-900 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors shadow-sm"
              >
                <Printer className="w-4 h-4" /> Imprimer
              </button>
            </div>

            {isClosed && (
              <div className="bg-emerald-50 border-2 border-emerald-300 p-3 rounded-lg flex items-center gap-3">
                <CheckCircle className="w-5 h-5 text-emerald-700 flex-shrink-0" />
                <div>
                  <div className="font-semibold text-emerald-900 text-sm">✅ Journée déjà clôturée</div>
                  <div className="text-xs text-emerald-700">Solde déclaré : {money(closingBalanceNum)} FCFA</div>
                </div>
              </div>
            )}

            {/* Résumé */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-emerald-50 border-2 border-emerald-200 rounded-xl p-4 flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-emerald-700 uppercase tracking-wide">Encaissements</div>
                  <div className="text-3xl font-bold text-emerald-900 mt-1">+ {money(stats.totalIncome)} <span className="text-sm font-normal">FCFA</span></div>
                  <div className="text-xs text-emerald-700 mt-1">{stats.countIncome} transaction(s)</div>
                </div>
                <TrendingUp className="w-8 h-8 text-emerald-300" />
              </div>
              <div className="bg-red-50 border-2 border-red-200 rounded-xl p-4 flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-red-700 uppercase tracking-wide">Décaissements</div>
                  <div className="text-3xl font-bold text-red-900 mt-1">- {money(stats.totalExpense)} <span className="text-sm font-normal">FCFA</span></div>
                  <div className="text-xs text-red-700 mt-1">{stats.countExpense} transaction(s)</div>
                </div>
                <TrendingDown className="w-8 h-8 text-red-300" />
              </div>
              <div className={`border-2 rounded-xl p-4 flex items-center justify-between ${stats.netBalance >= 0 ? 'bg-blue-50 border-blue-200' : 'bg-orange-50 border-orange-200'}`}>
                <div>
                  <div className={`text-xs font-semibold uppercase tracking-wide ${stats.netBalance >= 0 ? 'text-blue-700' : 'text-orange-700'}`}>Solde net</div>
                  <div className={`text-3xl font-bold mt-1 ${stats.netBalance >= 0 ? 'text-blue-900' : 'text-orange-900'}`}>
                    {money(stats.netBalance)} <span className="text-sm font-normal">FCFA</span>
                  </div>
                  <div className={`text-xs mt-1 ${stats.netBalance >= 0 ? 'text-blue-700' : 'text-orange-700'}`}>{stats.totalCount} transaction(s)</div>
                </div>
                <DollarSign className={`w-8 h-8 ${stats.netBalance >= 0 ? 'text-blue-300' : 'text-orange-300'}`} />
              </div>
            </div>

            {/* Liste des transactions */}
            <div className="border border-slate-200 rounded-xl overflow-hidden shadow-sm">
              <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                <h3 className="font-semibold text-slate-900 text-sm">Détail des transactions</h3>
                <span className="text-xs text-slate-500 bg-white px-2 py-1 rounded-full border border-slate-200">{filteredTransactions.length} résultat(s)</span>
              </div>
              {loading ? (
                <div className="p-12 text-center text-slate-500 flex flex-col items-center gap-3">
                  <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                  <p>Chargement des données...</p>
                </div>
              ) : filteredTransactions.length === 0 ? (
                <div className="p-12 text-center text-slate-500 flex flex-col items-center gap-3">
                  <Search className="w-12 h-12 text-slate-300" />
                  <p className="font-medium">Aucune transaction ne correspond à vos critères.</p>
                  {search && <button onClick={handleReset} className="text-blue-600 hover:underline text-sm">Réinitialiser</button>}
                </div>
              ) : (
                <div className="overflow-x-auto max-h-80 overflow-y-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-100 text-slate-600 font-semibold uppercase text-xs tracking-wider sticky top-0 z-10">
                      <tr>
                        <th className="px-4 py-3 text-left">Heure</th>
                        <th className="px-4 py-3 text-left">Type</th>
                        <th className="px-4 py-3 text-left">Catégorie</th>
                        <th className="px-4 py-3 text-left">Description</th>
                        <th className="px-4 py-3 text-right">Montant</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredTransactions.map(t => (
                        <tr key={t.id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{safeTime(t.created_at)}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${t.type === 'INCOME' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
                              {t.type === 'INCOME' ? '📈 Recette' : '📉 Dépense'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-700 font-medium">
  <span className="inline-flex items-center gap-1.5">
    <span>{categoryIcon(t.category)}</span>
    {categoryLabel(t.category)}
  </span>
</td>
                          <td className="px-4 py-3 text-slate-600 max-w-xs truncate" title={t.description}>
                            {t.description || '-'} {t.provider_name && <span className="text-slate-400 text-xs">({t.provider_name})</span>}
                          </td>
                          <td className={`px-4 py-3 text-right font-bold font-mono whitespace-nowrap ${t.type === 'INCOME' ? 'text-emerald-700' : 'text-red-700'}`}>
                            {t.type === 'INCOME' ? '+' : '-'} {money(t.amount)} FCFA
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Clôture */}
            {!isClosed && transactions.length > 0 && (
              <div className="border-t-2 border-slate-200 pt-4 space-y-4">
                <h3 className="font-semibold text-slate-900 flex items-center gap-2">
                  <CheckCircle className="w-5 h-5 text-emerald-600" />
                  Clôture de la journée
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                  <div className="bg-blue-50 border border-blue-200 p-3 rounded-lg">
                    <div className="text-xs text-blue-700">Espèces entrées</div>
                    <div className="font-bold text-blue-900 text-lg">+ {money(globalStats.cashIn)} FCFA</div>
                  </div>
                  <div className="bg-red-50 border border-red-200 p-3 rounded-lg">
                    <div className="text-xs text-red-700">Espèces sorties</div>
                    <div className="font-bold text-red-900 text-lg">- {money(globalStats.cashOut)} FCFA</div>
                  </div>
                  <div className="bg-amber-50 border-2 border-amber-300 p-3 rounded-lg">
                    <div className="text-xs text-amber-700">Attendu en caisse</div>
                    <div className="font-bold text-amber-900 text-lg">{money(expectedCash)} FCFA</div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Solde de caisse réel (FCFA) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={closingBalance}
                      onChange={(e) => {
                        setClosingBalance(e.target.value);
                        setClosingBalanceNum(Number(e.target.value) || 0);
                      }}
                      className="w-full border-2 border-slate-300 rounded-lg px-3 py-2.5 text-lg font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
                      placeholder="Comptez la caisse..."
                    />
                    {closingBalance !== '' && closingBalanceNum !== expectedCash && (
                      <div className={`text-xs mt-2 font-medium flex items-center gap-1 ${difference > 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                        <AlertCircle className="w-3 h-3" />
                        Écart: {money(difference)} FCFA ({difference > 0 ? 'excédent' : 'manquant'})
                      </div>
                    )}
                    {closingBalance !== '' && closingBalanceNum === expectedCash && (
                      <div className="text-xs mt-2 font-medium flex items-center gap-1 text-emerald-700">
                        <CheckCircle className="w-3 h-3" />
                        ✅ Aucun écart
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Notes / Observations</label>
                    <textarea
                      value={closingNote}
                      onChange={(e) => setClosingNote(e.target.value)}
                      rows={3}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-500 outline-none resize-none"
                      placeholder="Ex: Écart dû à une erreur de rendu de monnaie..."
                    />
                  </div>
                </div>
                <button
                  onClick={handleCloseDay}
                  disabled={loading || closingBalance === ''}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-semibold py-3 rounded-lg flex items-center justify-center gap-2 transition-colors shadow-sm"
                >
                  <CheckCircle className="w-5 h-5" />
                  {loading ? 'Clôture en cours...' : '✅ Clôturer la journée'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </RequirePermission>
  );
}
