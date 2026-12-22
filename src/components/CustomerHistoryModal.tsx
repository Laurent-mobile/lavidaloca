'use client';
import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { X, User, Calendar, DollarSign, Award, TrendingUp, FileText } from 'lucide-react';

interface Props {
  siteId: string;
  customerId: string;
  isOpen: boolean;
  onClose: () => void;
}

// ✅ Statuts de séjour en français
const STAY_STATUS: Record<string, { label: string; color: string }> = {
  IN_HOUSE: { label: 'En cours', color: 'bg-blue-500/15 text-blue-400 border border-blue-500/30' },
  CHECKED_OUT: { label: 'Terminé', color: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' },
  CANCELLED: { label: 'Annulé', color: 'bg-red-500/15 text-red-400 border border-red-500/30' },
  NO_SHOW: { label: 'Non présenté', color: 'bg-slate-500/15 text-slate-400 border border-slate-500/30' },
};

// ✅ Statuts de réservation en français
const RES_STATUS: Record<string, { label: string; color: string }> = {
  CONFIRMED: { label: 'Confirmée', color: 'bg-amber-500/15 text-amber-400 border border-amber-500/30' },
  CHECKED_IN: { label: 'En séjour', color: 'bg-blue-500/15 text-blue-400 border border-blue-500/30' },
  CHECKED_OUT: { label: 'Terminée', color: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' },
  CANCELLED: { label: 'Annulée', color: 'bg-red-500/15 text-red-400 border border-red-500/30' },
  NO_SHOW: { label: 'Non présenté', color: 'bg-slate-500/15 text-slate-400 border border-slate-500/30' },
};

const money = (n: number) => Number(n || 0).toLocaleString('fr-FR');
const formatDateFr = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const computeNights = (checkIn?: string | null, checkOut?: string | null) => {
  if (!checkIn || !checkOut) return 0;
  return Math.max(1, Math.round((new Date(checkOut).getTime() - new Date(checkIn).getTime()) / 86400000));
};

export default function CustomerHistoryModal({ siteId, customerId, isOpen, onClose }: Props) {
  const supabase = createClient();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    if (isOpen && customerId) loadHistory();
  }, [isOpen, customerId]);

  const loadHistory = async () => {
    setLoading(true);
    try {
      const { data: customer } = await supabase
        .from('customers')
        .select('first_name, last_name, phone, id_number, nationality, is_vip, customer_type, date_of_birth, profession, address, coming_from, going_to, visit_purpose, id_issue_date, id_issue_place, transport_mode, vehicle_plate, client_signature')
        .eq('id', customerId)
        .single();

      const { data: stays } = await supabase
        .from('stays')
        .select(`
          id, check_in_at, check_out_at, nightly_rate, folio_balance, status,
          rooms (number, room_categories (code, name)),
          reservations (number, check_in_date, check_out_date, total_amount)
        `)
        .eq('customer_id', customerId)
        .order('check_in_at', { ascending: false });

      const { data: reservations } = await supabase
        .from('reservations')
        .select('id, number, check_in_date, check_out_date, status, total_amount')
        .eq('customer_id', customerId)
        .order('check_in_date', { ascending: false });

      // ✅ Récupère les extras (room service, bar…) imputés à chaque séjour
      const stayList = stays || [];
      const stayIds = stayList.map(s => s.id);
      const chargesByStay: Record<string, number> = {};
      if (stayIds.length > 0) {
        const { data: charges } = await supabase
          .from('room_charges')
          .select('stay_id, amount')
          .eq('is_voided', false)
          .in('stay_id', stayIds);
        (charges || []).forEach(c => {
          chargesByStay[c.stay_id] = (chargesByStay[c.stay_id] || 0) + Number(c.amount || 0);
        });
      }

      // ✅ Recalcule le vrai montant de chaque séjour : nuitées + extras
      const enrichedStays = stayList.map((s: any) => {
        const room = Array.isArray(s.rooms) ? s.rooms[0] : s.rooms;
        const res = Array.isArray(s.reservations) ? s.reservations[0] : s.reservations;
        const nights =
          computeNights(s.check_in_at, s.check_out_at) ||
          computeNights(res?.check_in_date, res?.check_out_date) ||
          1;
        const roomTotal = nights * Number(s.nightly_rate || 0);
        const extras = chargesByStay[s.id] || 0;
        return { ...s, rooms: room, reservations: res, nights, roomTotal, extras, spent: roomTotal + extras };
      });

      const completedStays = enrichedStays.filter(s => s.status === 'CHECKED_OUT');
      const totalSpent = completedStays.reduce((sum, s) => sum + s.spent, 0);
      const totalNights = completedStays.reduce((sum, s) => sum + s.nights, 0);

      setData({
        customer,
        stays: enrichedStays,
        reservations: reservations || [],
        stats: {
          totalStays: completedStays.length,
          totalNights,
          totalSpent,
          avgPerNight: totalNights > 0 ? totalSpent / totalNights : 0,
        },
      });
    } catch (err) {
      console.error('Erreur chargement historique:', err);
    }
    setLoading(false);
  };

  // ==================== FICHE POLICE (3 par page A4 paysage) ====================
  const handlePrintPoliceForm = (stay: any) => {
    const printWindow = window.open('', '_blank', 'width=1100,height=800');
    if (!printWindow) { alert('Veuillez autoriser les popups.'); return; }

    const customer = data.customer;
    const roomNumber = stay.rooms?.number || '—';
    const checkIn = stay.check_in_at ? new Date(stay.check_in_at) : new Date();
    const checkOut = stay.check_out_at ? new Date(stay.check_out_at) : (stay.reservations?.check_out_date ? new Date(stay.reservations.check_out_date) : null);
    
    const heureArrivee = checkIn.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const dateEntree = checkIn.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const dateSortie = checkOut ? checkOut.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
    const dateDuJour = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });

    const transportLabels: Record<string, string> = {
      AVION: '🛫 Avion', TRAIN: '🚆 Train', VOITURE: '🚗 Voiture', 
      BUS: '🚌 Bus', MOTO: '🏍️ Moto', AUTRE: '❓ Autre'
    };
    const transport = customer?.transport_mode || '';
    const isAvion = transport === 'AVION';
    const isTrain = transport === 'TRAIN';

    const ficheHTML = `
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
    <div class="field-row"><span class="label">Nom / Family name:</span> <span class="value underline">${customer?.last_name || ''}</span></div>
    <div class="field-row"><span class="label">Prénom(s) / Surname:</span> <span class="value underline">${customer?.first_name || ''}</span></div>
    <div class="field-row"><span class="label">Né le / date of Birth:</span> <span class="value underline">${customer?.date_of_birth ? new Date(customer.date_of_birth).toLocaleDateString('fr-FR') : ''}</span></div>
    <div class="field-row"><span class="label">A/in:</span> <span class="value underline">Ouagadougou</span></div>
    <div class="field-row"><span class="label">Nationalité / Nationality:</span> <span class="value underline">${customer?.nationality || ''}</span></div>
    <div class="field-row"><span class="label">Profession / Occupation:</span> <span class="value underline">${customer?.profession || ''}</span></div>
    <div class="field-row"><span class="label">Adresse complète / Permanent adress:</span> <span class="value underline">${customer?.address || ''}</span></div>
    <div class="field-row"><span class="label">Venant de / Coming from:</span> <span class="value underline">${customer?.coming_from || ''}</span></div>
    <div class="field-row"><span class="label">Allant à / Travelling to:</span> <span class="value underline">${customer?.going_to || ''}</span></div>
    <div class="field-row"><span class="label">Motif du voyage / Reason of travelling:</span> <span class="value underline">${customer?.visit_purpose || ''}</span></div>
    <div class="field-row"><span class="label">Pièce d'identité / Passport:</span></div>
    <div class="field-row"><span class="label">N°</span> <span class="value underline">${customer?.id_number || ''}</span></div>
    <div class="field-row"><span class="label">Délivrée le / Date received:</span> <span class="value underline">${customer?.id_issue_date ? new Date(customer.id_issue_date).toLocaleDateString('fr-FR') : ''}</span></div>
    <div class="field-row"><span class="label">A / country:</span> <span class="value underline">${customer?.id_issue_place || ''}</span></div>
    <div class="field-row"><span class="label">Date entrée le / Entry in hôtel:</span> <span class="value underline">${dateEntree}</span></div>
    <div class="field-row"><span class="label">Chambre / room:</span> <span class="value underline">${roomNumber}</span></div>
    <div class="field-row"><span class="label">Sortie le / Departure:</span> <span class="value underline">${dateSortie}</span></div>
    <div class="field-row"><span class="label">Moyen de transport / Travelling by:</span> <span class="value underline">${transportLabels[transport] || transport || ''}</span></div>
    <div class="field-row"><span class="label">Avion / Plane:</span> <span class="checkbox">${isAvion ? '☑' : '☐'}</span></div>
    <div class="field-row"><span class="label">Train:</span> <span class="checkbox">${isTrain ? '☑' : '☐'}</span></div>
    <div class="field-row"><span class="label">Auto N° plaque / Car number:</span> <span class="value underline">${customer?.vehicle_plate || ''}</span></div>
    <div class="field-row"><span class="label">Date:</span> <span class="value underline">${dateDuJour}</span></div>
    <div class="field-row signature-row">
      <span class="label">Signature</span>
      <div class="signature-box">
        ${customer?.client_signature ? `<img src="${customer.client_signature}" style="max-height:35px; max-width:80px;"/>` : '<span style="color:#999; font-size:10px;">(signature du client)</span>'}
      </div>
    </div>
  </div>
  <div class="footer">
    📞 +226 57 40 11 11 | ✉ lavidaloca@gmail.com | 🌐 @lavidaloca
  </div>
</div>`;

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
    ${ficheHTML}
    ${ficheHTML}
    ${ficheHTML}
  </div>
  <script>
    window.onload = function() { setTimeout(function() { window.print(); }, 300); };
  </script>
</body>
</html>`);
    printWindow.document.close();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay">
      {/* ✅ app-card-solid : fond adapté au thème (blanc en Classic, sombre en Glass) */}
      <div className="app-card-solid w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl">
        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-600 to-purple-700 text-white px-6 py-4 flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-3">
            <User className="w-6 h-6" />
            <h2 className="text-xl font-bold">Historique client</h2>
          </div>
          <button onClick={onClose} className="hover:bg-white/20 p-2 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {loading ? (
            <div className="text-center py-8 app-text-muted">Chargement...</div>
          ) : !data ? (
            <div className="text-center py-8 app-text-muted">Client introuvable</div>
          ) : (
            <>
              {/* Infos client */}
              <div className="bg-[var(--app-card-hover)] border border-[var(--app-border)] p-4 rounded-lg">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-bold text-lg app-text">
                    {data.customer?.last_name} {data.customer?.first_name}
                  </h3>
                  {(data.customer?.is_vip || data.customer?.customer_type === 'VIP') && (
                    <span className="bg-purple-500/20 text-purple-300 border border-purple-500/40 text-xs px-2 py-1 rounded font-semibold flex items-center gap-1">
                      <Award className="w-3 h-3" /> VIP
                    </span>
                  )}
                  {data.customer?.customer_type === 'BOSS' && (
                    <span className="bg-red-500/20 text-red-300 border border-red-500/40 text-xs px-2 py-1 rounded font-semibold flex items-center gap-1">
                      👑 BOSS
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 text-sm app-text-secondary">
                  <p>📞 Téléphone : <span className="app-text font-medium">{data.customer?.phone || '—'}</span></p>
                  <p>🪪 Pièce d'identité : <span className="app-text font-medium">{data.customer?.id_number || '—'}</span></p>
                  <p>🌍 Nationalité : <span className="app-text font-medium">{data.customer?.nationality || '—'}</span></p>
                </div>
              </div>

              {/* Statistiques — cartes colorées translucides compatibles thème sombre */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="bg-blue-500/10 border border-blue-500/30 p-3 rounded-lg">
                  <Calendar className="w-5 h-5 text-blue-400 mb-1" />
                  <div className="text-2xl font-bold app-text">{data.stats.totalStays}</div>
                  <div className="text-xs app-text-muted">Séjours</div>
                </div>
                <div className="bg-emerald-500/10 border border-emerald-500/30 p-3 rounded-lg">
                  <TrendingUp className="w-5 h-5 text-emerald-400 mb-1" />
                  <div className="text-2xl font-bold app-text">{data.stats.totalNights}</div>
                  <div className="text-xs app-text-muted">Nuits</div>
                </div>
                <div className="bg-amber-500/10 border border-amber-500/30 p-3 rounded-lg">
                  <DollarSign className="w-5 h-5 text-amber-400 mb-1" />
                  <div className="text-2xl font-bold app-text">{money(data.stats.totalSpent)}</div>
                  <div className="text-xs app-text-muted">FCFA dépensés</div>
                </div>
                <div className="bg-purple-500/10 border border-purple-500/30 p-3 rounded-lg">
                  <Award className="w-5 h-5 text-purple-400 mb-1" />
                  <div className="text-2xl font-bold app-text">{money(data.stats.avgPerNight)}</div>
                  <div className="text-xs app-text-muted">FCFA/nuit moy.</div>
                </div>
              </div>

              {/* Historique des séjours */}
              <div>
                <h4 className="font-semibold app-text mb-2">Séjours ({data.stays.length})</h4>
                {data.stays.length === 0 ? (
                  <p className="text-sm app-text-muted text-center py-4">Aucun séjour enregistré</p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {data.stays.map((stay: any) => {
                      const st = STAY_STATUS[stay.status] || { label: stay.status, color: 'bg-slate-500/15 text-slate-400 border border-slate-500/30' };
                      return (
                        <div key={stay.id} className="bg-[var(--app-card-hover)] p-3 rounded-lg border border-[var(--app-border)]">
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-semibold text-sm app-text">
                              {stay.reservations?.number || 'Séjour direct'}
                            </span>
                            <span className={`text-xs px-2 py-0.5 rounded font-medium ${st.color}`}>{st.label}</span>
                          </div>
                          <div className="text-xs app-text-secondary">
                            🏨 Chambre {stay.rooms?.number} ({stay.rooms?.room_categories?.code})
                          </div>
                          <div className="text-xs app-text-secondary">
                            📅 {formatDateFr(stay.check_in_at)} → {stay.check_out_at ? formatDateFr(stay.check_out_at) : 'en cours'}
                            {' '}· 🌙 {stay.nights} nuit(s)
                          </div>
                          {/* ✅ Montant réel du séjour (hébergement + extras) */}
                          <div className="text-xs font-semibold app-text mt-1">
                            💰 Total séjour : {money(stay.spent)} fcfa
                            <span className="app-text-muted font-normal">
                              {' '}(hébergement {money(stay.roomTotal)} + extras {money(stay.extras)})
                            </span>
                          </div>
                          {Number(stay.folio_balance || 0) > 0 && (
                            <div className="text-xs font-semibold text-red-400 mt-0.5">
                              ⚠️ Solde encore dû : {money(stay.folio_balance)} fcfa
                            </div>
                          )}
                          
                          {/* ✅ NOUVEAU : Bouton d'impression de la Fiche Police pour ce séjour spécifique */}
                          <button 
                            onClick={(e) => { e.stopPropagation(); handlePrintPoliceForm(stay); }}
                            className="mt-3 w-full bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 text-xs font-medium py-2 rounded flex items-center justify-center gap-1.5 transition-colors"
                            title="Imprimer la fiche pour la police des hôtels (3 fiches par page A4)"
                          >
                            <FileText className="w-3.5 h-3.5" /> Imprimer Fiche Police (3/page)
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Réservations */}
              {data.reservations.length > 0 && (
                <div>
                  <h4 className="font-semibold app-text mb-2">Toutes les réservations ({data.reservations.length})</h4>
                  <div className="space-y-1 max-h-40 overflow-y-auto">
                    {data.reservations.map((res: any) => {
                      const rs = RES_STATUS[res.status] || { label: res.status, color: 'bg-slate-500/15 text-slate-400 border border-slate-500/30' };
                      return (
                        <div key={res.id} className="flex items-center justify-between bg-[var(--app-card-hover)] p-2 rounded text-xs border border-[var(--app-border)]">
                          <span className="font-medium app-text">{res.number}</span>
                          <span className="app-text-secondary">
                            {formatDateFr(res.check_in_date)} → {formatDateFr(res.check_out_date)}
                          </span>
                          <span className={`px-2 py-0.5 rounded font-medium ${rs.color}`}>{rs.label}</span>
                        </div>
                      );
                    })}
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
