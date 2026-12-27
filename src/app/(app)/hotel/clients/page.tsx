//src/app/(app)/hotel/client/page.tsx
'use client';
import { useState, useEffect } from 'react';
import { useProfile } from '@/hooks/useHotel';
import { createClient } from '@/lib/supabase/client';
import CustomerHistoryModal from '@/components/CustomerHistoryModal';
import CustomerEditModal from '@/components/CustomerEditModal';
import { Users, Search, Loader2, Award, Edit, Plus, Printer, FileText, Download } from 'lucide-react';
import RequirePermission from '@/components/RequirePermission';

// ✅ Tous les champs étendus du client hôtel
const CLIENT_FIELDS = `
  id, first_name, last_name, phone, email, nationality, is_vip, id_number,
  date_of_birth, profession, address, coming_from, going_to, visit_purpose,
  id_issue_date, id_issue_place, transport_mode, vehicle_plate,
  client_signature, data_entry_date
`;

const TRANSPORT_LABELS: Record<string, string> = {
  AVION: '🛫 Avion',
  TRAIN: '🚆 Train',
  VOITURE: '🚗 Voiture',
  BUS: '🚌 Bus',
  MOTO: '🏍️ Moto',
  AUTRE: '❓ Autre',
};

export default function ClientsPage() {
  const { siteId, loading } = useProfile();
  const supabase = createClient();
  const [rows, setRows] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [selId, setSelId] = useState('');
  const [editingCustomer, setEditingCustomer] = useState<any>(null);
  const [showCreate, setShowCreate] = useState(false);

  const loadCustomers = async () => {
    if (!siteId) return;
    const { data } = await supabase
      .from('customers')
      .select(CLIENT_FIELDS)
      .eq('site_id', siteId)
      .order('last_name');
    setRows(data || []);
  };

  useEffect(() => {
    if (!siteId) return;
    loadCustomers();
  }, [siteId]);

  if (loading) return <div className="flex justify-center py-12 app-bg"><Loader2 className="w-8 h-8 text-indigo-600 animate-spin" /></div>;
  if (!siteId) return null;

  const filtered = rows.filter(r => {
    if (!search) return true;
    const s = search.toLowerCase();
    return (
      `${r.first_name} ${r.last_name} ${r.phone || ''} ${r.id_number || ''} ${r.nationality || ''} ${r.vehicle_plate || ''} ${r.profession || ''}`.toLowerCase().includes(s)
    );
  });

  const money = (n: number) => Number(n || 0).toLocaleString('fr-FR');
  const formatDateFr = (d?: string | null) =>
    d ? new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
  const formatDateTimeFr = (d?: string | null) =>
    d ? new Date(d).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

  const computeNights = (checkIn?: string | null, checkOut?: string | null) => {
    if (!checkIn || !checkOut) return 0;
    return Math.max(1, Math.round((new Date(checkOut).getTime() - new Date(checkIn).getTime()) / 86400000));
  };

  // ==================== LISTE PDF ====================
  const handlePrintClientsList = async () => {
    const reportId = `CLT-LIST-${Date.now().toString().slice(-8)}`;
    const generatedAt = new Date().toISOString();
    const qrData = `VIDALOCA_CLIENTS_LIST|${reportId}|${rows.length}|${generatedAt}`;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(qrData)}`;

    const enrichedClients = await Promise.all(
      rows.map(async (c: any) => {
        try {
          const { data: stays } = await supabase
            .from('stays')
            .select('id, check_in_at, check_out_at, nightly_rate, status')
            .eq('customer_id', c.id)
            .order('check_in_at', { ascending: false });

          const { data: charges } = await supabase
            .from('room_charges')
            .select('stay_id, amount')
            .eq('is_voided', false)
            .in('stay_id', (stays || []).map(s => s.id).filter(Boolean));

          const chargesByStay: Record<string, number> = {};
          (charges || []).forEach(ch => {
            chargesByStay[ch.stay_id] = (chargesByStay[ch.stay_id] || 0) + Number(ch.amount || 0);
          });

          const completed = (stays || []).filter(s => s.status === 'CHECKED_OUT');
          const totalSpent = completed.reduce((sum, s) => {
            const nights = computeNights(s.check_in_at, s.check_out_at) || 1;
            return sum + nights * Number(s.nightly_rate || 0) + (chargesByStay[s.id] || 0);
          }, 0);
          const totalNights = completed.reduce((sum, s) => sum + (computeNights(s.check_in_at, s.check_out_at) || 0), 0);
          const lastVisit = stays?.[0]?.check_out_at || stays?.[0]?.check_in_at;

          return {
            ...c,
            _stats: {
              totalStays: completed.length,
              totalNights,
              totalSpent,
              lastVisit,
              isVip: c.is_vip || false,
            },
          };
        } catch {
          return { ...c, _stats: { totalStays: 0, totalNights: 0, totalSpent: 0, lastVisit: null, isVip: c.is_vip } };
        }
      })
    );

    enrichedClients.sort((a, b) => {
      if (a._stats.isVip !== b._stats.isVip) return a._stats.isVip ? -1 : 1;
      return b._stats.totalSpent - a._stats.totalSpent;
    });

    const totalClients = enrichedClients.length;
    const totalVip = enrichedClients.filter(c => c._stats.isVip).length;
    const totalRevenue = enrichedClients.reduce((s, c) => s + c._stats.totalSpent, 0);
    const totalNightsSold = enrichedClients.reduce((s, c) => s + c._stats.totalNights, 0);

    const clientRows = enrichedClients.map((c, i) => `
      <tr ${c._stats.isVip ? 'style="background:#fef3c7;"' : ''}>
        <td>${i + 1}</td>
        <td><strong>${c.last_name || ''} ${c.first_name || ''}</strong>${c._stats.isVip ? ' 👑' : ''}</td>
        <td>${c.phone || '—'}</td>
        <td>${c.id_number || '—'}</td>
        <td>${c.nationality || '—'}</td>
        <td>${c.profession || '—'}</td>
        <td style="text-align:center;">${c._stats.totalStays}</td>
        <td style="text-align:center;">${c._stats.totalNights}</td>
        <td style="text-align:right; font-weight:bold;">${money(c._stats.totalSpent)} fcfa</td>
        <td>${formatDateFr(c._stats.lastVisit)}</td>
      </tr>
    `).join('');

    const printWindow = window.open('', '_blank', 'width=1100,height=1400');
    if (!printWindow) { alert('Veuillez autoriser les popups.'); return; }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Liste des Clients - ${reportId}</title>
        <style>
          @page { size: A4 landscape; margin: 12mm; }
          body { font-family: Arial, sans-serif; font-size: 10px; color: #1f2937; margin: 0; padding: 15px; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #7c3aed; padding-bottom: 12px; margin-bottom: 15px; }
          .header-left h1 { color: #7c3aed; margin: 0; font-size: 22px; }
          .header-left .subtitle { color: #6b7280; font-size: 11px; margin-top: 3px; }
          .header-left .title { font-size: 16px; font-weight: bold; margin-top: 8px; color: #1f2937; }
          .qr-box { text-align: center; }
          .qr-box img { border: 2px solid #e2e8f0; padding: 4px; border-radius: 6px; }
          .qr-box small { display: block; margin-top: 3px; color: #6b7280; font-size: 9px; }
          .stats-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 12px 0; }
          .stat-card { background: #f9fafb; padding: 10px; border-radius: 6px; text-align: center; border: 1px solid #e5e7eb; }
          .stat-value { font-size: 18px; font-weight: bold; color: #7c3aed; }
          .stat-label { font-size: 9px; color: #6b7280; margin-top: 3px; }
          .stat-card.vip { background: #fef3c7; border-color: #f59e0b; }
          .stat-card.vip .stat-value { color: #b45309; }
          .stat-card.green { background: #ecfdf5; border-color: #10b981; }
          .stat-card.green .stat-value { color: #059669; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 9px; }
          th { background: #7c3aed; color: white; padding: 6px; text-align: left; font-size: 9px; }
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
            <div class="title">👥 LISTE DES CLIENTS</div>
            <div class="subtitle">N° ${reportId}</div>
          </div>
          <div class="qr-box">
            <img src="${qrUrl}" alt="QR Code" />
            <small>Document unique<br/>ID: ${reportId}</small>
          </div>
        </div>

        <div class="stats-grid">
          <div class="stat-card"><div class="stat-value">${totalClients}</div><div class="stat-label">Clients totaux</div></div>
          <div class="stat-card vip"><div class="stat-value">${totalVip} 👑</div><div class="stat-label">Clients VIP</div></div>
          <div class="stat-card"><div class="stat-value">${totalNightsSold}</div><div class="stat-label">Nuits vendues</div></div>
          <div class="stat-card green"><div class="stat-value">${money(totalRevenue)} fcfa</div><div class="stat-label">CA total</div></div>
        </div>

        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Nom complet</th>
              <th>Téléphone</th>
              <th>Pièce d'identité</th>
              <th>Nationalité</th>
              <th>Profession</th>
              <th style="text-align:center;">Séjours</th>
              <th style="text-align:center;">Nuits</th>
              <th style="text-align:right;">CA Total</th>
              <th>Dernière visite</th>
            </tr>
          </thead>
          <tbody>${clientRows}</tbody>
          <tfoot>
            <tr style="background:#ede9fe; font-weight:bold;">
              <td colspan="6">TOTAL (${totalClients} client(s))</td>
              <td style="text-align:center;">${enrichedClients.reduce((s, c) => s + c._stats.totalStays, 0)}</td>
              <td style="text-align:center;">${totalNightsSold}</td>
              <td style="text-align:right;">${money(totalRevenue)} fcfa</td>
              <td></td>
            </tr>
          </tfoot>
        </table>

        <div class="footer">
          <div class="authenticity">
            🔐 <strong>Document certifié unique</strong> — Cette liste est protégée par un QR code d'authenticité.
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 20px;">
            <div><div style="border-top: 1px solid #1f2937; padding-top: 5px; text-align: center; font-size: 10px;"><div style="height: 40px;"></div><b>Réceptionniste</b><div style="font-size: 9px; color: #6b7280;">Nom et signature</div></div></div>
            <div><div style="border-top: 1px solid #1f2937; padding-top: 5px; text-align: center; font-size: 10px;"><div style="height: 40px;"></div><b>Directeur</b><div style="font-size: 9px; color: #6b7280;">Nom et signature</div></div></div>
          </div>
          <div class="text-center" style="margin-top: 15px; font-size: 9px; color: #6b7280;">
            Document généré le ${formatDateTimeFr(generatedAt)} • LA VIDA-LOCA PMS
          </div>
        </div>

        <div class="no-print" style="text-align: center; margin-top: 20px;">
          <button onclick="window.print()" style="padding: 10px 25px; background: #7c3aed; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: bold;">🖨️ Imprimer la liste</button>
          <button onclick="window.close()" style="padding: 10px 25px; background: #6b7280; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 13px; margin-left: 10px;">Fermer</button>
        </div>
        <script>window.onload = function() { setTimeout(function() { window.print(); }, 500); };</script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  // ==================== FICHE DÉTAIL PDF ====================
// ==================== FICHE DÉTAIL PDF (A4 PORTRAIT COMPACT) ====================
const handlePrintClientDetail = async (client: any) => {
  const reportId = `CLT-${String(client.id).slice(0, 8).toUpperCase()}`;
  const generatedAt = new Date().toISOString();
  const qrData = `VIDALOCA_CLIENT|${reportId}|${client.last_name || ''}|${client.id_number || ''}|${generatedAt}`;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=${encodeURIComponent(qrData)}`;

  let stays: any[] = [];
  let reservations: any[] = [];
  const chargesByStay: Record<string, number> = {};

  try {
    const { data: s, error: staysErr } = await supabase
      .from('stays')
      .select(`
        id, check_in_at, check_out_at, nightly_rate, folio_balance, status,
        rooms (number, room_categories (code, name)),
        reservations (number, check_in_date, check_out_date, total_amount)
      `)
      .eq('customer_id', client.id)
      .order('check_in_at', { ascending: false });

    if (staysErr) throw staysErr;
    stays = s || [];

    const { data: r } = await supabase
      .from('reservations')
      .select(`
        id, number, check_in_date, check_out_date, status, total_amount,
        rooms(number),
        stays!reservation_id(id, check_in_at, check_out_at, nightly_rate)
      `)
      .eq('customer_id', client.id)
      .order('check_in_date', { ascending: false });
    reservations = r || [];

    if (stays.length > 0) {
      const { data: ch, error: chErr } = await supabase
        .from('room_charges')
        .select('stay_id, amount')
        .eq('is_voided', false)
        .in('stay_id', stays.map(x => x.id));
      if (!chErr) {
        (ch || []).forEach(c => {
          chargesByStay[c.stay_id] = (chargesByStay[c.stay_id] || 0) + Number(c.amount || 0);
        });
      }
    }
  } catch (e: any) {
    console.error('Erreur fiche client:', e);
    alert(`⚠️ Impossible de charger l'historique : ${e?.message || 'erreur inconnue'}`);
    return;
  }

  const pick = (rel: any) => (Array.isArray(rel) ? rel[0] : rel) || null;

  const enrichedStays = stays.map(s => {
    const room = pick(s.rooms);
    const res = pick(s.reservations);
    const nights =
      computeNights(s.check_in_at, s.check_out_at) ||
      computeNights(res?.check_in_date, res?.check_out_date) ||
      1;
    const roomTotal = nights * Number(s.nightly_rate || 0);
    const extras = chargesByStay[s.id] || 0;
    return { ...s, room, res, nights, roomTotal, extras, spent: roomTotal + extras };
  });

  const completed = enrichedStays.filter(s => s.status === 'CHECKED_OUT');
  const inHouse = enrichedStays.find(s => s.status === 'IN_HOUSE');
  const totalSpent = completed.reduce((sum, x) => sum + x.spent, 0);
  const totalNights = completed.reduce((sum, x) => sum + x.nights, 0);
  const avgPerNight = totalNights > 0 ? totalSpent / totalNights : 0;

  const transportLabel = client.transport_mode ? (TRANSPORT_LABELS[client.transport_mode] || client.transport_mode) : '—';

  // ✅ Limiter l'historique à 10 séjours pour tenir sur 1 page
  const recentStays = enrichedStays.slice(0, 10);
  const hasMoreStays = enrichedStays.length > 10;

  const stayRows = recentStays.map(s => {
    const statusColor = s.status === 'CHECKED_OUT' ? '#059669' : s.status === 'IN_HOUSE' ? '#2563eb' : '#64748b';
    const statusLabel = s.status === 'CHECKED_OUT' ? '✅' : s.status === 'IN_HOUSE' ? '🏨' : '•';
    return `
      <tr>
        <td>${formatDateFr(s.check_in_at)}</td>
        <td>${s.check_out_at ? formatDateFr(s.check_out_at) : '—'}</td>
        <td>Ch. ${s.room?.number || '—'}${s.room?.room_categories?.code ? ` (${s.room.room_categories.code})` : ''}</td>
        <td style="text-align:center;">${s.nights}</td>
        <td style="text-align:right;">${money(s.roomTotal)}</td>
        <td style="text-align:right;">${money(s.extras)}</td>
        <td style="text-align:right; font-weight:bold;">${money(s.spent)}</td>
        <td style="text-align:center; color:${statusColor}; font-weight:bold;">${statusLabel}</td>
      </tr>
    `;
  }).join('');

  const RES_STATUS: Record<string, string> = {
    CONFIRMED: 'Confirmée', CHECKED_IN: 'En séjour', CHECKED_OUT: 'Terminée',
    CANCELLED: 'Annulée', NO_SHOW: 'Non présenté',
  };

  // ✅ Limiter les réservations à 3 dernières
  const recentReservations = reservations.slice(0, 3);

  const resRows = recentReservations.map((res: any) => {
    const stay = Array.isArray(res.stays) ? res.stays[0] : res.stays;
    let realAmount: number | null = null;
    if (stay?.check_in_at && stay?.check_out_at) {
      const realNights = computeNights(stay.check_in_at, stay.check_out_at);
      realAmount = realNights * Number(stay.nightly_rate || 0) + (chargesByStay[stay.id] || 0);
    }
    const hasGap = realAmount !== null && Math.abs(realAmount - Number(res.total_amount || 0)) > 1;
    return `
      <tr ${hasGap ? 'style="background:#fffbeb;"' : ''}>
        <td>${res.number}</td>
        <td>${formatDateFr(res.check_in_date)} → ${formatDateFr(res.check_out_date)}</td>
        <td>${res.rooms?.number ? `Ch. ${res.rooms.number}` : '—'}</td>
        <td style="text-align:right;">${money(res.total_amount)}</td>
        <td style="text-align:right; font-weight:bold;">
          ${realAmount !== null ? `${money(realAmount)}${hasGap ? ' ⚠️' : ''}` : '—'}
        </td>
        <td>${RES_STATUS[res.status] || res.status}</td>
      </tr>
    `;
  }).join('');

  const printWindow = window.open('', '_blank', 'width=900,height=1200');
  if (!printWindow) { alert('Veuillez autoriser les popups.'); return; }

  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Fiche Client - ${client.last_name} ${client.first_name}</title>
      <style>
        @page { size: A4 portrait; margin: 8mm; }
        * { box-sizing: border-box; }
        body { font-family: Arial, sans-serif; font-size: 9px; color: #1f2937; margin: 0; padding: 0; line-height: 1.25; }

        /* Header compact */
        .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #7c3aed; padding-bottom: 5px; margin-bottom: 6px; }
        .header-left { display: flex; align-items: center; gap: 8px; }
        .header-left h1 { color: #7c3aed; margin: 0; font-size: 14px; line-height: 1; }
        .header-left .subtitle { color: #6b7280; font-size: 7px; line-height: 1.2; }
        .header-left .title { font-size: 11px; font-weight: bold; color: #1f2937; margin-left: 6px; padding-left: 6px; border-left: 1.5px solid #d1d5db; }
        .qr-box { text-align: center; }
        .qr-box img { border: 1.5px solid #e2e8f0; padding: 2px; border-radius: 4px; }
        .qr-box small { display: block; color: #6b7280; font-size: 6px; margin-top: 1px; }

        /* Nom du client */
        .client-name { font-size: 13px; font-weight: bold; color: #1f2937; margin-bottom: 4px; padding: 4px 6px; background: #f9fafb; border-radius: 4px; border-left: 3px solid #7c3aed; }
        .vip-badge { background: linear-gradient(135deg, #f59e0b, #d97706); color: white; padding: 1px 6px; border-radius: 8px; font-weight: bold; font-size: 7px; margin-left: 5px; vertical-align: middle; }

        /* Sections */
        .section { margin-bottom: 6px; }
        .section-title { font-size: 9.5px; font-weight: bold; color: #7c3aed; border-bottom: 1.5px solid #7c3aed; padding-bottom: 2px; margin-bottom: 3px; }

        /* Grille 2 colonnes pour les infos */
        .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 4px; }
        .info-box { background: #f9fafb; padding: 2px 5px; border-radius: 2px; border-left: 2px solid #7c3aed; }
        .info-box label { font-size: 6.5px; color: #6b7280; display: block; text-transform: uppercase; font-weight: bold; line-height: 1; }
        .info-box value { font-size: 8.5px; color: #1f2937; font-weight: bold; display: block; line-height: 1.25; }
        .info-box.full { grid-column: 1 / -1; }

        /* Stats en ligne */
        .stats-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 3px; margin-bottom: 5px; }
        .stat-card { background: #f9fafb; padding: 4px; border-radius: 3px; text-align: center; border: 1px solid #e5e7eb; }
        .stat-value { font-size: 13px; font-weight: bold; color: #7c3aed; line-height: 1.1; }
        .stat-label { font-size: 6.5px; color: #6b7280; margin-top: 1px; }
        .stat-card.green { background: #ecfdf5; border-color: #10b981; }
        .stat-card.green .stat-value { color: #059669; }

        /* Bandeau séjour en cours */
        .inhouse { background: #dbeafe; padding: 4px 6px; border-radius: 3px; border-left: 3px solid #2563eb; font-size: 8px; margin-bottom: 4px; }
        .inhouse b { color: #1e40af; }

        /* Notes */
        .notes { background: #fef3c7; padding: 4px 6px; border-radius: 3px; border-left: 2px solid #f59e0b; font-style: italic; color: #92400e; font-size: 8px; margin-bottom: 4px; }

        /* Tables compactes */
        table { width: 100%; border-collapse: collapse; font-size: 7.5px; margin-bottom: 4px; }
        th { background: #7c3aed; color: white; padding: 2.5px 3px; text-align: left; font-size: 7px; font-weight: bold; }
        td { padding: 2px 3px; border-bottom: 1px solid #e5e7eb; }
        tr:nth-child(even) { background: #f9fafb; }
        tfoot tr { background: #ede9fe !important; font-weight: bold; }
        tfoot td { border-top: 1.5px solid #7c3aed; padding: 3px; }

        /* Signature + footer */
        .signature-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-top: 4px; }
        .signature-box { border: 1px dashed #cbd5e1; border-radius: 3px; padding: 3px; text-align: center; min-height: 32px; display: flex; align-items: center; justify-content: center; background: #f9fafb; }
        .signature-box img { max-height: 30px; max-width: 100%; }
        .signature-label { font-size: 6.5px; color: #6b7280; text-transform: uppercase; font-weight: bold; margin-bottom: 1px; text-align: center; }

        .footer { margin-top: 5px; border-top: 1.5px solid #e5e7eb; padding-top: 3px; }
        .authenticity { background: #fef3c7; border: 1px solid #f59e0b; padding: 3px; border-radius: 3px; margin-bottom: 3px; font-size: 7px; color: #92400e; text-align: center; }
        .footer-info { text-align: center; font-size: 6.5px; color: #6b7280; margin-top: 2px; }

        .text-center { text-align: center; }
        @media print { body { padding: 0; } .no-print { display: none; } }
      </style>
    </head>
    <body>
      <!-- HEADER -->
      <div class="header">
        <div class="header-left">
          <div>
            <h1>🏨 LA VIDA-LOCA</h1>
            <div class="subtitle">Hôtel • Resto • Lounge</div>
            <div class="subtitle">📍 Rue 15.293, Ouaga 2000 • 📞 +226 01 04 11 11</div>
          </div>
          <div class="title">👤 FICHE CLIENT</div>
        </div>
        <div class="qr-box">
          <img src="${qrUrl}" alt="QR Code" />
          <small>ID: ${reportId}</small>
        </div>
      </div>

      <!-- NOM CLIENT -->
      <div class="client-name">
        ${client.last_name || ''} ${client.first_name || ''}
        ${client.is_vip ? '<span class="vip-badge">👑 VIP</span>' : ''}
      </div>

      <!-- INFOS PERSONNELLES (2 colonnes) -->
      <div class="section">
        <div class="section-title">📋 Informations personnelles</div>
        <div class="info-grid">
          <div class="info-box"><label>Date naissance</label><value>${formatDateFr(client.date_of_birth)}</value></div>
          <div class="info-box"><label>Profession</label><value>${client.profession || '—'}</value></div>
          <div class="info-box"><label>Téléphone</label><value>${client.phone || '—'}</value></div>
          <div class="info-box"><label>Email</label><value>${client.email || '—'}</value></div>
          <div class="info-box"><label>Nationalité</label><value>${client.nationality || '—'}</value></div>
          <div class="info-box"><label>Pièce d'identité</label><value>${client.id_number || '—'}</value></div>
          <div class="info-box"><label>Délivrance CNIB</label><value>${formatDateFr(client.id_issue_date)}</value></div>
          <div class="info-box"><label>Lieu délivrance</label><value>${client.id_issue_place || '—'}</value></div>
          <div class="info-box full"><label>Adresse</label><value>${client.address || '—'}</value></div>
        </div>
      </div>

      <!-- VOYAGE & TRANSPORT (2 colonnes) -->
      <div class="section">
        <div class="section-title">✈️ Voyage & Transport</div>
        <div class="info-grid">
          <div class="info-box"><label>Venant de</label><value>${client.coming_from || '—'}</value></div>
          <div class="info-box"><label>Allant à</label><value>${client.going_to || '—'}</value></div>
          <div class="info-box"><label>Motif du séjour</label><value>${client.visit_purpose || '—'}</value></div>
          <div class="info-box"><label>Transport</label><value>${transportLabel}</value></div>
          ${client.vehicle_plate ? `<div class="info-box full"><label>N° Plaque d'immatriculation</label><value>${client.vehicle_plate}</value></div>` : ''}
          <div class="info-box full"><label>Date de saisie</label><value>${formatDateTimeFr(client.data_entry_date)}</value></div>
        </div>
      </div>

      ${client.notes ? `<div class="notes">📝 <b>Notes :</b> ${client.notes}</div>` : ''}

      <!-- STATS -->
      <div class="section">
        <div class="section-title">💰 Statistiques globales</div>
        <div class="stats-row">
          <div class="stat-card"><div class="stat-value">${completed.length}</div><div class="stat-label">Séjours</div></div>
          <div class="stat-card"><div class="stat-value">${totalNights}</div><div class="stat-label">Nuits</div></div>
          <div class="stat-card green"><div class="stat-value">${money(totalSpent)}</div><div class="stat-label">CA total (fcfa)</div></div>
          <div class="stat-card"><div class="stat-value">${money(avgPerNight)}</div><div class="stat-label">Moy. / nuit</div></div>
        </div>
      </div>

      ${inHouse ? `
      <div class="inhouse">
        🏨 <b>Séjour en cours</b> — Ch. ${inHouse.room?.number || '—'} • depuis ${formatDateFr(inHouse.check_in_at)} • ${inHouse.nights} nuit(s) • Folio : ${money(inHouse.folio_balance)} fcfa
      </div>
      ` : ''}

      <!-- HISTORIQUE SÉJOURS -->
      <div class="section">
        <div class="section-title">📜 Historique des séjours (${enrichedStays.length}${hasMoreStays ? ' — 10 derniers affichés' : ''})</div>
        ${enrichedStays.length === 0 ? '<p style="color:#6b7280; font-style:italic; font-size:7.5px;">Aucun séjour enregistré.</p>' : `
        <table>
          <thead>
            <tr>
              <th>Arrivée</th>
              <th>Départ</th>
              <th>Chambre</th>
              <th style="text-align:center;">Nuits</th>
              <th style="text-align:right;">Héberg.</th>
              <th style="text-align:right;">Extras</th>
              <th style="text-align:right;">Total</th>
              <th style="text-align:center;">St.</th>
            </tr>
          </thead>
          <tbody>${stayRows}</tbody>
          <tfoot>
            <tr>
              <td colspan="3">TOTAL</td>
              <td style="text-align:center;">${totalNights}</td>
              <td style="text-align:right;">${money(completed.reduce((s2, x) => s2 + x.roomTotal, 0))}</td>
              <td style="text-align:right;">${money(completed.reduce((s2, x) => s2 + x.extras, 0))}</td>
              <td style="text-align:right;">${money(totalSpent)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>`}
      </div>

      ${reservations.length > 0 ? `
      <div class="section">
        <div class="section-title">📅 Réservations (${reservations.length}${reservations.length > 3 ? ' — 3 dernières' : ''})</div>
        <table>
          <thead>
            <tr>
              <th>N°</th>
              <th>Période</th>
              <th>Chambre</th>
              <th style="text-align:right;">Réservé</th>
              <th style="text-align:right;">Facturé</th>
              <th>Statut</th>
            </tr>
          </thead>
          <tbody>${resRows}</tbody>
        </table>
      </div>
      ` : ''}

      <!-- SIGNATURES -->
      <div class="section">
        <div class="section-title">✍️ Signatures</div>
        <div class="signature-grid">
          <div>
            <div class="signature-label">Client</div>
            <div class="signature-box">
              ${client.client_signature ? `<img src="${client.client_signature}" alt="Signature" />` : '<span style="color:#999; font-size:6.5px;">(à signer)</span>'}
            </div>
          </div>
          <div>
            <div class="signature-label">Réceptionniste</div>
            <div class="signature-box"><span style="color:#999; font-size:6.5px;">(à signer)</span></div>
          </div>
          <div>
            <div class="signature-label">Directeur</div>
            <div class="signature-box"><span style="color:#999; font-size:6.5px;">(à signer)</span></div>
          </div>
        </div>
      </div>

      <!-- FOOTER -->
      <div class="footer">
        <div class="authenticity">
          🔐 <strong>Fiche certifiée unique</strong> — Document protégé par QR code d'authenticité.
        </div>
        <div class="footer-info">
          Généré le ${formatDateTimeFr(generatedAt)} • LA VIDA-LOCA PMS
        </div>
      </div>

      <div class="no-print" style="text-align: center; margin-top: 10px;">
        <button onclick="window.print()" style="padding: 8px 20px; background: #7c3aed; color: white; border: none; border-radius: 5px; cursor: pointer; font-size: 12px; font-weight: bold;">🖨️ Imprimer</button>
        <button onclick="window.close()" style="padding: 8px 20px; background: #6b7280; color: white; border: none; border-radius: 5px; cursor: pointer; font-size: 12px; margin-left: 8px;">Fermer</button>
      </div>
      <script>window.onload = function() { setTimeout(function() { window.print(); }, 500); };</script>
    </body>
    </html>
  `);
  printWindow.document.close();
};

  return (
    <RequirePermission perm="customers">
      <div className="p-6 space-y-4 app-bg">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-bold app-text flex items-center gap-2">
              <Users className="w-7 h-7 text-indigo-600" /> Clients
            </h1>
            <p className="text-sm app-text-muted mt-1">
              {rows.length} client(s) — cliquez pour voir l'historique
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 app-btn-primary px-4 py-2 text-sm font-medium"
            >
              <Plus className="w-4 h-4" /> Nouveau client
            </button>
            <button
              onClick={handlePrintClientsList}
              disabled={rows.length === 0}
              className="flex items-center gap-2 bg-purple-600 hover:bg-purple-700 disabled:bg-slate-300 text-white px-4 py-2 rounded-lg text-sm font-medium"
              title="Imprimer la liste complète des clients en PDF"
            >
              <FileText className="w-4 h-4" /> Liste PDF
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 app-text-muted" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Rechercher un client (nom, téléphone, CNIB, plaque...)..."
            className="w-full app-input pl-10 pr-4 py-2 text-sm"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map(c => (
            <div
              key={c.id}
              onClick={() => setSelId(c.id)}
              className="app-card p-4 hover:border-indigo-300 transition cursor-pointer relative"
            >
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handlePrintClientDetail(c);
                }}
                className="absolute top-3 right-12 bg-purple-50 hover:bg-purple-100 text-purple-600 p-1.5 rounded-lg transition-colors"
                title="Imprimer la fiche PDF du client"
              >
                <Printer className="w-4 h-4" />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingCustomer(c);
                }}
                className="absolute top-3 right-3 bg-blue-50 hover:bg-blue-100 text-blue-600 p-1.5 rounded-lg transition-colors"
                title="Modifier le client"
              >
                <Edit className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-2 pr-16">
                <span className="font-bold app-text">{c.last_name} {c.first_name}</span>
                {c.is_vip && (
                  <span className="text-xs bg-purple-200 text-purple-900 px-1.5 py-0.5 rounded flex items-center gap-1">
                    <Award className="w-3 h-3" /> VIP
                  </span>
                )}
              </div>
              <div className="text-xs app-text-muted mt-1">
                📞 {c.phone || '—'} • 🌍 {c.nationality || '—'}
              </div>
              {c.email && (
                <div className="text-xs app-text-muted mt-0.5">✉️ {c.email}</div>
              )}
              {/* ✅ Nouveaux aperçus : profession + transport */}
              {(c.profession || c.transport_mode) && (
                <div className="text-xs app-text-muted mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                  {c.profession && <span>💼 {c.profession}</span>}
                  {c.transport_mode && <span>{TRANSPORT_LABELS[c.transport_mode] || c.transport_mode}</span>}
                  {c.vehicle_plate && <span>🔢 {c.vehicle_plate}</span>}
                </div>
              )}
            </div>
          ))}

          {filtered.length === 0 && (
            <div className="col-span-full text-center py-12 app-text-muted">
              <Users className="w-12 h-12 mx-auto mb-2 opacity-30" />
              <p className="text-sm">Aucun client trouvé</p>
            </div>
          )}
        </div>

        {selId && (
          <CustomerHistoryModal
            siteId={siteId}
            customerId={selId}
            isOpen={!!selId}
            onClose={() => setSelId('')}
          />
        )}

        <CustomerEditModal
          siteId={siteId}
          customer={editingCustomer}
          isOpen={!!editingCustomer}
          onClose={() => setEditingCustomer(null)}
          onSuccess={loadCustomers}
        />

        {showCreate && (
          <CustomerEditModal
            siteId={siteId}
            customer={null}
            isOpen={showCreate}
            onClose={() => setShowCreate(false)}
            onSuccess={() => {
              loadCustomers();
              setShowCreate(false);
            }}
          />
        )}
      </div>
    </RequirePermission>
  );
}
