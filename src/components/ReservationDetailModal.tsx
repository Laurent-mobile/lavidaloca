'use client';
import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { X, Calendar, User, Bed, DollarSign, Phone, Award, FileText, LogIn } from 'lucide-react';

interface Props {
  siteId: string;
  reservationId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

const statusLabels: Record<string, { label: string; color: string; icon: string }> = {
  CONFIRMED: { label: 'Confirmée', color: 'bg-amber-500/15 text-amber-400 border border-amber-500/30', icon: '📅' },
  CHECKED_IN: { label: 'En séjour', color: 'bg-blue-500/15 text-blue-400 border border-blue-500/30', icon: '🔑' },
  CHECKED_OUT: { label: 'Parti(e)', color: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30', icon: '✅' },
  CANCELLED: { label: 'Annulée', color: 'bg-red-500/15 text-red-400 border border-red-500/30', icon: '❌' },
  NO_SHOW: { label: 'Non présenté(e)', color: 'bg-slate-500/15 text-slate-400 border border-slate-500/30', icon: '🚫' },
};

export default function ReservationDetailModal({ siteId, reservationId, isOpen, onClose, onSuccess }: Props) {
  const supabase = createClient();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [res, setRes] = useState<any>(null);
  const [stay, setStay] = useState<any>(null);

  useEffect(() => {
    if (isOpen && reservationId) loadDetail();
  }, [isOpen, reservationId]);

  const loadDetail = async () => {
    setLoading(true);
    setError('');
    try {
      const { data: r, error: e } = await supabase
        .from('reservations')
        .select(`
          id, number, check_in_date, check_out_date, status, adults, children,
          nightly_rate, total_amount, deposit, notes, original_total, discount_percent, discount_amount, discount_reason, created_at,
          customer_id, room_id, room_category_id,
          customers (id, first_name, last_name, phone, email, id_number, nationality, is_vip, date_of_birth, profession, address, coming_from, going_to, visit_purpose, id_issue_date, id_issue_place, transport_mode, vehicle_plate, client_signature),
          rooms (id, number, floor, status, room_categories (code, name, base_price))
        `)
        .eq('id', reservationId)
        .single();
      if (e) throw e;

      const normalized: any = {
        ...r,
        customers: Array.isArray(r.customers) ? r.customers[0] : r.customers,
        rooms: Array.isArray(r.rooms) ? r.rooms[0] : r.rooms,
      };
      const rawRoomCats = normalized.rooms?.room_categories;
      normalized.room_categories = Array.isArray(rawRoomCats) ? rawRoomCats[0] : rawRoomCats || null;
      setRes(normalized);

      // Séjour lié (si check-in effectué)
      const { data: s } = await supabase
        .from('stays')
        .select('id, check_in_at, check_out_at, folio_balance, status, nightly_rate, rooms(number)')
        .eq('reservation_id', reservationId)
        .order('check_in_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      setStay(s || null);
    } catch (err: any) {
      setError(err.message);
    }
    setLoading(false);
  };

  const handleCheckIn = async () => {
    if (!res || !res.rooms) return;
    setLoading(true);
    try {
      const { error: stayErr } = await supabase.from('stays').insert({
        reservation_id: res.id,
        room_id: res.rooms.id,
        customer_id: res.customer_id,
        check_in_at: new Date().toISOString(),
        nightly_rate: res.nightly_rate,
        status: 'IN_HOUSE',
        folio_balance: res.nightly_rate,
      });
      if (stayErr) throw stayErr;
      await supabase.from('reservations').update({ status: 'CHECKED_IN' }).eq('id', res.id);
      await supabase.from('rooms').update({ status: 'OCCUPIED' }).eq('id', res.rooms.id);
      await loadDetail();
      onSuccess();
    } catch (err: any) {
      setError(err.message);
    }
    setLoading(false);
  };

  const handleCancel = async () => {
    if (!res) return;
    if (!confirm(`Annuler la réservation ${res.number} ?`)) return;
    setLoading(true);
    try {
      await supabase.from('reservations').update({ status: 'CANCELLED' }).eq('id', res.id);
      if (res.rooms && res.rooms.status === 'RESERVED') {
        await supabase.from('rooms').update({ status: 'VACANT' }).eq('id', res.rooms.id);
      }
      await loadDetail();
      onSuccess();
    } catch (err: any) {
      setError(err.message);
    }
    setLoading(false);
  };

  // ==================== FICHE POLICE (3 par page A4 paysage) ====================
  const handlePrintPoliceForm = () => {
    if (!res || !res.customers) return;
    const printWindow = window.open('', '_blank', 'width=1100,height=800');
    if (!printWindow) { alert('Veuillez autoriser les popups.'); return; }

    const customer = res.customers;
    const roomNumber = stay?.rooms?.number || res.rooms?.number || '—';
    const checkIn = stay?.check_in_at ? new Date(stay.check_in_at) : new Date(res.check_in_date);
    const checkOut = stay?.check_out_at ? new Date(stay.check_out_at) : new Date(res.check_out_date);
    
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

  if (!isOpen || !reservationId) return null;
  const nights = res ? Math.max(1, Math.ceil((new Date(res.check_out_date).getTime() - new Date(res.check_in_date).getTime()) / 86400000)) : 0;
  const cfg = statusLabels[res?.status] || statusLabels.CONFIRMED;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay">
      <div className="app-card-solid w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl">
        <div className="bg-gradient-to-r from-indigo-600 to-purple-700 text-white px-6 py-4 flex items-center justify-between sticky top-0 z-10 rounded-t-xl">
          <div className="flex items-center gap-3">
            <FileText className="w-6 h-6" />
            <div>
              <h2 className="text-xl font-bold">Détail réservation {res?.number || ''}</h2>
              <p className="text-xs text-indigo-200">{res ? new Date(res.created_at).toLocaleDateString('fr-FR') : ''}</p>
            </div>
          </div>
          <button onClick={onClose} className="hover:bg-white/20 p-2 rounded-lg"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-6 space-y-4">
          {error && <div className="bg-red-500/10 text-red-400 p-3 rounded-lg border border-red-500/30 text-sm">{error}</div>}
          {loading && !res && <div className="text-center py-8 app-text-muted">Chargement...</div>}

          {res && (
            <>
              {/* Statut */}
              <div className="flex items-center justify-between">
                <span className={`text-sm px-3 py-1 rounded-full border font-semibold ${cfg.color}`}>{cfg.icon} {cfg.label}</span>
                {res.customers?.is_vip && (
                  <span className="text-xs bg-purple-500/20 text-purple-300 border border-purple-500/40 px-2 py-1 rounded flex items-center gap-1 font-semibold">
                    <Award className="w-3 h-3" /> VIP
                  </span>
                )}
              </div>

              {/* Client */}
              <div className="bg-[var(--app-card-hover)] border border-[var(--app-border)] rounded-lg p-4">
                <h3 className="text-xs font-bold app-text-muted uppercase mb-2 flex items-center gap-1"><User className="w-3 h-3" /> Client</h3>
                <div className="font-bold app-text text-lg">{res.customers?.last_name} {res.customers?.first_name}</div>
                <div className="text-sm app-text-secondary mt-1 flex flex-wrap gap-x-4 gap-y-1">
                  {res.customers?.phone && <span className="flex items-center gap-1"><Phone className="w-3 h-3" /> {res.customers.phone}</span>}
                  {res.customers?.id_number && <span>🪪 {res.customers.id_number}</span>}
                  {res.customers?.nationality && <span>🌍 {res.customers.nationality}</span>}
                </div>
              </div>

              {/* Séjour */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="bg-indigo-500/10 border border-indigo-500/30 rounded-lg p-4">
                  <h3 className="text-xs font-bold text-indigo-400 uppercase mb-2 flex items-center gap-1"><Calendar className="w-3 h-3" /> Dates</h3>
                  <div className="text-sm app-text">Arrivée : <b>{new Date(res.check_in_date).toLocaleDateString('fr-FR')}</b></div>
                  <div className="text-sm app-text">Départ : <b>{new Date(res.check_out_date).toLocaleDateString('fr-FR')}</b></div>
                  <div className="text-sm text-indigo-400 font-bold mt-1">{nights} nuit(s)</div>
                </div>
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4">
                  <h3 className="text-xs font-bold text-amber-400 uppercase mb-2 flex items-center gap-1"><Bed className="w-3 h-3" /> Chambre</h3>
                  {res.rooms ? (
                    <>
                      <div className="text-lg font-bold app-text">Ch. {res.rooms.number}</div>
                      <div className="text-sm app-text-secondary">{res.room_categories?.code} — {res.room_categories?.name}</div>
                      <div className="text-xs app-text-muted mt-1">Étage {res.rooms.floor} • {res.rooms.status}</div>
                    </>
                  ) : (
                    <div className="text-sm app-text-muted italic">Non assignée</div>
                  )}
                </div>
              </div>

              {/* Financier */}
<div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-4">
  <h3 className="text-xs font-bold text-emerald-400 uppercase mb-2 flex items-center gap-1">
    <DollarSign className="w-3 h-3" /> Financier
  </h3>
  <div className="grid grid-cols-2 gap-2 text-sm app-text">
    <div>Tarif/nuit : <b>{Number(res.nightly_rate).toLocaleString('fr-FR')} fcfa</b></div>
    <div>Nuit(s) : <b>{nights}</b></div>
    <div>Acompte : <b>{Number(res.deposit || 0).toLocaleString('fr-FR')} fcfa</b></div>
    
    {/* ✅ Affichage de la réduction si applicable */}
    {Number(res.discount_percent) > 0 && (
      <>
        <div className="col-span-2 border-t border-emerald-500/20 pt-2 mt-1">
          <div className="flex justify-between text-xs app-text-secondary">
            <span>Prix original</span>
            <span className="line-through">
              {Number(res.original_total || res.total_amount).toLocaleString('fr-FR')} fcfa
            </span>
          </div>
          <div className="flex justify-between text-xs text-red-400 mt-1">
            <span>
              − Réduction {res.discount_percent}%
              {res.discount_reason && (
                <span className="app-text-muted ml-1">({res.discount_reason})</span>
              )}
            </span>
            <span>−{Number(res.discount_amount || 0).toLocaleString('fr-FR')} fcfa</span>
          </div>
        </div>
      </>
    )}
    
    <div className="col-span-2 text-lg font-bold text-emerald-400 mt-2 pt-2 border-t border-emerald-500/30">
      Total : {Number(res.total_amount).toLocaleString('fr-FR')} fcfa
    </div>
  </div>
  
  {/* ✅ Badge de réduction */}
  {Number(res.discount_percent) > 0 && (
    <div className="mt-3 bg-emerald-600/20 border border-emerald-500/40 rounded-lg px-3 py-2 flex items-center gap-2">
      <span className="text-emerald-400 text-lg">🏷️</span>
      <div className="flex-1">
        <div className="text-xs font-bold text-emerald-300">
          Réduction appliquée : {res.discount_percent}%
        </div>
        {res.discount_reason && (
          <div className="text-[10px] text-emerald-400/70 mt-0.5">
            Motif : {res.discount_reason}
          </div>
        )}
      </div>
    </div>
  )}
</div>

              {/* Notes */}
              {res.notes && (
                <div className="bg-[var(--app-card-hover)] border border-[var(--app-border)] rounded-lg p-3 text-sm app-text">
                  <b>Notes :</b> {res.notes}
                </div>
              )}

              {/* Séjour lié */}
              {stay && (
                <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-3 text-sm">
                  <div className="font-semibold text-blue-400 flex items-center gap-1"><LogIn className="w-4 h-4" /> Séjour actif</div>
                  <div className="text-blue-400 mt-1">Arrivé(e) le {new Date(stay.check_in_at).toLocaleDateString('fr-FR')} • Solde folio : <b>{Number(stay.folio_balance || 0).toLocaleString('fr-FR')} fcfa</b></div>
                </div>
              )}

              {/* Actions */}
              <div className="flex gap-2 pt-2 border-t border-[var(--app-border)]">
                {res.status === 'CONFIRMED' && (
                  <button onClick={handleCheckIn} disabled={loading} className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2.5 rounded-lg flex items-center justify-center gap-2 disabled:opacity-50 transition-colors">
                    <LogIn className="w-4 h-4" /> Check-in
                  </button>
                )}
                
                {/* ✅ NOUVEAU BOUTON : Fiche Police */}
                <button 
                  onClick={handlePrintPoliceForm}
                  className="flex-1 bg-amber-600 hover:bg-amber-700 text-white font-semibold py-2.5 rounded-lg flex items-center justify-center gap-2 transition-colors"
                  title="Imprimer la fiche police (3 fiches par page A4)"
                >
                  <FileText className="w-4 h-4" /> Fiche Police
                </button>

                {(res.status === 'CONFIRMED' || res.status === 'CHECKED_IN') && (
                  <button onClick={handleCancel} disabled={loading} className="flex-1 bg-red-600 hover:bg-red-700 text-white font-semibold py-2.5 rounded-lg disabled:opacity-50 transition-colors">
                    ❌ Annuler
                  </button>
                )}
                <button onClick={onClose} className="flex-1 bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text font-semibold py-2.5 rounded-lg transition-colors">
                  Fermer
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
