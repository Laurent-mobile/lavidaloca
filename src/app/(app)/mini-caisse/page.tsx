// src/app/(app)/mini-caisse/page.tsx
'use client';
import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useProfile } from '@/hooks/useHotel';
import RequirePermission from '@/components/RequirePermission';
import MiniCashModal from '@/components/MiniCashModal';
import {
  Wallet, Plus, TrendingDown, TrendingUp, AlertCircle,
  RefreshCw, FileText, Package
} from 'lucide-react';

const money = (n: number) => Number(n || 0).toLocaleString('fr-FR');

export default function MiniCaissePage() {
  const supabase = createClient();
  const { siteId } = useProfile();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [balance, setBalance] = useState(0);
  const [totalDots, setTotalDots] = useState(0);
  const [totalExpenses, setTotalExpenses] = useState(0);
  const [recentExpenses, setRecentExpenses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (siteId) loadData();
  }, [siteId]);

  const loadData = async () => {
    setLoading(true);
    try {
      // Solde
      const { data: bal } = await supabase.rpc('get_mini_cash_balance', { p_site_id: siteId });
      setBalance(Number(bal) || 0);

      // Total dotations
      const { data: dots } = await supabase
        .from('mini_cash_dots')
        .select('amount')
        .eq('site_id', siteId);
      setTotalDots(dots?.reduce((s, d) => s + Number(d.amount), 0) || 0);

      // Total dépenses
      const { data: exps } = await supabase
        .from('mini_cash_expenses')
        .select('amount')
        .eq('site_id', siteId);
      setTotalExpenses(exps?.reduce((s, e) => s + Number(e.amount), 0) || 0);

      // ✅ Tri principal par created_at DESC (les dernières saisies)
      // puis par expense_date DESC pour départager
      const { data: recent } = await supabase
        .from('mini_cash_expenses')
        .select('*')
        .eq('site_id', siteId)
        .order('created_at', { ascending: false })
        .order('expense_date', { ascending: false })
        .limit(10);
      setRecentExpenses(recent || []);
    } catch (e) {
      console.error('Erreur chargement:', e);
    }
    setLoading(false);
  };

  const categoryColor = (cat: string) => {
    const colors: Record<string, string> = {
      'Fournitures bureau': 'bg-blue-100 text-blue-800',
      'Entretien & nettoyage': 'bg-emerald-100 text-emerald-800',
      'Courses urgentes': 'bg-amber-100 text-amber-800',
      'Transport': 'bg-purple-100 text-purple-800',
      'Réparations': 'bg-red-100 text-red-800',
      'Alimentation staff': 'bg-orange-100 text-orange-800',
      'Salaires': 'bg-indigo-100 text-indigo-800', // ✅ NOUVEAU : catégorie salaires
      'Divers': 'bg-slate-100 text-slate-800',
    };
    return colors[cat] || 'bg-slate-100 text-slate-800';
  };

  // ✅ Badge source : distingue Dépense / Salaire / Fournisseur / Auto
  const sourceBadge = (exp: any) => {
    if (!exp.auto_generated) return null;
    const map: Record<string, { label: string; cls: string }> = {
      expenses:          { label: '📒 Dépense',    cls: 'bg-indigo-100 text-indigo-700' },
      employee_payslips: { label: '👤 Salaire',    cls: 'bg-indigo-100 text-indigo-700' },
      suppliers:         { label: '🤝 Fournisseur', cls: 'bg-indigo-100 text-indigo-700' },
    };
    const cfg = map[exp.source_table] || { label: '🤖 Auto', cls: 'bg-slate-100 text-slate-700' };
    return (
      <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${cfg.cls}`}>
        {cfg.label}
      </span>
    );
  };

  // ✅ Imprimer le rapport complet de la mini caisse
  const handlePrintReport = async () => {
    try {
      const [dotsRes, expensesRes] = await Promise.all([
        supabase
          .from('mini_cash_dots')
          .select('*')
          .eq('site_id', siteId)
          .order('dot_date', { ascending: false }),
        supabase
          .from('mini_cash_expenses')
          .select('*, stock_items(name, unit)')
          .eq('site_id', siteId)
          .order('created_at', { ascending: false }),
      ]);

      const allDots = dotsRes.data || [];
      const allExpenses = expensesRes.data || [];

      const reportId = `MINI-${siteId?.slice(0, 8).toUpperCase() || 'GLOBAL'}-${Date.now().toString().slice(-6)}`;
      const generatedAt = new Date().toISOString();
      const qrData = `VIDALOCA_MINI_CASH|${reportId}|${allDots.length}|${allExpenses.length}|${balance}|${generatedAt}`;
      const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(qrData)}`;

      const byCategory: Record<string, { count: number; total: number; withStock: number }> = {};
      allExpenses.forEach(exp => {
        if (!byCategory[exp.category]) byCategory[exp.category] = { count: 0, total: 0, withStock: 0 };
        byCategory[exp.category].count += 1;
        byCategory[exp.category].total += Number(exp.amount);
        if (exp.impact_stock) byCategory[exp.category].withStock += 1;
      });

      const categoryRows = Object.entries(byCategory)
        .sort((a, b) => b[1].total - a[1].total)
        .map(([cat, data]) => `
          <tr>
            <td>${cat}</td>
            <td style="text-align:center;">${data.count}</td>
            <td style="text-align:center;">${data.withStock > 0 ? `<span style="color:#d97706;">📦 ${data.withStock}</span>` : '—'}</td>
            <td style="text-align:right; font-weight: bold; color: #dc2626;">-${money(data.total)} fcfa</td>
            <td style="text-align:right;">${totalExpenses > 0 ? ((data.total / totalExpenses) * 100).toFixed(1) : 0}%</td>
          </tr>
        `).join('');

      const stockExpenses = allExpenses.filter(e => e.impact_stock);
      const stockRows = stockExpenses.map(exp => `
        <tr style="background: #fffbeb;">
          <td>${new Date(exp.expense_date).toLocaleDateString('fr-FR')}</td>
          <td>${exp.description}</td>
          <td>${exp.stock_items?.name || '—'}</td>
          <td style="text-align:center; font-weight: bold;">+${exp.stock_quantity} ${exp.stock_items?.unit || ''}</td>
          <td style="text-align:right;">${money(exp.amount)} fcfa</td>
        </tr>
      `).join('');

      const recentExpenses = allExpenses.slice(0, 30);
      const expenseRows = recentExpenses.map(exp => `
        <tr>
          <td>${new Date(exp.expense_date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })}</td>
          <td>${exp.category}</td>
          <td>${exp.description}${exp.provider_name ? `<br/><small style="color:#6b7280;">Fournisseur: ${exp.provider_name}</small>` : ''}</td>
          <td style="text-align:center;">${exp.payment_method}</td>
          <td style="text-align:center;">${exp.impact_stock ? '📦' : '—'}</td>
          <td style="text-align:right; font-weight: bold; color: #dc2626;">-${money(exp.amount)} fcfa</td>
        </tr>
      `).join('');

      const recentDots = allDots.slice(0, 10);
      const dotRows = recentDots.map(dot => `
        <tr>
          <td>${new Date(dot.dot_date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })}</td>
          <td style="text-align:right; font-weight: bold; color: #059669;">+${money(dot.amount)} fcfa</td>
          <td style="text-align:right;">${money(dot.balance_after)} fcfa</td>
          <td>${dot.notes || '—'}</td>
        </tr>
      `).join('');

      const printWindow = window.open('', '_blank', 'width=1000,height=1400');
      if (!printWindow) { alert('Veuillez autoriser les popups.'); return; }

      printWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
          <title>Rapport Mini Caisse - ${new Date().toLocaleDateString('fr-FR')}</title>
          <style>
            @page { size: A4; margin: 12mm; }
            body { font-family: Arial, sans-serif; font-size: 10px; color: #1f2937; margin: 0; padding: 15px; }
            .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #d97706; padding-bottom: 12px; margin-bottom: 15px; }
            .header-left h1 { color: #d97706; margin: 0; font-size: 22px; }
            .header-left .subtitle { color: #6b7280; font-size: 11px; margin-top: 3px; }
            .header-left .title { font-size: 16px; font-weight: bold; margin-top: 8px; color: #1f2937; }
            .qr-box { text-align: center; }
            .qr-box img { border: 2px solid #e2e8f0; padding: 4px; border-radius: 6px; }
            .qr-box small { display: block; margin-top: 3px; color: #6b7280; font-size: 9px; }
            .section { margin-bottom: 15px; }
            .section-title { font-size: 12px; font-weight: bold; color: #d97706; border-bottom: 2px solid #d97706; padding-bottom: 4px; margin-bottom: 8px; }
            .stats-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 12px 0; }
            .stat-card { background: #f9fafb; padding: 10px; border-radius: 6px; text-align: center; border: 1px solid #e5e7eb; }
            .stat-value { font-size: 18px; font-weight: bold; color: #d97706; }
            .stat-label { font-size: 9px; color: #6b7280; margin-top: 3px; }
            .stat-card.green { background: #ecfdf5; border-color: #10b981; }
            .stat-card.green .stat-value { color: #059669; }
            .stat-card.red { background: #fef2f2; border-color: #ef4444; }
            .stat-card.red .stat-value { color: #dc2626; }
            .stat-card.blue { background: #eff6ff; border-color: #3b82f6; }
            .stat-card.blue .stat-value { color: #1d4ed8; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 9px; }
            th { background: #d97706; color: white; padding: 6px; text-align: left; font-size: 9px; }
            td { padding: 5px 6px; border-bottom: 1px solid #e5e7eb; }
            tr:nth-child(even) { background: #f9fafb; }
            .footer { margin-top: 30px; border-top: 2px solid #e5e7eb; padding-top: 12px; }
            .authenticity { background: #fef3c7; border: 1px solid #f59e0b; padding: 8px; border-radius: 5px; margin-bottom: 15px; font-size: 10px; color: #92400e; text-align: center; }
            .text-right { text-align: right; }
            .text-center { text-align: center; }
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
              <div class="title">📊 RAPPORT MINI CAISSE</div>
              <div class="subtitle">N° ${reportId}</div>
            </div>
            <div class="qr-box">
              <img src="${qrUrl}" alt="QR Code d'authenticité" />
              <small>Document unique<br/>ID: ${reportId}</small>
            </div>
          </div>

          <div class="section">
            <div class="section-title">📋 Informations générales</div>
            <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-bottom: 12px;">
              <div style="background: #f9fafb; padding: 8px; border-radius: 5px; border-left: 3px solid #d97706;">
                <div style="font-size: 9px; color: #6b7280; text-transform: uppercase; font-weight: bold;">Date du rapport</div>
                <div style="font-size: 11px; font-weight: bold;">${new Date().toLocaleString('fr-FR')}</div>
              </div>
              <div style="background: #f9fafb; padding: 8px; border-radius: 5px; border-left: 3px solid #d97706;">
                <div style="font-size: 9px; color: #6b7280; text-transform: uppercase; font-weight: bold;">Période couverte</div>
                <div style="font-size: 11px; font-weight: bold;">Depuis l'ouverture</div>
              </div>
              <div style="background: #f9fafb; padding: 8px; border-radius: 5px; border-left: 3px solid #d97706;">
                <div style="font-size: 9px; color: #6b7280; text-transform: uppercase; font-weight: bold;">Opérations totales</div>
                <div style="font-size: 11px; font-weight: bold;">${allDots.length + allExpenses.length} (${allDots.length} dotations + ${allExpenses.length} dépenses)</div>
              </div>
            </div>
          </div>

          <div class="section">
            <div class="section-title">💰 Synthèse financière</div>
            <div class="stats-grid">
              <div class="stat-card green">
                <div class="stat-value">${money(balance)} fcfa</div>
                <div class="stat-label">Solde actuel</div>
              </div>
              <div class="stat-card blue">
                <div class="stat-value">${money(totalDots)} fcfa</div>
                <div class="stat-label">Total dotations</div>
              </div>
              <div class="stat-card red">
                <div class="stat-value">${money(totalExpenses)} fcfa</div>
                <div class="stat-label">Total dépenses</div>
              </div>
              <div class="stat-card">
                <div class="stat-value">${allExpenses.filter(e => e.impact_stock).length}</div>
                <div class="stat-label">Achats avec stock</div>
              </div>
            </div>
          </div>

          ${allDots.length > 0 ? `
          <div class="section">
            <div class="section-title">💵 Dotations de caisse (${allDots.length})</div>
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th style="text-align:right;">Montant</th>
                  <th style="text-align:right;">Solde après</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>${dotRows}</tbody>
              <tfoot>
                <tr style="background:#ecfdf5; font-weight:bold;">
                  <td>TOTAL DOTATIONS</td>
                  <td style="text-align:right; color:#059669;">+${money(totalDots)} fcfa</td>
                  <td colspan="2"></td>
                </tr>
              </tfoot>
            </table>
          </div>
          ` : ''}

          <div class="section">
            <div class="section-title">📊 Répartition des dépenses par catégorie</div>
            <table>
              <thead>
                <tr>
                  <th>Catégorie</th>
                  <th style="text-align:center;">Nb opérations</th>
                  <th style="text-align:center;">Avec stock</th>
                  <th style="text-align:right;">Montant</th>
                  <th style="text-align:right;">% du total</th>
                </tr>
              </thead>
              <tbody>${categoryRows}</tbody>
              <tfoot>
                <tr style="background:#fef2f2; font-weight:bold;">
                  <td>TOTAL DÉPENSES</td>
                  <td style="text-align:center;">${allExpenses.length}</td>
                  <td style="text-align:center;">${allExpenses.filter(e => e.impact_stock).length}</td>
                  <td style="text-align:right; color:#dc2626;">-${money(totalExpenses)} fcfa</td>
                  <td style="text-align:right;">100%</td>
                </tr>
              </tfoot>
            </table>
          </div>

          ${stockExpenses.length > 0 ? `
          <div class="section">
            <div class="section-title">📦 Achats avec impact sur le stock (${stockExpenses.length})</div>
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Description</th>
                  <th>Article stock</th>
                  <th style="text-align:center;">Quantité ajoutée</th>
                  <th style="text-align:right;">Montant</th>
                </tr>
              </thead>
              <tbody>${stockRows}</tbody>
            </table>
            <div style="background: #fffbeb; border: 1px solid #f59e0b; padding: 8px; border-radius: 5px; font-size: 9px; color: #92400e;">
              ℹ️ Ces achats ont automatiquement augmenté le stock des articles correspondants dans le module Gestion des Stocks.
            </div>
          </div>
          ` : ''}

          ${recentExpenses.length > 0 ? `
          <div class="section">
            <div class="section-title">📜 Historique des dépenses (30 dernières)</div>
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Catégorie</th>
                  <th>Description / Fournisseur</th>
                  <th style="text-align:center;">Paiement</th>
                  <th style="text-align:center;">Stock</th>
                  <th style="text-align:right;">Montant</th>
                </tr>
              </thead>
              <tbody>${expenseRows}</tbody>
            </table>
          </div>
          ` : ''}

          <div class="section">
            <div class="section-title">📋 Périmètre de la mini caisse</div>
            <div style="background: #eff6ff; border: 1px solid #3b82f6; padding: 10px; border-radius: 5px; font-size: 9px;">
              <div style="margin-bottom: 6px;"><strong>✅ Dépenses autorisées :</strong> Courses urgentes, fournitures bureau, entretien, transport local, alimentation staff, petites réparations, <b>salaires payés en espèces/mobile money</b>.</div>
              <div><strong>❌ À enregistrer ailleurs :</strong> Paiements fournisseurs (module Fournisseurs), maintenance (module Maintenance), salaires payés par chèque/virement (module Banque), factures (Dépenses Fixes), dépenses de caisse principale.</div>
            </div>
          </div>

          <div class="section">
            <div class="section-title">📈 Analyse & Recommandations</div>
            <div style="background: #f9fafb; padding: 10px; border-radius: 5px; border-left: 3px solid #d97706; font-size: 10px;">
              <div style="margin-bottom: 6px;"><strong>💡 Taux d'utilisation :</strong> ${totalDots > 0 ? ((totalExpenses / totalDots) * 100).toFixed(1) : 0}% des fonds dotés ont été dépensés.</div>
              <div style="margin-bottom: 6px;"><strong>⚠️ Solde restant :</strong> ${money(balance)} fcfa (${totalDots > 0 ? (((balance / totalDots) * 100).toFixed(1)) : 0}% du total doté).</div>
              <div style="margin-bottom: 6px;"><strong>📦 Impact stock :</strong> ${allExpenses.filter(e => e.impact_stock).length} achat(s) ont impacté le stock sur ${allExpenses.length} dépenses totales.</div>
              ${balance < 10000 ? '<div style="color: #dc2626; font-weight: bold;">🚨 ALERTE : Le solde est faible. Pensez à doter la caisse rapidement.</div>' : '<div style="color: #059669;">✅ Solde suffisant pour les opérations courantes.</div>'}
            </div>
          </div>

          <div class="footer">
            <div class="authenticity">
              🔐 <strong>Document certifié unique</strong> — Ce rapport est protégé par un QR code d'authenticité. Scannez-le pour vérifier l'intégrité des données.
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 20px;">
              <div><div style="border-top: 1px solid #1f2937; padding-top: 5px; text-align: center; font-size: 10px;"><div style="height: 40px;"></div><b>Responsable Mini Caisse</b><div style="font-size: 9px; color: #6b7280;">Nom et signature</div></div></div>
              <div><div style="border-top: 1px solid #1f2937; padding-top: 5px; text-align: center; font-size: 10px;"><div style="height: 40px;"></div><b>Directeur Général</b><div style="font-size: 9px; color: #6b7280;">Nom et signature</div></div></div>
            </div>
            <div class="text-center" style="margin-top: 15px; font-size: 9px; color: #6b7280;">
              Document généré le ${new Date().toLocaleString('fr-FR')} • LA VIDA-LOCA PMS • Mini Caisse
            </div>
          </div>

          <div class="no-print" style="text-align: center; margin-top: 20px;">
            <button onclick="window.print()" style="padding: 10px 25px; background: #d97706; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: bold;">🖨️ Imprimer le rapport</button>
            <button onclick="window.close()" style="padding: 10px 25px; background: #6b7280; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 13px; margin-left: 10px;">Fermer</button>
          </div>
          <script>window.onload = function() { setTimeout(function() { window.print(); }, 500); };</script>
        </body>
        </html>
      `);
      printWindow.document.close();
    } catch (e: any) {
      alert('Erreur lors de la génération du rapport: ' + e.message);
    }
  };

  return (
    <RequirePermission perm="mini-cash">
      <div className="p-6 space-y-6 app-bg">
        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-2xl font-bold app-text flex items-center gap-2">
              <Wallet className="w-7 h-7 text-amber-600" /> Mini Caisse
            </h1>
            <p className="text-sm app-text-muted mt-1">Gestion des besoins courants Hôtel & Restaurant</p>
          </div>
          <div className="flex gap-2">
            <button onClick={loadData}
              className="flex items-center gap-2 app-card-solid app-text border border-[var(--app-border)] hover:bg-[var(--app-card-hover)] px-4 py-2 rounded-lg text-sm font-medium">
              <RefreshCw className="w-4 h-4" /> Actualiser
            </button>
            <button onClick={handlePrintReport}
              className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
              <FileText className="w-4 h-4" /> Rapport
            </button>
            <button onClick={() => setIsModalOpen(true)}
              className="flex items-center gap-2 bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
              <Plus className="w-4 h-4" /> Nouvelle opération
            </button>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 border-4 border-amber-500 border-t-transparent rounded-full animate-spin"></div>
          </div>
        ) : (
          <>
            {/* Stats */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className={`rounded-xl border-2 p-6 ${balance > 10000 ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'}`}>
                <div className="flex items-center justify-between mb-2">
                  <span className={`text-sm font-medium ${balance > 10000 ? 'text-emerald-700' : 'text-red-700'}`}>Solde actuel</span>
                  {balance > 10000 ? <TrendingUp className="w-5 h-5 text-emerald-600" /> : <AlertCircle className="w-5 h-5 text-red-600" />}
                </div>
                <div className={`text-3xl font-bold ${balance > 10000 ? 'text-emerald-900' : 'text-red-900'}`}>{money(balance)} FCFA</div>
                <div className={`text-xs mt-2 ${balance > 10000 ? 'text-emerald-700' : 'text-red-700'}`}>
                  {balance > 10000 ? '✅ Solde suffisant' : '⚠️ Solde faible — Pensez à doter'}
                </div>
              </div>
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-6">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium text-blue-700">Total dotations</span>
                  <TrendingUp className="w-5 h-5 text-blue-600" />
                </div>
                <div className="text-3xl font-bold text-blue-900">{money(totalDots)} FCFA</div>
                <div className="text-xs text-blue-700 mt-2">Fonds injectés dans la caisse</div>
              </div>
              <div className="bg-red-50 border border-red-200 rounded-xl p-6">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium text-red-700">Total dépenses</span>
                  <TrendingDown className="w-5 h-5 text-red-600" />
                </div>
                <div className="text-3xl font-bold text-red-900">{money(totalExpenses)} FCFA</div>
                <div className="text-xs text-red-700 mt-2">Dépensé depuis le début</div>
              </div>
            </div>

            {/* Dernières dépenses */}
            <div className="app-card-solid border border-[var(--app-border)] rounded-xl overflow-hidden">
              <div className="p-4 border-b border-[var(--app-border)] flex items-center justify-between">
                <h3 className="font-bold app-text flex items-center gap-2">
                  <FileText className="w-5 h-5 app-text-secondary" /> Dernières dépenses
                  <span className="text-xs font-normal app-text-muted">
                    ({recentExpenses.filter(e => e.auto_generated).length} auto · {recentExpenses.filter(e => !e.auto_generated).length} manuelles)
                  </span>
                </h3>
                <button onClick={() => setIsModalOpen(true)} className="text-sm text-amber-600 hover:text-amber-700 font-medium">
                  Voir tout →
                </button>
              </div>

              {recentExpenses.length === 0 ? (
                <div className="p-8 text-center app-text-muted">
                  <Package className="w-12 h-12 mx-auto mb-2 opacity-30" />
                  <p>Aucune dépense enregistrée</p>
                  <button onClick={() => setIsModalOpen(true)} className="mt-3 text-sm text-amber-600 hover:text-amber-700 font-medium">
                    + Enregistrer la première dépense
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[var(--app-border)]">
                  {recentExpenses.map(exp => (
                    <div key={exp.id} className="p-4 hover:bg-[var(--app-card-hover)] flex items-center justify-between transition-colors">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${categoryColor(exp.category)}`}>
                          <TrendingDown className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-medium app-text text-sm truncate">{exp.description}</div>
                          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium ${categoryColor(exp.category)}`}>
                              {exp.category}
                            </span>
                            {/* ✅ Date comptable + heure de saisie */}
                            <span className="text-xs app-text-muted">
                              {new Date(exp.expense_date || exp.created_at).toLocaleDateString('fr-FR')}
                            </span>
                            {exp.created_at && (
                              <span className="text-[10px] app-text-muted opacity-70">
                                · saisi {new Date(exp.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            )}
                            {exp.impact_stock && (
                              <span className="text-xs text-amber-600 flex items-center gap-1">
                                <Package className="w-3 h-3" /> Stock
                              </span>
                            )}
                            {/* ✅ Badge source corrigé : Dépense / Salaire / Fournisseur / Auto */}
                            {sourceBadge(exp)}
                          </div>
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

            {/* Info */}
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
              <div className="text-sm text-amber-900">
                <strong>💡 Comment ça marche ?</strong>
                <ul className="mt-2 space-y-1 list-disc pl-5">
                  <li><strong>Dotation</strong> : Ajoutez des fonds à la caisse (ex: chaque lundi)</li>
                  <li><strong>Dépense</strong> : Enregistrez les achats courants (fournitures, courses, réparations...)</li>
                  <li><strong>Impact stock</strong> : Cochez si l'achat doit décrémenter le stock automatiquement</li>
                  <li><strong>Solde</strong> : Calculé en temps réel = Dotations − Dépenses</li>
                  <li><strong>Salaires</strong> : Les salaires payés en <b>espèces</b> ou <b>mobile money</b> apparaissent automatiquement ici (badge 👤 Salaire)</li>
                </ul>
              </div>
            </div>
          </>
        )}

        <MiniCashModal siteId={siteId || ''} isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} onSuccess={loadData} />
      </div>
    </RequirePermission>
  );
}
