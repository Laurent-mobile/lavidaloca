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
  const handlePrintClientDetail = async (client: any) => {
    const reportId = `CLT-${String(client.id).slice(0, 8).toUpperCase()}`;
    const generatedAt = new Date().toISOString();
    const qrData = `VIDALOCA_CLIENT|${reportId}|${client.last_name || ''}|${client.id_number || ''}|${generatedAt}`;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(qrData)}`;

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

    const stayRows = enrichedStays.map(s => {
      const statusColor = s.status === 'CHECKED_OUT' ? '#059669' : s.status === 'IN_HOUSE' ? '#2563eb' : '#64748b';
      const statusLabel = s.status === 'CHECKED_OUT' ? '✅ Terminé' : s.status === 'IN_HOUSE' ? '🏨 En cours' : s.status;
      return `
        <tr>
          <td>${formatDateFr(s.check_in_at)}</td>
          <td>${s.check_out_at ? formatDateFr(s.check_out_at) : '—'}</td>
          <td>Ch. ${s.room?.number || '—'}${s.room?.room_categories?.code ? ` (${s.room.room_categories.code})` : ''}</td>
          <td style="text-align:center;">${s.nights}</td>
          <td style="text-align:right;">${money(s.roomTotal)} fcfa</td>
          <td style="text-align:right;">${money(s.extras)} fcfa</td>
          <td style="text-align:right; font-weight:bold;">${money(s.spent)} fcfa</td>
          <td style="color:${statusColor}; font-weight:bold;">${statusLabel}</td>
        </tr>
      `;
    }).join('');

    const RES_STATUS: Record<string, string> = {
      CONFIRMED: 'Confirmée', CHECKED_IN: 'En séjour', CHECKED_OUT: 'Terminée',
      CANCELLED: 'Annulée', NO_SHOW: 'Non présenté',
    };
    const resRows = reservations.map((res: any) => {
      const stay = Array.isArray(res.stays) ? res.stays[0] : res.stays;
      let realAmount: number | null = null;
      let realNights: number | null = null;
      if (stay?.check_in_at && stay?.check_out_at) {
        realNights = computeNights(stay.check_in_at, stay.check_out_at);
        realAmount = realNights * Number(stay.nightly_rate || 0) + (chargesByStay[stay.id] || 0);
      }
      const hasGap = realAmount !== null && Math.abs(realAmount - Number(res.total_amount || 0)) > 1;
      return `
        <tr ${hasGap ? 'style="background:#fffbeb;"' : ''}>
          <td>${res.number}</td>
          <td>${formatDateFr(res.check_in_date)} → ${formatDateFr(res.check_out_date)}</td>
          <td>${res.rooms?.number ? `Ch. ${res.rooms.number}` : '—'}</td>
          <td style="text-align:right;">${money(res.total_amount)} fcfa</td>
          <td style="text-align:right; font-weight:bold;">
            ${realAmount !== null ? `${money(realAmount)} fcfa${hasGap ? ' ⚠️' : ''}` : '—'}
          </td>
          <td>${RES_STATUS[res.status] || res.status}</td>
        </tr>
      `;
    }).join('');

    const printWindow = window.open('', '_blank', 'width=900,height=1200');
    if (!printWindow) { alert('Veuillez autoriser les popups.'); return; }

    // ✅ Bloc "Informations étendues"
    const transportLabel = client.transport_mode ? (TRANSPORT_LABELS[client.transport_mode] || client.transport_mode) : '—';
    const extendedRows = `
      <div class="info-grid">
        <div class="info-box"><label>Date de naissance</label><value>${formatDateFr(client.date_of_birth)}</value></div>
        <div class="info-box"><label>Profession</label><value>${client.profession || '—'}</value></div>
        <div class="info-box"><label>Téléphone</label><value>${client.phone || '—'}</value></div>
        <div class="info-box"><label>Email</label><value>${client.email || '—'}</value></div>
        <div class="info-box"><label>N° Pièce d'identité (CNIB/Passeport)</label><value>${client.id_number || '—'}</value></div>
        <div class="info-box"><label>Nationalité</label><value>${client.nationality || '—'}</value></div>
        <div class="info-box"><label>Date de délivrance CNIB</label><value>${formatDateFr(client.id_issue_date)}</value></div>
        <div class="info-box"><label>Lieu de délivrance CNIB</label><value>${client.id_issue_place || '—'}</value></div>
        <div class="info-box" style="grid-column: 1 / -1;"><label>Adresse complète</label><value>${client.address || '—'}</value></div>
        <div class="info-box"><label>Venant de</label><value>${client.coming_from || '—'}</value></div>
        <div class="info-box"><label>Allant à</label><value>${client.going_to || '—'}</value></div>
        <div class="info-box"><label>Motif du séjour</label><value>${client.visit_purpose || '—'}</value></div>
        <div class="info-box"><label>Moyen de transport</label><value>${transportLabel}</value></div>
        ${client.vehicle_plate ? `<div class="info-box"><label>N° Plaque d'immatriculation</label><value>${client.vehicle_plate}</value></div>` : ''}
        <div class="info-box"><label>Date de saisie</label><value>${formatDateTimeFr(client.data_entry_date)}</value></div>
      </div>
    `;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Fiche Client - ${client.last_name} ${client.first_name}</title>
        <style>
          @page { size: A4; margin: 15mm; }
          body { font-family: Arial, sans-serif; font-size: 11px; color: #1f2937; margin: 0; padding: 20px; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #7c3aed; padding-bottom: 15px; margin-bottom: 20px; }
          .header-left h1 { color: #7c3aed; margin: 0; font-size: 24px; }
          .header-left .subtitle { color: #6b7280; font-size: 12px; margin-top: 4px; }
          .header-left .title { font-size: 18px; font-weight: bold; margin-top: 10px; color: #1f2937; }
          .qr-box { text-align: center; }
          .qr-box img { border: 2px solid #e2e8f0; padding: 5px; border-radius: 8px; }
          .qr-box small { display: block; margin-top: 5px; color: #6b7280; font-size: 10px; }
          .section { margin-bottom: 20px; }
          .section-title { font-size: 14px; font-weight: bold; color: #7c3aed; border-bottom: 2px solid #7c3aed; padding-bottom: 5px; margin-bottom: 10px; }
          .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 15px; }
          .info-box { background: #f9fafb; padding: 10px; border-radius: 6px; border-left: 3px solid #7c3aed; }
          .info-box label { font-size: 10px; color: #6b7280; display: block; margin-bottom: 3px; text-transform: uppercase; font-weight: bold; }
          .info-box value { font-size: 13px; color: #1f2937; font-weight: bold; display: block; }
          .vip-badge { background: linear-gradient(135deg, #f59e0b, #d97706); color: white; padding: 6px 12px; border-radius: 20px; font-weight: bold; font-size: 12px; display: inline-block; margin-top: 5px; }
          .stats-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 12px 0; }
          .stat-card { background: #f9fafb; padding: 10px; border-radius: 6px; text-align: center; border: 1px solid #e5e7eb; }
          .stat-value { font-size: 20px; font-weight: bold; color: #7c3aed; }
          .stat-label { font-size: 9px; color: #6b7280; margin-top: 3px; }
          .stat-card.green { background: #ecfdf5; border-color: #10b981; }
          .stat-card.green .stat-value { color: #059669; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 10px; }
          th { background: #7c3aed; color: white; padding: 6px; text-align: left; font-size: 10px; }
          td { padding: 6px; border-bottom: 1px solid #e5e7eb; }
          tr:nth-child(even) { background: #f9fafb; }
          .footer { margin-top: 40px; border-top: 2px solid #e5e7eb; padding-top: 15px; }
          .authenticity { background: #fef3c7; border: 1px solid #f59e0b; padding: 10px; border-radius: 6px; margin-bottom: 20px; font-size: 11px; color: #92400e; text-align: center; }
          .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 30px; }
          .signature-box { border-top: 1px solid #1f2937; padding-top: 5px; text-align: center; font-size: 11px; }
          .text-center { text-align: center; }
          .notes { background: #fef3c7; padding: 10px; border-radius: 6px; border-left: 3px solid #f59e0b; font-style: italic; color: #92400e; }
          .inhouse { background: #dbeafe; padding: 12px; border-radius: 8px; border-left: 4px solid #2563eb; }
          .client-signature-box { margin-top: 20px; padding: 15px; background: #f8fafc; border: 2px dashed #cbd5e1; border-radius: 8px; text-align: center; }
          .client-signature-box img { max-height: 80px; border-radius: 4px; }
          .client-signature-box .label { font-size: 10px; color: #6b7280; text-transform: uppercase; font-weight: bold; margin-bottom: 8px; }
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
            <div class="title">👤 FICHE CLIENT</div>
            <div class="subtitle">N° ${reportId}</div>
          </div>
          <div class="qr-box">
            <img src="${qrUrl}" alt="QR Code" />
            <small>Document unique<br/>ID: ${reportId}</small>
          </div>
        </div>

        <div class="section">
          <div class="section-title">📋 Informations personnelles</div>
          <div style="font-size:20px; font-weight:bold; color:#1f2937; margin-bottom:8px;">
            ${client.last_name || ''} ${client.first_name || ''}
            ${client.is_vip ? '<span class="vip-badge">👑 CLIENT VIP</span>' : ''}
          </div>
          ${extendedRows}
          ${client.notes ? `<div class="notes">📝 <strong>Notes internes :</strong> ${client.notes}</div>` : ''}
        </div>

        <div class="section">
          <div class="section-title">💰 Statistiques globales</div>
          <div class="stats-grid">
            <div class="stat-card"><div class="stat-value">${completed.length}</div><div class="stat-label">Séjours terminés</div></div>
            <div class="stat-card"><div class="stat-value">${totalNights}</div><div class="stat-label">Nuits totales</div></div>
            <div class="stat-card green"><div class="stat-value">${money(totalSpent)} fcfa</div><div class="stat-label">CA total</div></div>
            <div class="stat-card"><div class="stat-value">${money(avgPerNight)} fcfa</div><div class="stat-label">Moyenne / nuit</div></div>
          </div>
        </div>

        ${inHouse ? `
        <div class="section inhouse">
          <div style="font-weight:bold; color:#1e40af; margin-bottom:5px;">🏨 Séjour en cours</div>
          <div>Chambre ${inHouse.room?.number || '—'} • depuis le ${formatDateFr(inHouse.check_in_at)} • ${inHouse.nights} nuit(s) • Solde folio : ${money(inHouse.folio_balance)} fcfa</div>
        </div>
        ` : ''}

        <div class="section">
          <div class="section-title">📜 Historique des séjours (${enrichedStays.length})</div>
          ${enrichedStays.length === 0 ? '<p style="color:#6b7280; font-style:italic;">Aucun séjour enregistré.</p>' : `
          <table>
            <thead>
              <tr>
                <th>Arrivée</th><th>Départ</th><th>Chambre</th>
                <th style="text-align:center;">Nuits</th>
                <th style="text-align:right;">Hébergement</th>
                <th style="text-align:right;">Extras</th>
                <th style="text-align:right;">Total</th>
                <th>Statut</th>
              </tr>
            </thead>
            <tbody>${stayRows}</tbody>
            <tfoot>
              <tr style="background:#ede9fe; font-weight:bold;">
                <td colspan="3">TOTAL</td>
                <td style="text-align:center;">${totalNights}</td>
                <td style="text-align:right;">${money(completed.reduce((s2, x) => s2 + x.roomTotal, 0))} fcfa</td>
                <td style="text-align:right;">${money(completed.reduce((s2, x) => s2 + x.extras, 0))} fcfa</td>
                <td style="text-align:right;">${money(totalSpent)} fcfa</td>
                <td></td>
              </tr>
            </tfoot>
          </table>`}
        </div>

        ${reservations.length > 0 ? `
        <div class="section">
          <div class="section-title">📅 Réservations (${reservations.length})</div>
          <table>
            <thead>
              <tr><th>N°</th><th>Période réservée</th><th>Chambre</th><th style="text-align:right;">Réservé</th><th style="text-align:right;">Facturé (réel)</th><th>Statut</th></tr>
            </thead>
            <tbody>${resRows}</tbody>
          </table>
        </div>
        ` : ''}

        ${client.client_signature ? `
        <div class="section">
          <div class="section-title">✍️ Signature du client</div>
          <div class="client-signature-box">
            <div class="label">Signature électronique</div>
            <img src="${client.client_signature}" alt="Signature client" />
          </div>
        </div>
        ` : ''}

        <div class="footer">
          <div class="authenticity">
            🔐 <strong>Fiche certifiée unique</strong> — Ce document est protégé par un QR code d'authenticité. Scannez-le pour vérifier les données.
          </div>
          <div class="signatures">
            <div><div class="signature-box"><div style="height: 50px;"></div><div><b>Réceptionniste</b></div><div style="font-size: 10px; color: #6b7280;">Nom et signature</div></div></div>
            <div><div class="signature-box"><div style="height: 50px;"></div><div><b>Directeur</b></div><div style="font-size: 10px; color: #6b7280;">Nom et signature</div></div></div>
          </div>
          <div class="text-center" style="margin-top: 20px; font-size: 10px; color: #6b7280;">
            Document généré le ${formatDateTimeFr(generatedAt)} • LA VIDA-LOCA PMS
          </div>
        </div>

        <div class="no-print" style="text-align: center; margin-top: 30px;">
          <button onclick="window.print()" style="padding: 12px 30px; background: #7c3aed; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 14px; font-weight: bold;">🖨️ Imprimer la fiche</button>
          <button onclick="window.close()" style="padding: 12px 30px; background: #6b7280; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 14px; margin-left: 10px;">Fermer</button>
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
