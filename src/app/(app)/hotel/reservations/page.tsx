//src/app/(app)/hotel/reservations/page.tsx
'use client';
import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useProfile } from '@/hooks/useHotel';
import ReservationModal from '@/components/ReservationModal';
import WaitlistModal from '@/components/WaitlistModal';
import WaitlistAlert from '@/components/WaitlistAlert';
import { 
  Plus, Clock, Zap, Loader2, Calendar, Search, Filter, 
  FileText, Printer, Users, Download
} from 'lucide-react';
import ReservationDetailModal from '@/components/ReservationDetailModal';
import RequirePermission from '@/components/RequirePermission';

const statusConfig: Record<string, { label: string; color: string; icon: string }> = {
  CONFIRMED: { label: 'Confirmée', color: 'bg-amber-500/15 text-amber-400 border border-amber-500/30', icon: '📅' },
  CHECKED_IN: { label: 'En séjour', color: 'bg-blue-500/15 text-blue-400 border border-blue-500/30', icon: '🔑' },
  CHECKED_OUT: { label: 'Parti(e)', color: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30', icon: '✅' },
  CANCELLED: { label: 'Annulée', color: 'bg-red-500/15 text-red-400 border border-red-500/30', icon: '❌' },
  NO_SHOW: { label: 'Non présenté(e)', color: 'bg-slate-500/15 text-slate-400 border border-slate-500/30', icon: '🚫' },
};

const formatDateFr = (dateString?: string) => {
  if (!dateString) return '—';
  return new Date(dateString).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
};

const computeNights = (checkIn?: string, checkOut?: string) => {
  if (!checkIn || !checkOut) return 0;
  return Math.max(1, Math.round((new Date(checkOut).getTime() - new Date(checkIn).getTime()) / 86400000));
};

export default function ReservationsPage() {
  const { siteId, loading: profileLoading } = useProfile();
  const supabase = createClient();
  
  // ✅ NOUVEAU : État pour les onglets (Liste / Fiche Police)
  const [activeTab, setActiveTab] = useState<'list' | 'police'>('list');
  
  const [rows, setRows] = useState<any[]>([]);
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [isResaOpen, setIsResaOpen] = useState(false);
  const [isWaitOpen, setIsWaitOpen] = useState(false);
  const [isAlertOpen, setIsAlertOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [detailId, setDetailId] = useState<string | null>(null);
  
  // ✅ NOUVEAU : États pour l'onglet Fiche Police
  const [policeDateFrom, setPoliceDateFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return d.toISOString().split('T')[0];
  });
  const [policeDateTo, setPoliceDateTo] = useState(() => new Date().toISOString().split('T')[0]);
  const [policeStays, setPoliceStays] = useState<any[]>([]);
  const [loadingPolice, setLoadingPolice] = useState(false);
  const [copiesCount, setCopiesCount] = useState<1 | 2 | 3>(3); // ✅ Choix du nombre d'exemplaires
  const [editingReservation, setEditingReservation] = useState<any>(null);

const load = async () => {
  if (!siteId) return;
  setLoading(true);
  try {
    const today = new Date().toISOString().split('T')[0];
    const { data, error } = await supabase
      .from('reservations')
      .select(`
        id, number, check_in_date, check_out_date, status,
        total_amount, nightly_rate, adults, children, deposit, notes,
        discount_percent, discount_reason, original_total, discount_amount,
        room_id, customer_id, room_category_id,
        customers(first_name, last_name, phone),
        rooms(number),
        room_categories(code, name),
        stays!reservation_id(status)
      `)
      .eq('site_id', siteId)
      .order('check_in_date', { ascending: false })
      .limit(300);

    if (error) throw error;

    const updates: { id: string; status: string }[] = [];
    const correctedData = (data || []).map(res => {
      let newStatus = res.status;
      const stay = Array.isArray(res.stays) ? res.stays[0] : res.stays;
      if (stay) {
        if (stay.status === 'IN_HOUSE') newStatus = 'CHECKED_IN';
        else if (stay.status === 'CHECKED_OUT') newStatus = 'CHECKED_OUT';
      } else if (res.status === 'CONFIRMED' && res.check_in_date < today) {
        newStatus = 'NO_SHOW';
      }
      if (newStatus !== res.status) updates.push({ id: res.id, status: newStatus });
      return { ...res, status: newStatus };
    });

    if (updates.length > 0) {
      await Promise.all(updates.map(u => supabase.from('reservations').update({ status: u.status }).eq('id', u.id)));
    }
    setRows(correctedData);
  } catch (err) {
    console.error('Erreur chargement:', err);
  } finally {
    setLoading(false);
  }
};

// ✅ NOUVEAU : Chargement des séjours pour la fiche police
const loadPoliceStays = async () => {
  if (!siteId || !policeDateFrom || !policeDateTo) return;
  setLoadingPolice(true);
  try {
    // ⚠️ La table "stays" n'a PAS de site_id → on passe par la jointure
    // "reservations!inner" pour filtrer sur le site, exactement comme
    // CustomerHistoryModal qui requête stays via customer_id.
    const { data, error } = await supabase
      .from('stays')
      .select(`
        id, check_in_at, check_out_at, status, nightly_rate,
        customers (
          id, first_name, last_name, phone, nationality, id_number,
          date_of_birth, profession, address, coming_from, going_to,
          visit_purpose, id_issue_date, id_issue_place, transport_mode,
          vehicle_plate, client_signature
        ),
        rooms (number),
        reservations!inner (number, check_in_date, check_out_date, site_id)
      `)
      .eq('reservations.site_id', siteId)   // ✅ filtre via la réservation parente
      .gte('check_in_at', policeDateFrom)
      .lte('check_in_at', policeDateTo + 'T23:59:59')
      .order('check_in_at', { ascending: false });

    if (error) throw error;

    // Normalisation des données (jointures parfois renvoyées en tableau)
    const normalized = (data || []).map((s: any) => ({
      ...s,
      customers: Array.isArray(s.customers) ? s.customers[0] : s.customers,
      rooms: Array.isArray(s.rooms) ? s.rooms[0] : s.rooms,
      reservations: Array.isArray(s.reservations) ? s.reservations[0] : s.reservations,
    }));

    setPoliceStays(normalized);
  } catch (err: any) {
    console.error('Erreur chargement séjours police:', err);
    alert(`⚠️ Erreur de chargement des séjours : ${err.message}`);
  } finally {
    setLoadingPolice(false);
  }
};

  useEffect(() => { if (siteId) load(); }, [siteId]);
  useEffect(() => { 
    if (activeTab === 'police' && siteId) loadPoliceStays(); 
  }, [activeTab, siteId]);

  if (profileLoading || loading) {
    return <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 text-indigo-600 animate-spin" /></div>;
  }
  if (!siteId) return null;

  const filtered = rows.filter(r =>
    (filter === 'ALL' || r.status === filter) &&
    (!search || `${r.number} ${r.customers?.first_name} ${r.customers?.last_name}`.toLowerCase().includes(search.toLowerCase()))
  );

  // ==================== FICHE POLICE (par séjour) ====================
  const generatePoliceFicheHTML = (stay: any) => {
    const customer = stay.customers;
    if (!customer) return '';
    
    const roomNumber = stay.rooms?.number || '—';
    const checkIn = stay.check_in_at ? new Date(stay.check_in_at) : new Date();
    const checkOut = stay.check_out_at ? new Date(stay.check_out_at) : 
      (stay.reservations?.check_out_date ? new Date(stay.reservations.check_out_date) : null);
    
    const heureArrivee = checkIn.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const dateEntree = checkIn.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const dateSortie = checkOut ? checkOut.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
    const dateDuJour = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });

    const transportLabels: Record<string, string> = {
      AVION: '🛫 Avion', TRAIN: '🚆 Train', VOITURE: '🚗 Voiture', 
      BUS: '🚌 Bus', MOTO: '🏍️ Moto', AUTRE: '❓ Autre'
    };
    const transport = customer.transport_mode || '';
    const isAvion = transport === 'AVION';
    const isTrain = transport === 'TRAIN';

    return `
<div class="fiche">
  <div class="header">
    <div class="logo-section">
      <div class="logo-icon">
  <img src="${window.location.origin}/logo.png" 
       alt="LA VIDA LOCA" 
       style="height:42px; width:auto; object-fit:contain;"
       onerror="this.style.display='none'" />
</div>
      <div class="hotel-name">LA VIDA LOCA<br/><span class="subtitle">HOTEL-RESTO-LOUNGE</span></div>
    </div>
    <div class="heure-arrivee">
      HEURE D'ARRIVEE :<br/>
      <span class="heure">${heureArrivee}</span>
    </div>
  </div>
  <div class="fields">
    <div class="field-row"><span class="label">Nom / Family name:</span> <span class="value underline">${customer.last_name || ''}</span></div>
    <div class="field-row"><span class="label">Prénom(s) / Surname:</span> <span class="value underline">${customer.first_name || ''}</span></div>
    <div class="field-row"><span class="label">Né le / date of Birth:</span> <span class="value underline">${customer.date_of_birth ? new Date(customer.date_of_birth).toLocaleDateString('fr-FR') : ''}</span></div>
    <div class="field-row"><span class="label">A/in:</span> <span class="value underline">Ouagadougou</span></div>
    <div class="field-row"><span class="label">Nationalité / Nationality:</span> <span class="value underline">${customer.nationality || ''}</span></div>
    <div class="field-row"><span class="label">Profession / Occupation:</span> <span class="value underline">${customer.profession || ''}</span></div>
    <div class="field-row"><span class="label">Adresse complète / Permanent adress:</span> <span class="value underline">${customer.address || ''}</span></div>
    <div class="field-row"><span class="label">Venant de / Coming from:</span> <span class="value underline">${customer.coming_from || ''}</span></div>
    <div class="field-row"><span class="label">Allant à / Travelling to:</span> <span class="value underline">${customer.going_to || ''}</span></div>
    <div class="field-row"><span class="label">Motif du voyage / Reason of travelling:</span> <span class="value underline">${customer.visit_purpose || ''}</span></div>
    <div class="field-row"><span class="label">Pièce d'identité / Passport:</span></div>
    <div class="field-row"><span class="label">N°</span> <span class="value underline">${customer.id_number || ''}</span></div>
    <div class="field-row"><span class="label">Délivrée le / Date received:</span> <span class="value underline">${customer.id_issue_date ? new Date(customer.id_issue_date).toLocaleDateString('fr-FR') : ''}</span></div>
    <div class="field-row"><span class="label">A / country:</span> <span class="value underline">${customer.id_issue_place || ''}</span></div>
    <div class="field-row"><span class="label">Date entrée le / Entry in hôtel:</span> <span class="value underline">${dateEntree}</span></div>
    <div class="field-row"><span class="label">Chambre / room:</span> <span class="value underline">${roomNumber}</span></div>
    <div class="field-row"><span class="label">Sortie le / Departure:</span> <span class="value underline">${dateSortie}</span></div>
    <div class="field-row"><span class="label">Moyen de transport / Travelling by:</span> <span class="value underline">${transportLabels[transport] || transport || ''}</span></div>
    <div class="field-row"><span class="label">Avion / Plane:</span> <span class="checkbox">${isAvion ? '☑' : '☐'}</span></div>
    <div class="field-row"><span class="label">Train:</span> <span class="checkbox">${isTrain ? '☑' : '☐'}</span></div>
    <div class="field-row"><span class="label">Auto N° plaque / Car number:</span> <span class="value underline">${customer.vehicle_plate || ''}</span></div>
    <div class="field-row"><span class="label">Date:</span> <span class="value underline">${dateDuJour}</span></div>
    <div class="field-row signature-row">
      <span class="label">Signature</span>
      <div class="signature-box">
        ${customer.client_signature ? `<img src="${customer.client_signature}" style="max-height:35px; max-width:80px;"/>` : '<span style="color:#999; font-size:10px;">(signature du client)</span>'}
      </div>
    </div>
  </div>
  <div class="footer">
    📞 +226 57 40 11 11 | ✉ lavidaloca@gmail.com | 🌐 @lavidaloca
  </div>
</div>`;
  };

  const printPoliceForm = (stay: any) => {
    const printWindow = window.open('', '_blank', 'width=1100,height=800');
    if (!printWindow) { alert('Veuillez autoriser les popups.'); return; }

    const customer = stay.customers;
    const roomNumber = stay.rooms?.number || '—';
    const ficheHTML = generatePoliceFicheHTML(stay);
    
    // ✅ Génère le nombre d'exemplaires choisi par l'utilisateur
    const fiches = Array(copiesCount).fill(ficheHTML).join('\n');

    printWindow.document.write(`
<!DOCTYPE html>
<html>
<head>
  <title>Fiche Police - ${customer?.last_name} ${customer?.first_name} (Ch. ${roomNumber})</title>
  <style>
    @page { size: A4 landscape; margin: 0; }
    * { box-sizing: border-box; }
    body { font-family: Arial, sans-serif; font-size: 10px; margin: 0; padding: 0; color: #000; }
    .page { display: flex; flex-direction: row; width: 297mm; height: 210mm; }
    .fiche { width: 99mm; height: 210mm; padding: 4mm 5mm; display: flex; flex-direction: column; border-right: 1px dashed #999; }
    .fiche:last-child { border-right: none; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 3mm; border-bottom: 1.5px solid #000; padding-bottom: 2mm; }
    .logo-section { display: flex; align-items: center; gap: 2mm; }
    .hotel-name { font-weight: bold; font-size: 11px; line-height: 1.2; letter-spacing: 0.5px; }
    .hotel-name .subtitle { font-size: 7px; font-weight: normal; letter-spacing: 1px; }
    .heure-arrivee { border: 1.5px solid #000; border-radius: 4mm; padding: 1.5mm 3mm; text-align: center; font-size: 8px; font-weight: bold; line-height: 1.3; }
    .heure-arrivee .heure { font-size: 12px; display: block; margin-top: 0.5mm; }
    .fields { flex: 1; }
    .field-row { margin-bottom: 1.2mm; line-height: 1.4; font-size: 9px; }
    .field-row .label { font-size: 8px; color: #333; }
    .field-row .value { font-weight: bold; font-size: 10px; }
    .field-row .value.underline { border-bottom: 1px dotted #666; display: inline-block; min-width: 35mm; padding: 0 1mm; }
    .field-row .checkbox { font-size: 12px; margin-left: 2mm; }
    .field-row.signature-row { margin-top: 2mm; display: flex; flex-direction: column; }
    .signature-box { border: 1px solid #999; height: 12mm; margin-top: 1mm; display: flex; align-items: center; justify-content: center; background: #fafafa; }
    .footer { font-size: 7px; text-align: center; border-top: 1px solid #ccc; padding-top: 1.5mm; margin-top: 2mm; color: #555; }
    @media print { body { margin: 0; padding: 0; } .fiche { page-break-inside: avoid; } }
  </style>
</head>
<body>
  <div class="page">
    ${fiches}
  </div>
  <script>
    window.onload = function() { setTimeout(function() { window.print(); }, 300); };
  </script>
</body>
</html>`);
    printWindow.document.close();
  };

// ✅ VERSION FIABLE — Regroupement explicite par pages de 3 fiches
const printAllPoliceForms = () => {
  if (policeStays.length === 0) {
    alert('Aucun séjour à imprimer pour cette période.');
    return;
  }

  const printWindow = window.open('', '_blank', 'width=1100,height=800');
  if (!printWindow) { alert('Veuillez autoriser les popups.'); return; }

  // 1. Génère la liste plate de toutes les fiches
  const allFiches: string[] = [];
  policeStays.forEach(stay => {
    const ficheHTML = generatePoliceFicheHTML(stay);
    for (let i = 0; i < copiesCount; i++) {
      allFiches.push(ficheHTML);
    }
  });

  // 2. Découpe en pages de 3 fiches maximum
  const pages: string[][] = [];
  for (let i = 0; i < allFiches.length; i += 3) {
    pages.push(allFiches.slice(i, i + 3));
  }

  const dateRange = `${formatDateFr(policeDateFrom)} au ${formatDateFr(policeDateTo)}`;

  // 3. Construit le HTML avec une <div class="page"> par groupe de 3
  const pagesHTML = pages.map(pageFiches => {
    const fichesHTML = pageFiches.join('\n');
    // Ajoute des espaces vides si la page n'est pas complète (dernière page)
    const emptySlots = 3 - pageFiches.length;
    const emptyHTML = Array(emptySlots)
      .fill('<div class="fiche-empty"></div>')
      .join('\n');
    return `
      <div class="page">
        ${fichesHTML}
        ${emptyHTML}
      </div>
    `;
  }).join('\n');

  printWindow.document.write(`
<!DOCTYPE html>
<html>
<head>
  <title>Fiches Police — ${dateRange}</title>
  <style>
    @page { size: A4 landscape; margin: 0; }
    * { box-sizing: border-box; }
    body { font-family: Arial, sans-serif; font-size: 10px; margin: 0; padding: 0; color: #000; }
    .page {
      display: flex;
      flex-direction: row;
      width: 297mm;
      height: 210mm;
      page-break-after: always;
    }
    .page:last-child { page-break-after: auto; }
    .fiche {
      width: 99mm;
      height: 210mm;
      padding: 4mm 5mm;
      display: flex;
      flex-direction: column;
      border-right: 1px dashed #999;
    }
    .fiche:last-child { border-right: none; }
    .fiche-empty {
      width: 99mm;
      height: 210mm;
      border-right: 1px dashed #ddd;
    }
    .fiche-empty:last-child { border-right: none; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 3mm; border-bottom: 1.5px solid #000; padding-bottom: 2mm; }
    .logo-section { display: flex; align-items: center; gap: 2mm; }
    .hotel-name { font-weight: bold; font-size: 11px; line-height: 1.2; letter-spacing: 0.5px; }
    .hotel-name .subtitle { font-size: 7px; font-weight: normal; letter-spacing: 1px; }
    .heure-arrivee { border: 1.5px solid #000; border-radius: 4mm; padding: 1.5mm 3mm; text-align: center; font-size: 8px; font-weight: bold; line-height: 1.3; }
    .heure-arrivee .heure { font-size: 12px; display: block; margin-top: 0.5mm; }
    .fields { flex: 1; }
    .field-row { margin-bottom: 1.2mm; line-height: 1.4; font-size: 9px; }
    .field-row .label { font-size: 8px; color: #333; }
    .field-row .value { font-weight: bold; font-size: 10px; }
    .field-row .value.underline { border-bottom: 1px dotted #666; display: inline-block; min-width: 35mm; padding: 0 1mm; }
    .field-row .checkbox { font-size: 12px; margin-left: 2mm; }
    .field-row.signature-row { margin-top: 2mm; display: flex; flex-direction: column; }
    .signature-box { border: 1px solid #999; height: 12mm; margin-top: 1mm; display: flex; align-items: center; justify-content: center; background: #fafafa; }
    .footer { font-size: 7px; text-align: center; border-top: 1px solid #ccc; padding-top: 1.5mm; margin-top: 2mm; color: #555; }
    @media print { body { margin: 0; padding: 0; } }
  </style>
</head>
<body>
  ${pagesHTML}
  <script>
    window.onload = function() { setTimeout(function() { window.print(); }, 500); };
  </script>
</body>
</html>`);
  printWindow.document.close();
};

  return (
    <RequirePermission perm="reservations">
      <div className="p-6 space-y-6 app-bg">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold app-text">📅 Réservations</h1>
            <p className="text-sm app-text-muted mt-1">{rows.length} réservation(s) au total</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setIsAlertOpen(true)} className="flex items-center gap-2 bg-purple-600 hover:bg-purple-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">
              <Zap className="w-4 h-4" /> Correspondances
            </button>
            <button onClick={() => setIsWaitOpen(true)} className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">
              <Clock className="w-4 h-4" /> Liste d'attente
            </button>
            <button onClick={() => setIsResaOpen(true)} className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-bold shadow-sm transition-colors">
              <Plus className="w-4 h-4" /> Nouvelle réservation
            </button>
          </div>
        </div>

        {/* ✅ NOUVEAU : Onglets Liste / Fiche Police */}
        <div className="flex gap-2 border-b border-[var(--app-border)]">
          <button
            onClick={() => setActiveTab('list')}
            className={`flex items-center gap-2 px-4 py-2.5 font-medium text-sm transition-colors ${
              activeTab === 'list' 
                ? 'border-b-2 border-indigo-600 text-indigo-600' 
                : 'app-text-secondary hover:app-text'
            }`}
          >
            <Calendar className="w-4 h-4" /> Liste des réservations
          </button>
          <button
            onClick={() => setActiveTab('police')}
            className={`flex items-center gap-2 px-4 py-2.5 font-medium text-sm transition-colors ${
              activeTab === 'police' 
                ? 'border-b-2 border-amber-600 text-amber-600' 
                : 'app-text-secondary hover:app-text'
            }`}
          >
            <FileText className="w-4 h-4" /> Fiche Police
          </button>
        </div>

        {/* ✅ CONTENU DE L'ONGLET LISTE (existant) */}
        {activeTab === 'list' && (
          <>
            {/* Filtres + recherche */}
            <div className="flex flex-col md:flex-row gap-3 app-card-solid p-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 app-text-muted" />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Rechercher par N° ou nom du client..."
                  className="w-full app-input pl-9 pr-4 py-2 text-sm"
                />
              </div>
              <div className="flex gap-1 overflow-x-auto pb-1 md:pb-0">
                {['ALL', 'CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', 'NO_SHOW'].map(s => (
                  <button
                    key={s}
                    onClick={() => setFilter(s)}
                    className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                      filter === s
                        ? 'bg-indigo-600 text-white'
                        : 'bg-[var(--app-card-hover)] app-text-secondary hover:bg-[var(--app-border)]'
                    }`}
                  >
                    {s === 'ALL' ? 'Toutes' : statusConfig[s]?.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Tableau */}
            <div className="app-card-solid overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[var(--app-card-hover)] text-xs uppercase app-text-muted font-semibold border-b border-[var(--app-border)]">
                    <tr>
                      <th className="px-4 py-3 text-left">N° Résa</th>
                      <th className="px-4 py-3 text-left">Client</th>
                      <th className="px-4 py-3 text-left">Chambre</th>
                      <th className="px-4 py-3 text-left">Dates</th>
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="px-4 py-3 text-center">Statut</th>
                      <th className="px-4 py-3 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--app-border)]">
                    {filtered.map(r => {
                      const status = statusConfig[r.status] || statusConfig.CONFIRMED;
                      return (
                        <tr
                          key={r.id}
                          onClick={() => setDetailId(r.id)}
                          className="hover:bg-[var(--app-card-hover)] transition-colors cursor-pointer"
                        >
                          <td className="px-4 py-3 font-bold text-indigo-600">{r.number}</td>
                          <td className="px-4 py-3">
                            <div className="font-medium app-text">{r.customers?.last_name} {r.customers?.first_name}</div>
                            <div className="text-xs app-text-muted">{r.customers?.phone || 'Pas de téléphone'}</div>
                          </td>
                          <td className="px-4 py-3">
                            {r.rooms?.number ? (
                              <span className="font-medium app-text">Ch. {r.rooms.number}</span>
                            ) : (
                              <span className="text-xs bg-[var(--app-card-hover)] app-text-secondary px-2 py-1 rounded">
                                {r.room_categories?.code || 'Non assignée'}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5 app-text-secondary">
                              <Calendar className="w-3.5 h-3.5 app-text-muted" />
                              <span>{formatDateFr(r.check_in_date)}</span>
                            </div>
                            <div className="text-xs app-text-muted ml-5">au {formatDateFr(r.check_out_date)}</div>
                            <div className="text-[10px] text-indigo-600 font-medium ml-5 mt-0.5">
                              🌙 {computeNights(r.check_in_date, r.check_out_date)} nuit(s)
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
  <div className="flex flex-col items-end">
    {Number(r.discount_percent) > 0 ? (
      <>
        {/* Prix original barré */}
        <span className="line-through text-xs app-text-muted">
          {Number(r.original_total || 0).toLocaleString('fr-FR')}
        </span>
        
        {/* Prix final en évidence */}
        <span className="text-base font-bold text-emerald-500">
          {Number(r.total_amount || 0).toLocaleString('fr-FR')} fcfa
        </span>
        
        {/* Badge de réduction */}
        <span className="inline-flex items-center gap-1 mt-1 text-[10px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-1.5 py-0.5 rounded">
  🏷️ -{r.discount_percent}%
</span>
      </>
    ) : (
      // Affichage normal si aucune réduction
      <span className="text-base font-bold app-text">
        {Number(r.total_amount || 0).toLocaleString('fr-FR')} fcfa
      </span>
    )}
  </div>
</td>
                          <td className="px-4 py-3 text-center">
                            <span className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border font-medium ${status.color}`}>
                              <span>{status.icon}</span> {status.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
  <div className="flex items-center justify-center gap-1.5">
    <button
      onClick={(e) => { e.stopPropagation(); setEditingReservation(r); setIsResaOpen(true); }}
      className="p-1.5 rounded-lg bg-indigo-500/10 text-indigo-400 hover:bg-indigo-500/20 border border-indigo-500/30"
      title="Modifier la réservation"
    >
      <FileText className="w-3.5 h-3.5" />
    </button>
    <button
      onClick={(e) => { e.stopPropagation(); setDetailId(r.id); }}
      className="p-1.5 rounded-lg bg-purple-500/10 text-purple-400 hover:bg-purple-500/20 border border-purple-500/30"
      title="Voir le détail"
    >
      <Calendar className="w-3.5 h-3.5" />
    </button>
  </div>
</td>
                        </tr>
                      );
                    })}
                    {filtered.length === 0 && (
<tr>
  <td colSpan={7} className="text-center py-12 app-text-muted">
                          <Filter className="w-8 h-8 mx-auto mb-2 opacity-50" />
                          Aucune réservation ne correspond à vos critères.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* ✅ NOUVEAU : CONTENU DE L'ONGLET FICHE POLICE */}
        {activeTab === 'police' && (
          <div className="space-y-4">
            {/* Bandeau explicatif */}
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 flex items-start gap-3">
              <FileText className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
              <div className="flex-1">
                <h3 className="font-bold text-amber-500 text-sm mb-1">📋 Fiche Police — Registre des séjours</h3>
                <p className="text-xs app-text-secondary">
                  Imprimez les fiches de police pour tous les clients ayant séjourné dans l'établissement sur une période donnée.
                  Format officiel : 3 fiches par page A4 paysage (modifiable ci-dessous).
                </p>
              </div>
            </div>

            {/* Filtres de période + nombre d'exemplaires */}
            <div className="app-card-solid p-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium app-text-secondary mb-1">Date d'arrivée (début)</label>
                  <input 
                    type="date" 
                    value={policeDateFrom} 
                    onChange={e => setPoliceDateFrom(e.target.value)}
                    className="w-full app-input px-3 py-2 text-sm" 
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium app-text-secondary mb-1">Date d'arrivée (fin)</label>
                  <input 
                    type="date" 
                    value={policeDateTo} 
                    onChange={e => setPoliceDateTo(e.target.value)}
                    className="w-full app-input px-3 py-2 text-sm" 
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium app-text-secondary mb-1">Exemplaires par fiche</label>
                  <select 
                    value={copiesCount} 
                    onChange={e => setCopiesCount(Number(e.target.value) as 1 | 2 | 3)}
                    className="w-full app-input px-3 py-2 text-sm"
                  >
                    <option value={1}>1 exemplaire (fiche unique)</option>
                    <option value={2}>2 exemplaires</option>
                    <option value={3}>3 exemplaires (format officiel)</option>
                  </select>
                  <p className="text-[10px] app-text-muted mt-1">
                    {copiesCount === 3 && '📌 Format officiel : Police + Hôtel + Client'}
                    {copiesCount === 2 && '📌 2 copies sur une page A4'}
                    {copiesCount === 1 && '📌 1 fiche par page'}
                  </p>
                </div>
                <div className="flex items-end">
                  <button 
                    onClick={loadPoliceStays}
                    disabled={loadingPolice}
                    className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white px-4 py-2 rounded-lg text-sm font-medium"
                  >
                    {loadingPolice ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                    Rechercher
                  </button>
                </div>
              </div>

              {/* Actions groupées */}
              {policeStays.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-3 border-t border-[var(--app-border)]">
                  <button
                    onClick={printAllPoliceForms}
                    className="flex items-center gap-2 bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg text-sm font-medium"
                  >
                    <Printer className="w-4 h-4" /> 
                    Imprimer toutes les fiches ({policeStays.length} séjour{policeStays.length > 1 ? 's' : ''})
                  </button>
                  <div className="text-xs app-text-secondary flex items-center px-3">
                    📄 {policeStays.length * copiesCount} fiche{policeStays.length * copiesCount > 1 ? 's' : ''} au total
                  </div>
                </div>
              )}
            </div>

            {/* Liste des séjours de la période */}
            {loadingPolice ? (
              <div className="flex justify-center py-12 app-card-solid">
                <Loader2 className="w-8 h-8 text-amber-600 animate-spin" />
              </div>
            ) : policeStays.length === 0 ? (
              <div className="app-card-solid text-center py-12">
                <Users className="w-12 h-12 mx-auto mb-2 app-text-muted opacity-50" />
                <p className="text-sm app-text-muted">Aucun séjour trouvé pour cette période</p>
                <p className="text-xs app-text-muted mt-1">Modifiez les dates et relancez la recherche</p>
              </div>
            ) : (
              <div className="app-card-solid overflow-hidden">
                <div className="px-4 py-3 bg-[var(--app-card-hover)] border-b border-[var(--app-border)]">
                  <h3 className="font-semibold app-text text-sm flex items-center gap-2">
                    <Users className="w-4 h-4 text-amber-600" />
                    Séjours de la période ({policeStays.length})
                  </h3>
                </div>
                <div className="divide-y divide-[var(--app-border)] max-h-[600px] overflow-y-auto">
                  {policeStays.map((stay) => {
                    const customer = stay.customers;
                    const roomNumber = stay.rooms?.number || '—';
                    const checkIn = stay.check_in_at ? new Date(stay.check_in_at) : null;
                    const checkOut = stay.check_out_at ? new Date(stay.check_out_at) : null;
                    
                    return (
                      <div key={stay.id} className="p-4 hover:bg-[var(--app-card-hover)] transition-colors">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold app-text">
                                {customer?.last_name} {customer?.first_name}
                              </span>
                              <span className="text-xs bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 px-2 py-0.5 rounded font-medium">
                                Ch. {roomNumber}
                              </span>
                              {stay.status === 'IN_HOUSE' && (
                                <span className="text-xs bg-blue-500/15 text-blue-400 border border-blue-500/30 px-2 py-0.5 rounded font-medium">
                                  🔑 En séjour
                                </span>
                              )}
                              {stay.status === 'CHECKED_OUT' && (
                                <span className="text-xs bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded font-medium">
                                  ✅ Parti
                                </span>
                              )}
                            </div>
                            <div className="text-xs app-text-secondary mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                              {customer?.nationality && <span>🌍 {customer.nationality}</span>}
                              {customer?.id_number && <span>🪪 {customer.id_number}</span>}
                              {customer?.phone && <span>📞 {customer.phone}</span>}
                            </div>
                            <div className="text-xs app-text-muted mt-1">
                              📅 Arrivée : {checkIn ? formatDateFr(stay.check_in_at) : '—'} 
                              {' '}→ Départ : {checkOut ? formatDateFr(stay.check_out_at) : 'en cours'}
                              {stay.reservations?.number && (
                                <span className="ml-2 text-indigo-500">• Résa {stay.reservations.number}</span>
                              )}
                            </div>
                          </div>
                          <button
                            onClick={() => printPoliceForm(stay)}
                            className="flex items-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white px-3 py-2 rounded-lg text-xs font-medium flex-shrink-0"
                            title="Imprimer la fiche police pour ce séjour"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Imprimer
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Modales */}
        <ReservationModal
  siteId={siteId}
  isOpen={isResaOpen}
  editingReservation={editingReservation}
  onClose={() => { setIsResaOpen(false); setEditingReservation(null); }}
  onSuccess={load}
/>
        <WaitlistModal siteId={siteId} isOpen={isWaitOpen} onClose={() => setIsWaitOpen(false)} onSuccess={load} />
        <WaitlistAlert siteId={siteId} isOpen={isAlertOpen} onClose={() => setIsAlertOpen(false)} onSuccess={load} />
        <ReservationDetailModal siteId={siteId} reservationId={detailId} isOpen={!!detailId} onClose={() => setDetailId(null)} onSuccess={load} />
      </div>
    </RequirePermission>
  );
}
