'use client';

import { useState, useEffect, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  Calendar, Clock, DollarSign, TrendingUp, TrendingDown,
  Search, Download, Printer, Eye, X, RefreshCw, CheckCircle,
  AlertCircle, CreditCard, Smartphone, Banknote, Receipt, FileText
} from 'lucide-react';

// ✅ Interface mise à jour avec tous les champs nécessaires
interface CashSession {
  id: string;
  session_number?: string;
  opened_at: string;
  closed_at?: string;
  status: 'OPEN' | 'CLOSED';
  opening_balance: number;
  closing_balance?: number;
  expected_closing?: number;
  variance?: number;
  opened_by?: string;
  closed_by?: string;
  total_sales?: number;
  total_expenses?: number;
  cash_sales?: number;
  mobile_sales?: number;
  card_sales?: number;
  notes?: string;
  opened_by_name?: string;
  closed_by_name?: string;
  isOvernight?: boolean;
  opening_float?: number;
  counted_amount?: number;
  expected_amount?: number;
}

export default function HistoriqueCaissesPage() {
  const supabase = createClient();
  const [siteId, setSiteId] = useState<string>('');
  const [sessions, setSessions] = useState<CashSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedSession, setSelectedSession] = useState<CashSession | null>(null);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [sessionDetails, setSessionDetails] = useState<{
    sales: any[];
    expenses: any[];
  }>({ sales: [], expenses: [] });
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsTab, setDetailsTab] = useState<'summary' | 'sales' | 'expenses'>('summary');
  const [pendingPrint, setPendingPrint] = useState(false);

  // ✅ Helper pour formater l'affichage des sessions
  const formatSessionDate = (openedAt: string, closedAt?: string) => {
    const openDate = new Date(openedAt);
    const closeDate = closedAt ? new Date(closedAt) : null;

    const formatDate = (d: Date) => d.toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });

    const formatTime = (d: Date) => d.toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit'
    });

    if (!closeDate) {
      return {
        main: `${formatDate(openDate)}`,
        sub: `Ouverte à ${formatTime(openDate)}`,
        isOvernight: false
      };
    }

    const isSameDay = openDate.toDateString() === closeDate.toDateString();
    const isOvernight = closeDate.getTime() < openDate.getTime();

    if (isSameDay) {
      return {
        main: `${formatDate(openDate)}`,
        sub: `${formatTime(openDate)} → ${formatTime(closeDate)}`,
        isOvernight: false
      };
    }

    return {
      main: `${formatDate(openDate)} → ${formatDate(closeDate)}`,
      sub: `${formatTime(openDate)} → ${formatTime(closeDate)}`,
      isOvernight: true
    };
  };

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

  const pickRel = (rel: any) => (Array.isArray(rel) ? rel[0] : rel) || null;

  // ✅ Charge toutes les ventes et dépenses d'une session donnée
  const loadSessionDetails = async (session: CashSession) => {
    setDetailsLoading(true);
    setDetailsTab('summary');
    try {
      const [payRes, expRes] = await Promise.all([
        supabase
          .from('restaurant_payments')
          .select(`
            id, method, amount, received_amount, change_amount, paid_at,
            restaurant_orders(id, order_number, order_type, restaurant_tables(number), rooms(number))
          `)
          .eq('session_id', session.id)
          .order('paid_at', { ascending: true }),

        supabase
          .from('expenses')
          .select('*')
          .eq('site_id', siteId)
          .eq('subtype', 'CAISSE')
          .gte('created_at', session.opened_at)
          .lte('created_at', session.closed_at || new Date().toISOString())
          .order('created_at', { ascending: true }),
      ]);

      const payments = (payRes.data || []) as any[];

      const orderIds = [
        ...new Set(payments.map(p => pickRel(p.restaurant_orders)?.id).filter(Boolean)),
      ] as string[];

      let itemsByOrder: Record<string, any[]> = {};
      if (orderIds.length > 0) {
        const { data: items } = await supabase
          .from('restaurant_order_items')
          .select('order_id, item_name, quantity, unit_price, total_price')
          .in('order_id', orderIds);
        (items || []).forEach(i => {
          if (!itemsByOrder[i.order_id]) itemsByOrder[i.order_id] = [];
          itemsByOrder[i.order_id].push(i);
        });
      }

      const enrichedSales = payments.map(p => {
        const order = pickRel(p.restaurant_orders);
        const table = order ? pickRel(order.restaurant_tables) : null;
        const room = order ? pickRel(order.rooms) : null;
        const items = itemsByOrder[order?.id] || [];
        return { ...p, order, table, room, items };
      });

      setSessionDetails({ sales: enrichedSales, expenses: expRes.data || [] });
    } catch (err) {
      console.error('Erreur chargement détails session:', err);
    }
    setDetailsLoading(false);
  };

  const loadSessions = useCallback(async () => {
    if (!siteId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      let query = supabase
        .from('cash_sessions')
        .select(`
          *,
          opened_user:profiles!cash_sessions_opened_by_fkey(first_name, last_name),
          closed_user:profiles!cash_sessions_closed_by_fkey(first_name, last_name)
        `)
        .eq('site_id', siteId)
        .order('opened_at', { ascending: false });

      if (startDate) query = query.gte('opened_at', `${startDate}T00:00:00`);
      if (endDate) query = query.lte('opened_at', `${endDate}T23:59:59`);

      const { data: sessionsData, error: sessionsError } = await query;
      if (sessionsError) throw sessionsError;

      if (!sessionsData || sessionsData.length === 0) {
        setSessions([]);
        setLoading(false);
        return;
      }

      const sessionIds = sessionsData.map(s => s.id);
      
      const [paymentsRes, expensesRes] = await Promise.all([
        supabase.from('restaurant_payments')
          .select('session_id, method, amount')
          .in('session_id', sessionIds),
        supabase.from('expenses')
          .select('site_id, subtype, created_at, amount')
          .eq('site_id', siteId)
          .eq('subtype', 'CAISSE')
      ]);

      const paymentsBySession: Record<string, any[]> = {};
      (paymentsRes.data || []).forEach(p => {
        if (!paymentsBySession[p.session_id]) paymentsBySession[p.session_id] = [];
        paymentsBySession[p.session_id].push(p);
      });

      const enrichedSessions = sessionsData.map(session => {
        const payments = paymentsBySession[session.id] || [];
        
        let cash_sales = 0, mobile_sales = 0, card_sales = 0, total_sales = 0;
        payments.forEach((p: any) => {
          const amount = Number(p.amount) || 0;
          total_sales += amount;
          const method = (p.method || '').toUpperCase();
          if (method === 'CASH') cash_sales += amount;
          else if (method === 'MOBILE_MONEY') mobile_sales += amount;
          else if (method === 'CARD') card_sales += amount;
        });

        const sessionExpenses = (expensesRes.data || []).filter(e => 
          new Date(e.created_at) >= new Date(session.opened_at) &&
          new Date(e.created_at) <= new Date(session.closed_at || new Date())
        );
        const total_expenses = sessionExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

        const opening_balance = Number(session.opening_balance ?? session.opening_float ?? 0);
        
        // ✅ On utilise le montant physiquement compté en base
        const counted_amount = Number(session.counted_amount ?? session.closing_balance ?? 0);
        
        // ✅ CALCUL UNIFIÉ DE L'ÉCART (identique à la caisse physique)
        // Théorique = Fond de caisse + Ventes Espèces - Dépenses
        const expected_amount = opening_balance + cash_sales - total_expenses;
        const variance = session.status === 'CLOSED' ? counted_amount - expected_amount : undefined;

        const formatName = (user: any) => {
          if (!user) return '-';
          return `${user.first_name || ''} ${user.last_name || ''}`.trim() || 'Utilisateur inconnu';
        };

        const dateInfo = formatSessionDate(session.opened_at, session.closed_at);

        return {
          ...session,
          opening_balance,
          closing_balance: counted_amount, // On affiche le montant compté
          expected_amount,                 // On sauvegarde le théorique recalculé
          total_sales,
          cash_sales,
          mobile_sales,
          card_sales,
          total_expenses,
          variance,
          opened_by_name: formatName(session.opened_user),
          closed_by_name: formatName(session.closed_user),
          isOvernight: dateInfo.isOvernight,
        };
      });

      setSessions(enrichedSessions);
    } catch (error) {
      console.error('❌ Erreur chargement sessions:', error);
    } finally {
      setLoading(false);
    }
  }, [siteId, startDate, endDate]);

  useEffect(() => {
    const init = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: profile } = await supabase.from('profiles').select('site_id').eq('id', user.id).maybeSingle();
        if (profile) setSiteId(profile.site_id || '');
      }
    };
    init();
  }, []);

  useEffect(() => {
    if (siteId) {
      loadSessions();
    }
  }, [siteId, loadSessions]);

  // ✅ Déclenche l'impression une fois les données chargées
  useEffect(() => {
    if (pendingPrint && !detailsLoading) {
      handlePrintSessionReport();
      setPendingPrint(false);
    }
  }, [pendingPrint, detailsLoading, sessionDetails]);

  const stats = {
    total: sessions.length,
    open: sessions.filter(s => s.status === 'OPEN').length,
    totalSales: sessions.reduce((sum, s) => sum + (s.total_sales || 0), 0),
    totalExpenses: sessions.reduce((sum, s) => sum + (s.total_expenses || 0), 0),
  };

  const filteredSessions = sessions.filter(session => {
    const matchesSearch = search === '' || 
      (session.session_number && session.session_number.toLowerCase().includes(search.toLowerCase())) ||
      (session.notes && session.notes.toLowerCase().includes(search.toLowerCase()));
    
    const matchesStatus = statusFilter === 'ALL' || session.status === statusFilter;
    
    const sessionDate = new Date(session.opened_at);
    const matchesStartDate = !startDate || sessionDate >= new Date(startDate);
    const matchesEndDate = !endDate || sessionDate <= new Date(endDate);
    
    return matchesSearch && matchesStatus && matchesStartDate && matchesEndDate;
  });

  const handleExportCSV = () => {
    const headers = ['Session', 'Date Ouverture', 'Date Fermeture', 'Statut', 'Solde Ouverture', 'Solde Fermeture', 'Écart', 'Ventes Total', 'Ouvert Par', 'Fermé Par'];
    const rows = filteredSessions.map(s => [
      s.session_number || s.id,
      new Date(s.opened_at).toLocaleString('fr-FR'),
      s.closed_at ? new Date(s.closed_at).toLocaleString('fr-FR') : '-',
      s.status === 'OPEN' ? 'Ouverte' : 'Fermée',
      `${(s.opening_balance || 0).toLocaleString('fr-FR')} fcfa`,
      `${(s.closing_balance || 0).toLocaleString('fr-FR')} fcfa`,
      `${(s.variance || 0).toLocaleString('fr-FR')} fcfa`,
      `${(s.total_sales || 0).toLocaleString('fr-FR')} fcfa`,
      s.opened_by_name || '-',
      s.closed_by_name || '-'
    ]);

    const csvContent = [headers, ...rows].map(row => row.join(';')).join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `historique_caisses_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
  };

  const getStatusBadge = (status: string) => {
    if (status === 'OPEN') {
      return <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800">🔵 Ouverte</span>;
    }
    return <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-800">✅ Fermée</span>;
  };

  const getVarianceBadge = (variance: number) => {
    if (variance === 0 || variance === undefined) {
      return <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800"><CheckCircle className="w-3 h-3" /> Équilibré</span>;
    } else if (variance > 0) {
      return <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800"><TrendingUp className="w-3 h-3" /> Excédent: +{variance.toLocaleString('fr-FR')} fcfa</span>;
    } else {
      return <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-red-100 text-red-800"><TrendingDown className="w-3 h-3" /> Déficit: {variance.toLocaleString('fr-FR')} fcfa</span>;
    }
  };

  const handlePrintSessionReport = async () => {
    if (!selectedSession) return;
    
    const printWindow = window.open('', '_blank', 'width=1000,height=1400');
    if (!printWindow) { alert('Veuillez autoriser les popups.'); return; }

    const reportId = `CSH-${siteId.slice(0, 8).toUpperCase()}-${selectedSession.id.slice(0, 8).toUpperCase()}-${Date.now().toString().slice(-6)}`;
    const generatedAt = new Date().toISOString();
    const totalSales = sessionDetails.sales.reduce((s, x) => s + Number(x.amount || 0), 0);
    const totalExpenses = sessionDetails.expenses.reduce((s, x) => s + Number(x.amount || 0), 0);
    const netBalance = totalSales - totalExpenses;
    
    // ✅ RÉCUPÉRATION DES BONS MONTANTS POUR LE RAPPORT
    const openingFloat = Number(selectedSession.opening_balance || 0);
    const cashSales = sessionDetails.sales.filter(s => s.method === 'CASH').reduce((s, x) => s + Number(x.amount || 0), 0);
    const expectedCash = openingFloat + cashSales - totalExpenses; // Théorique
    const countedAmount = Number(selectedSession.closing_balance || 0); // Physique
    const variance = countedAmount - expectedCash; // Écart

    const qrData = `VIDALOCA_CASH_SESSION|${reportId}|${selectedSession.opened_at}|${totalSales}|${totalExpenses}|${generatedAt}`;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(qrData)}`;

    const methodLabels: Record<string, string> = {
      CASH: '💵 Espèces', CARD: '💳 Carte', MOBILE_MONEY: '📱 Mobile',
      ROOM_CHARGE: '🛏️ Chambre', TRANSFER: '🏦 Virement',
    };

    const salesByMethod: Record<string, { count: number; total: number }> = {};
    sessionDetails.sales.forEach(s => {
      const m = s.method || 'OTHER';
      if (!salesByMethod[m]) salesByMethod[m] = { count: 0, total: 0 };
      salesByMethod[m].count += 1;
      salesByMethod[m].total += Number(s.amount || 0);
    });
    const methodRows = Object.entries(salesByMethod).map(([m, v]) => `
      <tr>
        <td>${methodLabels[m] || m}</td>
        <td style="text-align:center;">${v.count}</td>
        <td style="text-align:right; font-weight:bold; color:#059669;">${money(v.total)} FCFA</td>
      </tr>
    `).join('');

    const expByCat: Record<string, { count: number; total: number }> = {};
    sessionDetails.expenses.forEach(e => {
      const c = e.category || 'Divers';
      if (!expByCat[c]) expByCat[c] = { count: 0, total: 0 };
      expByCat[c].count += 1;
      expByCat[c].total += Number(e.amount || 0);
    });
    const catRows = Object.entries(expByCat).map(([c, v]) => `
      <tr>
        <td>${c}</td>
        <td style="text-align:center;">${v.count}</td>
        <td style="text-align:right; font-weight:bold; color:#dc2626;">- ${money(v.total)} FCFA</td>
      </tr>
    `).join('');

    const salesRows = sessionDetails.sales.map(s => {
      const loc = s.room?.number ? `Ch. ${s.room.number}` : s.table?.number ? `Table ${s.table.number}` : 'À emporter';
      const itemsList = (s.items || []).map((i: any) => `${i.item_name} ×${i.quantity}`).join(', ') || '—';
      const isCash = s.method === 'CASH';
      const change = Number(s.change_amount ?? (isCash ? (Number(s.received_amount || 0) - Number(s.amount || 0)) : 0));
      
      return `
        <tr>
          <td>${safeTime(s.paid_at)}</td>
          <td><strong>${s.order?.order_number || '—'}</strong></td>
          <td>${loc}</td>
          <td>${itemsList}</td>
          <td>${methodLabels[s.method] || s.method}</td>
          <td style="text-align:right; font-weight:bold; color:#059669;">${money(s.amount)} FCFA</td>
          <td style="text-align:right; color:#6b7280;">${isCash ? money(s.received_amount) + ' FCFA' : '—'}</td>
          <td style="text-align:right; color:#d97706;">${isCash && change > 0 ? money(change) + ' FCFA' : '—'}</td>
        </tr>
      `;
    }).join('');

    const expRows = sessionDetails.expenses.map(e => `
      <tr>
        <td>${safeTime(e.created_at)}</td>
        <td><strong>${e.category || 'Divers'}</strong></td>
        <td>${e.description || '—'}${e.provider_name ? ` (${e.provider_name})` : ''}</td>
        <td>${e.payment_method || '—'}</td>
        <td style="text-align:right; font-weight:bold; color:#dc2626;">- ${money(e.amount)} FCFA</td>
      </tr>
    `).join('');

    const dateInfo = formatSessionDate(selectedSession.opened_at, selectedSession.closed_at);

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>État de Caisse - ${reportId}</title>
          <style>
            @page { size: A4; margin: 12mm; }
            body { font-family: Arial, sans-serif; font-size: 10px; color: #1f2937; margin: 0; padding: 15px; }
            .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #1e3a8a; padding-bottom: 12px; margin-bottom: 15px; }
            .header-left h1 { color: #1e3a8a; margin: 0; font-size: 22px; }
            .header-left .subtitle { color: #6b7280; font-size: 11px; margin-top: 3px; }
            .header-left .title { font-size: 16px; font-weight: bold; margin-top: 8px; color: #1f2937; }
            .qr-box { text-align: center; }
            .qr-box img { border: 2px solid #e2e8f0; padding: 4px; border-radius: 6px; }
            .qr-box small { display: block; margin-top: 3px; color: #6b7280; font-size: 9px; }
            .section { margin-bottom: 15px; page-break-inside: avoid; }
            .section-title { font-size: 13px; font-weight: bold; color: #1e3a8a; border-bottom: 2px solid #1e3a8a; padding-bottom: 4px; margin-bottom: 8px; }
            .info-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-bottom: 12px; }
            .info-box { background: #f9fafb; padding: 8px; border-radius: 5px; border-left: 3px solid #1e3a8a; }
            .info-box.green { border-left-color: #10b981; background: #ecfdf5; }
            .info-box.red { border-left-color: #ef4444; background: #fef2f2; }
            .info-box.amber { border-left-color: #f59e0b; background: #fffbeb; }
            .info-box label { font-size: 9px; color: #6b7280; display: block; text-transform: uppercase; font-weight: bold; }
            .info-box value { font-size: 13px; color: #1f2937; font-weight: bold; display: block; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 9px; }
            th { background: #1e3a8a; color: white; padding: 6px; text-align: left; font-size: 9px; }
            td { padding: 5px 6px; border-bottom: 1px solid #e5e7eb; }
            tr:nth-child(even) { background: #f9fafb; }
            .total-row { background: #dbeafe !important; font-weight: bold; }
            .total-row td { border-top: 2px solid #1e3a8a; padding: 8px; }
            .footer { margin-top: 30px; border-top: 2px solid #e5e7eb; padding-top: 12px; }
            .authenticity { background: #fef3c7; border: 1px solid #f59e0b; padding: 8px; border-radius: 5px; margin-bottom: 15px; font-size: 10px; color: #92400e; text-align: center; }
            .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 30px; }
            .signature-box { border-top: 1px solid #1f2937; padding-top: 5px; text-align: center; font-size: 10px; }
            .variance-ok { background: #d1fae5; border: 2px solid #10b981; padding: 10px; border-radius: 8px; text-align: center; font-weight: bold; color: #065f46; margin: 10px 0; }
            .variance-bad { background: #fee2e2; border: 2px solid #dc2626; padding: 10px; border-radius: 8px; text-align: center; font-weight: bold; color: #991b1b; margin: 10px 0; }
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
              <div class="title">💰 ÉTAT DE CAISSE - SESSION</div>
              <div class="subtitle">N° ${reportId}</div>
            </div>
            <div class="qr-box">
              <img src="${qrUrl}" alt="QR Code d'authenticité" />
              <small>Document unique<br/>ID: ${reportId}</small>
            </div>
          </div>

          <div class="section">
            <div class="section-title">📋 Informations de la session</div>
            <div class="info-grid">
              <div class="info-box"><label>Date</label><value>${dateInfo.main}</value></div>
              <div class="info-box"><label>Horaires</label><value>${dateInfo.sub}</value></div>
              <div class="info-box"><label>Statut</label><value>${selectedSession.status === 'OPEN' ? '🔵 Ouverte' : '✅ Fermée'}</value></div>
              <div class="info-box"><label>Ouvert par</label><value>${selectedSession.opened_by_name || '—'}</value></div>
              <div class="info-box"><label>Fermé par</label><value>${selectedSession.closed_by_name || '—'}</value></div>
            </div>
          </div>

          <div class="section">
            <div class="section-title">💰 Synthèse financière</div>
            
            <!-- Ligne 1 : Détail du calcul -->
            <div class="info-grid" style="grid-template-columns: 1fr 1fr 1fr 1fr;">
              <div class="info-box"><label>Fond de caisse</label><value>${money(openingFloat)} FCFA</value></div>
              <div class="info-box green"><label>Ventes Totales</label><value>+ ${money(totalSales)} FCFA</value></div>
              <div class="info-box red"><label>Dépenses</label><value>- ${money(totalExpenses)} FCFA</value></div>
              <div class="info-box amber"><label>Théorique Attendu</label><value>${money(expectedCash)} FCFA</value></div>
            </div>

            <!-- Ligne 2 : Comparaison -->
            <div class="info-grid" style="grid-template-columns: 1fr 1fr;">
               <div class="info-box"><label>Montant Compté</label><value>${money(countedAmount)} FCFA</value></div>
               ${variance === 0 
                  ? '<div class="info-box green" style="border-left-color:#10b981;"><label>Écart</label><value style="color:#059669;">✅ 0 FCFA</value></div>'
                  : `<div class="info-box red" style="border-left-color:#ef4444;"><label>Écart</label><value style="color:#dc2626;">⚠️ ${variance > 0 ? '+' : ''}${money(variance)} FCFA</value></div>`
               }
            </div>

            ${variance !== 0 
              ? `<div class="variance-bad">⚠️ ÉCART DE CAISSE : ${variance > 0 ? '+' : ''}${money(variance)} FCFA (${variance > 0 ? 'Excédent' : 'Manquant'})</div>`
              : '<div class="variance-ok">✅ CAISSE ÉQUILIBRÉE</div>'
            }
          </div>

          <div class="section">
            <div class="section-title">💳 Répartition des ventes par mode de paiement</div>
            ${methodRows ? `
            <table>
              <thead><tr><th>Mode</th><th style="text-align:center;">Nb</th><th style="text-align:right;">Montant</th></tr></thead>
              <tbody>
                ${methodRows}
                <tr class="total-row"><td>TOTAL</td><td style="text-align:center;">${sessionDetails.sales.length}</td><td style="text-align:right;">${money(totalSales)} FCFA</td></tr>
              </tbody>
            </table>
            ` : '<p style="color:#6b7280; font-style:italic;">Aucune vente.</p>'}
          </div>

          <div class="section">
            <div class="section-title">📉 Répartition des dépenses par catégorie</div>
            ${catRows ? `
            <table>
              <thead><tr><th>Catégorie</th><th style="text-align:center;">Nb</th><th style="text-align:right;">Montant</th></tr></thead>
              <tbody>
                ${catRows}
                <tr class="total-row"><td>TOTAL</td><td style="text-align:center;">${sessionDetails.expenses.length}</td><td style="text-align:right;">${money(totalExpenses)} FCFA</td></tr>
              </tbody>
            </table>
            ` : '<p style="color:#6b7280; font-style:italic;">Aucune dépense.</p>'}
          </div>

          ${sessionDetails.sales.length > 0 ? `
          <div class="section">
            <div class="section-title">📜 Détail des ventes (${sessionDetails.sales.length})</div>
            <table>
              <thead>
                <tr>
                  <th>Heure</th>
                  <th>Commande</th>
                  <th>Lieu</th>
                  <th>Articles</th>
                  <th>Paiement</th>
                  <th style="text-align:right;">Total à payer</th>
                  <th style="text-align:right;">Reçu du client</th>
                  <th style="text-align:right;">Monnaie rendue</th>
                </tr>
              </thead>
              <tbody>
                ${salesRows}
                <tr class="total-row">
                  <td colspan="5" style="text-align:right;">TOTAL VENTES</td>
                  <td style="text-align:right;">${money(totalSales)} FCFA</td>
                  <td colspan="2"></td>
                </tr>
              </tbody>
            </table>
          </div>
          ` : ''}

          ${sessionDetails.expenses.length > 0 ? `
          <div class="section">
            <div class="section-title">📜 Détail des dépenses (${sessionDetails.expenses.length})</div>
            <table>
              <thead>
                <tr>
                  <th>Heure</th>
                  <th>Catégorie</th>
                  <th>Description</th>
                  <th>Paiement</th>
                  <th style="text-align:right;">Montant</th>
                </tr>
              </thead>
              <tbody>
                ${expRows}
                <tr class="total-row">
                  <td colspan="4" style="text-align:right;">TOTAL DÉPENSES</td>
                  <td style="text-align:right;">- ${money(totalExpenses)} FCFA</td>
                </tr>
              </tbody>
            </table>
          </div>
          ` : ''}

          <div class="footer">
            <div class="authenticity">
              🔐 <strong>Document certifié unique</strong> — Cet état de caisse est protégé par un QR code d'authenticité.
              Scannez-le pour vérifier l'intégrité des données (ID, période, montants).
            </div>
            <div class="signatures">
              <div>
                <div class="signature-box">
                  <div style="height: 50px;"></div>
                  <div><b>Caissier(ère)</b></div>
                  <div style="font-size: 9px; color: #6b7280;">Nom et signature</div>
                </div>
              </div>
              <div>
                <div class="signature-box">
                  <div style="height: 50px;"></div>
                  <div><b>Directeur</b></div>
                  <div style="font-size: 9px; color: #6b7280;">Nom et signature</div>
                </div>
              </div>
            </div>
            <div style="text-align:center; margin-top: 15px; font-size: 9px; color: #6b7280;">
              Document généré le ${new Date().toLocaleString('fr-FR')} • LA VIDA-LOCA PMS • ${sessionDetails.sales.length + sessionDetails.expenses.length} transaction(s)
            </div>
          </div>

          <div class="no-print" style="text-align: center; margin-top: 20px;">
            <button onclick="window.print()" style="padding: 10px 25px; background: #1e3a8a; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: bold;">🖨️ Imprimer l'état de caisse</button>
            <button onclick="window.close()" style="padding: 10px 25px; background: #64748b; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 13px; margin-left: 10px;">Fermer</button>
          </div>
          <script>window.onload = function() { setTimeout(function() { window.print(); }, 500); };</script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="p-4 lg:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Receipt className="w-7 h-7 text-indigo-600" />
            Historique des Caisses
          </h1>
          <p className="text-sm text-slate-500 mt-1">Consultation complète des sessions d'ouverture et fermeture de caisse</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-blue-50 rounded-xl border border-blue-200 p-5 shadow-sm">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-blue-700 mb-1">Sessions Total</p>
              <p className="text-2xl font-bold text-blue-900">{stats.total}</p>
            </div>
            <div className="p-3 bg-blue-100 rounded-lg">
              <Calendar className="w-6 h-6 text-blue-600" />
            </div>
          </div>
        </div>
        <div className="bg-emerald-50 rounded-xl border border-emerald-200 p-5 shadow-sm">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-emerald-700 mb-1">Sessions Ouvertes</p>
              <p className="text-2xl font-bold text-emerald-900">{stats.open}</p>
            </div>
            <div className="p-3 bg-emerald-100 rounded-lg">
              <Clock className="w-6 h-6 text-emerald-600" />
            </div>
          </div>
        </div>
        <div className="bg-purple-50 rounded-xl border border-purple-200 p-5 shadow-sm">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-purple-700 mb-1">Ventes Total</p>
              <p className="text-2xl font-bold text-purple-900">{stats.totalSales.toLocaleString('fr-FR')} fcfa</p>
            </div>
            <div className="p-3 bg-purple-100 rounded-lg">
              <TrendingUp className="w-6 h-6 text-purple-600" />
            </div>
          </div>
        </div>
        <div className="bg-red-50 rounded-xl border border-red-200 p-5 shadow-sm">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-red-700 mb-1">Dépenses Total</p>
              <p className="text-2xl font-bold text-red-900">{stats.totalExpenses.toLocaleString('fr-FR')} fcfa</p>
            </div>
            <div className="p-3 bg-red-100 rounded-lg">
              <DollarSign className="w-6 h-6 text-red-600" />
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-slate-900">Filtres et Recherche</h3>
          <div className="flex gap-2">
            <button onClick={() => { setSearch(''); setStatusFilter('ALL'); setStartDate(''); setEndDate(''); }} className="flex items-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2 rounded-lg text-sm font-medium">
              <RefreshCw className="w-4 h-4" /> Réinitialiser
            </button>
            <button onClick={loadSessions} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
              <RefreshCw className="w-4 h-4" /> Actualiser
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Recherche avancée</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input type="text" placeholder="Rechercher..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Statut</label>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none">
              <option value="ALL">Tous les statuts</option>
              <option value="OPEN">Ouverte</option>
              <option value="CLOSED">Fermée</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Date début</label>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Date fin</label>
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none" />
          </div>
        </div>

        <div className="flex items-center justify-between pt-4 border-t border-slate-200">
          <p className="text-sm text-slate-600 font-medium">{filteredSessions.length} session(s) trouvée(s)</p>
          <button onClick={handleExportCSV} className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
            <Download className="w-4 h-4" /> Exporter CSV
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-6 py-4 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Session</th>
                <th className="px-6 py-4 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Solde Ouverture</th>
                <th className="px-6 py-4 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Solde Fermeture</th>
                <th className="px-6 py-4 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Écart</th>
                <th className="px-6 py-4 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Ventes</th>
                <th className="px-6 py-4 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Utilisateurs</th>
                <th className="px-6 py-4 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center">
                    <div className="flex items-center justify-center gap-2 text-slate-500">
                      <RefreshCw className="w-5 h-5 animate-spin" /> Chargement...
                    </div>
                  </td>
                </tr>
              ) : filteredSessions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-slate-500">Aucune session trouvée</td>
                </tr>
              ) : (
                filteredSessions.map((session) => {
                  const dateInfo = formatSessionDate(session.opened_at, session.closed_at);
              
                  return (
                    <tr key={session.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-start gap-3">
                          <div className={`p-2 rounded-lg ${session.isOvernight ? 'bg-indigo-50' : 'bg-blue-50'}`}>
                            <Calendar className={`w-5 h-5 ${session.isOvernight ? 'text-indigo-600' : 'text-blue-600'}`} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="font-semibold text-slate-900 flex items-center gap-2 flex-wrap">
                              {dateInfo.main}
                              {dateInfo.isOvernight && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700 border border-indigo-200">
                                  🌙 Session de nuit
                                </span>
                              )}
                            </div>
                            <div className="text-sm text-slate-500 mt-1 flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {dateInfo.sub}
                            </div>
                            <div className="flex items-center gap-2 mt-2">
                              {getStatusBadge(session.status)}
                              {session.total_sales && session.total_sales > 0 && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-100 text-emerald-700">
                                  💰 {session.total_sales.toLocaleString('fr-FR')} fcfa
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div>
                          <div className="font-bold text-slate-900">{(session.opening_balance || 0).toLocaleString('fr-FR')} fcfa</div>
                          <div className="text-xs text-slate-500 mt-1">Fond de caisse</div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div>
                          <div className={`font-bold ${session.status === 'CLOSED' ? 'text-slate-900' : 'text-slate-400'}`}>
                            {(session.closing_balance || 0).toLocaleString('fr-FR')} fcfa
                          </div>
                          <div className="text-xs text-slate-500 mt-1">
                            {session.status === 'CLOSED' 
                              ? (session.closing_balance && session.closing_balance > 0 ? 'Compté à la fermeture' : 'Calculé')
                              : 'Session en cours'}
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        {getVarianceBadge(session.variance || 0)}
                      </td>
                      <td className="px-6 py-4">
                        <div className="space-y-2">
                          <div className="flex items-center gap-2 text-sm">
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-100 text-emerald-800 text-xs">
                              <Banknote className="w-3 h-3" /> Espèces
                            </span>
                            <span className="font-semibold text-slate-900">{(session.cash_sales || 0).toLocaleString('fr-FR')} fcfa</span>
                          </div>
                          <div className="flex items-center gap-2 text-sm">
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-purple-100 text-purple-800 text-xs">
                              <Smartphone className="w-3 h-3" /> Mobile
                            </span>
                            <span className="font-semibold text-slate-900">{(session.mobile_sales || 0).toLocaleString('fr-FR')} fcfa</span>
                          </div>
                          {session.card_sales && session.card_sales > 0 && (
                            <div className="flex items-center gap-2 text-sm">
                              <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-100 text-blue-800 text-xs">
                                <CreditCard className="w-3 h-3" /> Carte
                              </span>
                              <span className="font-semibold text-slate-900">{session.card_sales.toLocaleString('fr-FR')} fcfa</span>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="text-sm">
                          <div className="text-slate-500 mb-1">Ouvert par</div>
                          <div className="font-medium text-slate-900">{session.opened_by_name || '-'}</div>
                          
                          {session.closed_by && (
                            <>
                              <div className="text-slate-500 mt-2 mb-1">Fermé par</div>
                              <div className="font-medium text-slate-900">{session.closed_by_name || '-'}</div>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex flex-col gap-2">
                          <button 
                            onClick={() => { 
                              setSelectedSession(session); 
                              setShowDetailsModal(true); 
                              loadSessionDetails(session);
                            }} 
                            className="w-full flex items-center justify-center gap-2 bg-blue-50 hover:bg-blue-100 text-blue-700 px-3 py-2 rounded-lg text-sm font-medium transition-colors"
                          >
                            <Eye className="w-4 h-4" /> Détails
                          </button>
                          
                          {session.status === 'CLOSED' && (
                            <button 
                              onClick={async () => {
                                if (!confirm(`Réimprimer le rapport de la session du ${formatSessionDate(session.opened_at, session.closed_at).main} ?`)) return;
                                setSelectedSession(session);
                                await loadSessionDetails(session);
                                setPendingPrint(true); // Déclenche l'impression via useEffect
                              }}
                              className="w-full flex items-center justify-center gap-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 px-3 py-2 rounded-lg text-sm font-medium transition-colors"
                              title="Réimprimer l'état de caisse complet"
                            >
                              <Printer className="w-4 h-4" /> Réimprimer
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showDetailsModal && selectedSession && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto">
            <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between sticky top-0 z-10">
              <div>
                <h3 className="text-xl font-bold">Détails de la Session</h3>
                <p className="text-sm text-slate-300 mt-1">
                  {formatSessionDate(selectedSession.opened_at, selectedSession.closed_at).main}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button 
                  onClick={handlePrintSessionReport}
                  disabled={detailsLoading}
                  className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-400 disabled:cursor-not-allowed text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                  title={detailsLoading ? 'Chargement des données...' : 'Imprimer l\'état complet de la session'}
                >
                  <Printer className="w-4 h-4" /> 
                  {detailsLoading ? 'Chargement...' : 'Imprimer'}
                </button>
                <button onClick={() => setShowDetailsModal(false)} className="hover:bg-white/20 p-2 rounded-lg">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-6 space-y-6">
              <div className="flex gap-2 border-b border-slate-200">
                <button 
                  onClick={() => setDetailsTab('summary')} 
                  className={`flex items-center gap-2 px-4 py-2 text-sm font-medium transition-colors ${detailsTab === 'summary' ? 'border-b-2 border-indigo-600 text-indigo-600' : 'text-slate-500'}`}
                >
                  <FileText className="w-4 h-4" /> Résumé
                </button>
                <button 
                  onClick={() => setDetailsTab('sales')} 
                  className={`flex items-center gap-2 px-4 py-2 text-sm font-medium transition-colors ${detailsTab === 'sales' ? 'border-b-2 border-emerald-600 text-emerald-600' : 'text-slate-500'}`}
                >
                  <TrendingUp className="w-4 h-4" /> Ventes ({sessionDetails.sales.length})
                </button>
                <button 
                  onClick={() => setDetailsTab('expenses')} 
                  className={`flex items-center gap-2 px-4 py-2 text-sm font-medium transition-colors ${detailsTab === 'expenses' ? 'border-b-2 border-red-600 text-red-600' : 'text-slate-500'}`}
                >
                  <TrendingDown className="w-4 h-4" /> Dépenses ({sessionDetails.expenses.length})
                </button>
              </div>

              {detailsTab === 'summary' && (
                <div className="grid grid-cols-2 gap-6">
                  <div>
                    <h4 className="font-bold text-slate-900 mb-4">Informations Générales</h4>
                    <div className="space-y-3">
                      <div className="flex justify-between py-2 border-b border-slate-100">
                        <span className="text-sm text-slate-600">Statut</span>
                        {getStatusBadge(selectedSession.status)}
                      </div>
                      <div className="flex justify-between py-2 border-b border-slate-100">
                        <span className="text-sm text-slate-600">Ouverte le</span>
                        <span className="font-medium text-sm">{new Date(selectedSession.opened_at).toLocaleString('fr-FR')}</span>
                      </div>
                      <div className="flex justify-between py-2 border-b border-slate-100">
                        <span className="text-sm text-slate-600">Fermée le</span>
                        <span className="font-medium text-sm">{selectedSession.closed_at ? new Date(selectedSession.closed_at).toLocaleString('fr-FR') : '—'}</span>
                      </div>
                      <div className="flex justify-between py-2 border-b border-slate-100">
                        <span className="text-sm text-slate-600">Ouvert par</span>
                        <span className="font-medium">{selectedSession.opened_by_name || '—'}</span>
                      </div>
                      {selectedSession.closed_by_name && (
                        <div className="flex justify-between py-2 border-b border-slate-100">
                          <span className="text-sm text-slate-600">Fermé par</span>
                          <span className="font-medium">{selectedSession.closed_by_name}</span>
                        </div>
                      )}
                    </div>
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900 mb-4">Finances</h4>
                    <div className="space-y-3">
                      <div className="flex justify-between py-2 border-b border-slate-100">
                        <span className="text-sm text-slate-600">Solde Ouverture</span>
                        <span className="font-bold">{money(selectedSession.opening_balance)} fcfa</span>
                      </div>
                      <div className="flex justify-between py-2 border-b border-slate-100">
                        <span className="text-sm text-slate-600">Solde Fermeture</span>
                        <span className="font-bold">{money(selectedSession.closing_balance)} fcfa</span>
                      </div>
                      <div className="flex justify-between py-2 border-b border-slate-100">
                        <span className="text-sm text-slate-600">Écart</span>
                        {getVarianceBadge(selectedSession.variance || 0)}
                      </div>
                      <div className="flex justify-between py-2 border-b border-slate-100">
                        <span className="text-sm text-slate-600">Total Ventes</span>
                        <span className="font-bold text-emerald-700">{money(selectedSession.total_sales)} fcfa</span>
                      </div>
                      <div className="flex justify-between py-2 border-b border-slate-100">
                        <span className="text-sm text-slate-600">Total Dépenses</span>
                        <span className="font-bold text-red-700">{money(selectedSession.total_expenses)} fcfa</span>
                      </div>
                      <div className="flex justify-between py-2 border-b border-slate-100">
                        <span className="text-sm text-slate-600">Nb transactions</span>
                        <span className="font-bold">{sessionDetails.sales.length + sessionDetails.expenses.length}</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {detailsTab === 'sales' && (
              <div>
                {detailsLoading ? (
                  <div className="p-12 text-center">
                    <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
                    <p className="text-slate-500">Chargement des ventes...</p>
                  </div>
                ) : sessionDetails.sales.length === 0 ? (
                  <div className="p-12 text-center text-slate-500">
                    <TrendingUp className="w-12 h-12 mx-auto mb-2 opacity-30" />
                    <p>Aucune vente enregistrée dans cette session.</p>
                  </div>
                ) : (
                  <>
                    <div className="mb-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-2.5 flex flex-wrap gap-x-5 gap-y-1">
                      <span>💰 <b className="text-emerald-700">Total à payer</b> = prix de la vente</span>
                      <span>💵 <b className="text-slate-700">Reçu du client</b> = billet remis (espèces)</span>
                      <span>🪙 <b className="text-amber-700">Monnaie rendue</b> = reçu − total</span>
                    </div>
                    
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">Heure</th>
                            <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">Commande</th>
                            <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">Articles</th>
                            <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">Lieu</th>
                            <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">Paiement</th>
                            <th className="px-3 py-2 text-right text-xs font-semibold text-emerald-700">Total à payer</th>
                            <th className="px-3 py-2 text-right text-xs font-semibold text-slate-600">Reçu du client</th>
                            <th className="px-3 py-2 text-right text-xs font-semibold text-amber-700">Monnaie rendue</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {sessionDetails.sales.map(s => {
                            const methodLabels: Record<string, string> = {
                              CASH: '💵 Espèces', CARD: '💳 Carte', MOBILE_MONEY: '📱 Mobile',
                              ROOM_CHARGE: '🛏️ Chambre', TRANSFER: '🏦 Virement',
                            };
                            const isCash = s.method === 'CASH';
                            const change = Number(s.change_amount ?? (isCash ? (Number(s.received_amount || 0) - Number(s.amount || 0)) : 0));
                            return (
                              <tr key={s.id} className="hover:bg-slate-50">
                                <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{safeTime(s.paid_at)}</td>
                                <td className="px-3 py-2 font-medium text-slate-900">{s.order?.order_number || '—'}</td>
                                <td className="px-3 py-2">
                                  {s.items.length > 0 ? (
                                    <div className="text-xs text-slate-600 max-w-xs">
                                      {s.items.slice(0, 2).map((i: any, idx: number) => (
                                        <div key={idx}>{i.item_name} × {i.quantity}</div>
                                      ))}
                                      {s.items.length > 2 && <div className="text-slate-400">+ {s.items.length - 2} autre(s)</div>}
                                    </div>
                                  ) : <span className="text-slate-400">—</span>}
                                </td>
                                <td className="px-3 py-2 text-xs">
                                  {s.room?.number ? `🛏️ Ch. ${s.room.number}` : s.table?.number ? `🪑 Table ${s.table.number}` : 'À emporter'}
                                </td>
                                <td className="px-3 py-2">
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-blue-100 text-blue-800">
                                    {methodLabels[s.method] || s.method}
                                  </span>
                                </td>
                                <td className="px-3 py-2 text-right font-bold text-emerald-700">{money(s.amount)} fcfa</td>
                                <td className="px-3 py-2 text-right text-slate-600">
                                  {isCash ? `${money(s.received_amount)} fcfa` : <span className="text-slate-300">—</span>}
                                </td>
                                <td className="px-3 py-2 text-right font-medium text-amber-700">
                                  {isCash && change > 0 ? `${money(change)} fcfa` : <span className="text-slate-300">—</span>}
                                </td>
                              </tr>
                            );
                          })}
                          <tr className="bg-emerald-50 font-bold">
                            <td colSpan={5} className="px-3 py-2 text-right text-emerald-900">TOTAL VENTES</td>
                            <td className="px-3 py-2 text-right text-emerald-900">
                              {money(sessionDetails.sales.reduce((s, x) => s + Number(x.amount || 0), 0))} fcfa
                            </td>
                            <td colSpan={2}></td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            )}

              {detailsTab === 'expenses' && (
                <div>
                  {detailsLoading ? (
                    <div className="p-12 text-center">
                      <div className="w-8 h-8 border-4 border-red-500 border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
                      <p className="text-slate-500">Chargement des dépenses...</p>
                    </div>
                  ) : sessionDetails.expenses.length === 0 ? (
                    <div className="p-12 text-center text-slate-500">
                      <TrendingDown className="w-12 h-12 mx-auto mb-2 opacity-30" />
                      <p>Aucune dépense enregistrée dans cette session.</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">Heure</th>
                            <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">Catégorie</th>
                            <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">Description</th>
                            <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">Fournisseur</th>
                            <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">Paiement</th>
                            <th className="px-3 py-2 text-right text-xs font-semibold text-slate-600">Montant</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {sessionDetails.expenses.map(e => (
                            <tr key={e.id} className="hover:bg-slate-50">
                              <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{safeTime(e.created_at)}</td>
                              <td className="px-3 py-2">
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-red-100 text-red-800">
                                  {e.category || 'Divers'}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-slate-900 max-w-xs truncate" title={e.description}>{e.description || '—'}</td>
                              <td className="px-3 py-2 text-slate-600">{e.provider_name || '—'}</td>
                              <td className="px-3 py-2 text-xs text-slate-600">{e.payment_method || '—'}</td>
                              <td className="px-3 py-2 text-right font-bold text-red-700">- {money(e.amount)} fcfa</td>
                            </tr>
                          ))}
                          <tr className="bg-red-50 font-bold">
                            <td colSpan={5} className="px-3 py-2 text-right text-red-900">TOTAL DÉPENSES</td>
                            <td className="px-3 py-2 text-right text-red-900">- {money(sessionDetails.expenses.reduce((s, x) => s + Number(x.amount || 0), 0))} fcfa</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              <div className="flex gap-3 pt-4 border-t border-slate-200">
                <button onClick={() => setShowDetailsModal(false)} className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold py-3 rounded-lg">Fermer</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
