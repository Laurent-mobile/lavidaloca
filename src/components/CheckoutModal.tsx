'use client';
import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { X, Hotel, DollarSign, CreditCard, Printer, FileText, AlertCircle, CheckCircle, Bed, Utensils, ArrowRight, ArrowLeft, Lock } from 'lucide-react';

interface Props {
  siteId: string;
  stay: any;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export default function CheckoutModal({ siteId, stay, isOpen, onClose, onSuccess }: Props) {
  const supabase = createClient();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [step, setStep] = useState<'summary' | 'payment'>('summary');
  const [roomCharges, setRoomCharges] = useState<any[]>([]);
  const [nights, setNights] = useState(0);
  const [nightlyRate, setNightlyRate] = useState(0);
  const [totalNights, setTotalNights] = useState(0);
  const [totalCharges, setTotalCharges] = useState(0);
  const [grandTotal, setGrandTotal] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'CARD' | 'MOBILE_MONEY'>('CASH');
  const [amountReceived, setAmountReceived] = useState(0);
  const [changeAmount, setChangeAmount] = useState(0);
  const [notes, setNotes] = useState('');

  const roomNum = stay?.rooms?.[0]?.number || stay?.rooms?.number || stay?.room_number || '—';

  useEffect(() => {
    if (isOpen && stay) {
      setStep('summary');
      loadCheckoutData();
    }
  }, [isOpen, stay]);

  const loadCheckoutData = async () => {
    setLoading(true);
    setError('');
    try {
      const checkIn = new Date(stay.check_in_at);
      const checkOut = new Date();
      const diffDays = Math.ceil(Math.abs(checkOut.getTime() - checkIn.getTime()) / 86400000);
      const calculatedNights = diffDays || 1;
      setNights(calculatedNights);
      setNightlyRate(Number(stay.nightly_rate) || 0);
      setTotalNights(calculatedNights * (Number(stay.nightly_rate) || 0));

      const { data: charges, error: chargesError } = await supabase
        .from('room_charges')
        .select('*')
        .eq('stay_id', stay.id)
        .eq('is_voided', false)
        .order('charge_date', { ascending: false });
      
      if (chargesError) throw chargesError;
      
      // ✅ CORRECTION : Filtrer les doublons (lignes "Paiement commande...")
      const uniqueCharges = (charges || []).filter((c, index, self) => {
        if (c.description && c.description.toLowerCase().includes('paiement commande')) {
          return false;
        }
        const isDuplicate = self.findIndex(x => 
          x.description === c.description && 
          x.amount === c.amount && 
          x.charge_date === c.charge_date
        ) !== index;
        return !isDuplicate;
      });

      setRoomCharges(uniqueCharges);
      const totalChargesAmount = uniqueCharges.reduce((sum, c) => sum + Number(c.amount), 0);
      setTotalCharges(totalChargesAmount);
      
      const total = (calculatedNights * (Number(stay.nightly_rate) || 0)) + totalChargesAmount;
      setGrandTotal(total);
      setAmountReceived(total);
    } catch (err: any) {
      console.error('Erreur chargement check-out:', err);
      setError(err.message || 'Erreur lors du chargement des données');
    } finally {
      setLoading(false);
    }
  };

  // ✅ FACTURE A4 SANS TVA AVEC DÉTAIL DES CHARGES UNIQUES
  const handlePrintFolio = () => {
    const printWindow = window.open('', '_blank', 'width=800,height=900');
    if (!printWindow) return;
    const checkIn = new Date(stay.check_in_at).toLocaleDateString('fr-FR');
    const checkOut = new Date().toLocaleDateString('fr-FR');
    
    const reportId = `FOLIO-${stay.id.slice(0, 8).toUpperCase()}`;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=${reportId}`;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Folio - Chambre ${roomNum}</title>
        <style>
          @page { size: A4; margin: 15mm; }
          body { font-family: Arial, sans-serif; margin: 0; padding: 20px; color: #333; font-size: 12px; }
          .header { display: flex; justify-content: space-between; align-items: start; border-bottom: 3px solid #4f46e5; padding-bottom: 20px; margin-bottom: 30px; }
          .header-left h1 { color: #4f46e5; margin: 0; font-size: 24px; }
          .header-left .subtitle { color: #666; margin-top: 5px; font-size: 12px; }
          .header-left .title { font-size: 18px; font-weight: bold; margin-top: 15px; color: #1f2937; }
          .qr-box { text-align: center; }
          .qr-box img { border: 1px solid #e2e8f0; padding: 4px; border-radius: 6px; }
          
          .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 20px; background: #f9fafb; padding: 15px; border-radius: 8px; border-left: 3px solid #4f46e5; }
          .info-item label { font-size: 10px; color: #6b7280; display: block; margin-bottom: 3px; font-weight: bold; text-transform: uppercase; }
          .info-item value { font-size: 13px; color: #1f2937; font-weight: bold; }
          
          table { width: 100%; border-collapse: collapse; margin-top: 10px; }
          th { background: #4f46e5; color: white; padding: 8px; text-align: left; font-size: 11px; }
          td { padding: 8px; border-bottom: 1px solid #e5e7eb; font-size: 11px; }
          tr:nth-child(even) { background: #f9fafb; }
          
          .total-row { background: #ecfdf5 !important; font-weight: bold; font-size: 14px; color: #065f46; }
          .total-row td { border-top: 2px solid #059669; padding: 12px 8px; }
          
          .footer { margin-top: 40px; border-top: 2px solid #e5e7eb; padding-top: 15px; text-align: center; color: #6b7280; font-size: 10px; }
          .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 30px; }
          .signature-box { border-top: 1px solid #1f2937; padding-top: 5px; text-align: center; font-size: 10px; }
          
          @media print { body { padding: 0; } .no-print { display: none; } }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="header-left">
            <h1>🌴 LA VIDA-LOCA</h1>
            <div class="subtitle">Hôtel • Resto • Lounge</div>
            <div class="subtitle">📍 Rue 15.293, Ouaga 2000, Ouagadougou</div>
            <div class="subtitle">📞 +226 01 04 11 11</div>
            <div class="title">📄 FOLIO DE SÉJOUR</div>
            <div class="subtitle">N°: ${reportId}</div>
          </div>
          <div class="qr-box">
            <img src="${qrUrl}" alt="QR" />
            <div style="font-size: 9px; color: #9ca3af; margin-top: 4px;">ID: ${reportId}</div>
          </div>
        </div>

        <div class="info-grid">
          <div class="info-item"><label>Client</label><value>${stay.customers?.first_name || ''} ${stay.customers?.last_name || 'Client'}</value></div>
          <div class="info-item"><label>Chambre</label><value>N° ${roomNum}</value></div>
          <div class="info-item"><label>Date d'arrivée</label><value>${checkIn}</value></div>
          <div class="info-item"><label>Date de départ</label><value>${checkOut}</value></div>
        </div>

        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Description</th>
              <th style="text-align:center">Qté</th>
              <th style="text-align:right">P.U.</th>
              <th style="text-align:right">Total (F)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>${checkIn}</td>
              <td><strong>Hébergement</strong> - Chambre ${roomNum}</td>
              <td style="text-align:center">${nights}</td>
              <td style="text-align:right">${nightlyRate.toLocaleString('fr-FR')}</td>
              <td style="text-align:right; font-weight:bold;">${totalNights.toLocaleString('fr-FR')}</td>
            </tr>
            ${roomCharges.length > 0 ? roomCharges.map(c => `
              <tr>
                <td>${new Date(c.charge_date).toLocaleDateString('fr-FR')}</td>
                <td>${c.description || 'Consommation'}</td>
                <td style="text-align:center">1</td>
                <td style="text-align:right">${Number(c.amount).toLocaleString('fr-FR')}</td>
                <td style="text-align:right">${Number(c.amount).toLocaleString('fr-FR')}</td>
              </tr>
            `).join('') : '<tr><td colspan="5" style="text-align:center; color:#666; padding:15px;">Aucune charge supplémentaire</td></tr>'}
          </tbody>
          <tfoot>
            <tr class="total-row">
              <td colspan="4" style="text-align:right;">TOTAL À PAYER</td>
              <td style="text-align:right">${grandTotal.toLocaleString('fr-FR')} F</td>
            </tr>
          </tfoot>
        </table>

        <div class="footer">
          <p>Document généré le ${new Date().toLocaleString('fr-FR')}</p>
          <p>Merci de votre séjour ! À bientôt chez LA VIDA-LOCA 🌴</p>
          <div class="signatures">
            <div><div class="signature-box">Réceptionniste</div></div>
            <div><div class="signature-box">Client</div></div>
          </div>
        </div>
        <script>window.onload = function() { setTimeout(function() { window.print(); window.close(); }, 300); };</script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const handleCheckout = async () => {
    if (amountReceived < grandTotal) {
      setError('Le montant reçu est insuffisant');
      return;
    }
    
    setLoading(true);
    setError('');
    
    try {
      const { data: cashSession } = await supabase
        .from('cash_sessions')
        .select('id')
        .eq('site_id', siteId)
        .eq('status', 'OPEN')
        .maybeSingle();

      if (!cashSession) {
        setError('⚠️ La caisse est actuellement fermée. Veuillez d\'abord ouvrir la caisse dans le menu "Caisse Hôtel" avant de procéder au check-out et à l\'encaissement.');
        setLoading(false);
        return;
      }

      const { data: { user } } = await supabase.auth.getUser();
      const roomNumber = stay.rooms?.[0]?.number || stay.rooms?.number || stay.room_number || '—';
      const reconciliation: string[] = [];

      const { error: paymentError } = await supabase.from('payments').insert({
        stay_id: stay.id,
        amount: grandTotal,
        method: paymentMethod,
        paid_at: new Date().toISOString(),
      });
      if (paymentError) throw paymentError;
      reconciliation.push('✅ Paiement enregistré');

      const { error: stayError } = await supabase.from('stays').update({
        status: 'CHECKED_OUT',
        check_out_at: new Date().toISOString(),
        folio_balance: 0,
      }).eq('id', stay.id);
      if (stayError) throw stayError;
      reconciliation.push('✅ Séjour clôturé');

      if (stay.reservation_id) {
        await supabase.from('reservations')
          .update({ status: 'CHECKED_OUT' })
          .eq('id', stay.reservation_id);
        reconciliation.push('✅ Réservation clôturée');
      }

      const roomId = stay.room_id || stay.rooms?.[0]?.id || stay.rooms?.id;
      if (roomId) {
        await supabase.from('rooms').update({ status: 'DIRTY' }).eq('id', roomId);
        reconciliation.push(`✅ Chambre ${roomNumber} → À nettoyer`);
      }

      if (roomCharges && roomCharges.length > 0) {
        let reconciledCount = 0;
        for (const charge of roomCharges) {
          if (charge.order_id && charge.charge_type === 'RESTAURANT') {
            await supabase.from('restaurant_payments').insert({
              site_id: siteId,
              order_id: charge.order_id,
              session_id: null,
              method: 'ROOM_CHARGE',
              amount: Number(charge.amount),
              received_amount: Number(charge.amount),
              change_amount: 0,
              paid_at: new Date().toISOString(),
              status: 'COMPLETED',
              notes: `Payé à la réception (Ch. ${roomNumber})`
            });
            
            await supabase.from('restaurant_orders').update({
              status: 'PAID',
              paid_at: new Date().toISOString()
            }).eq('id', charge.order_id);
            
            reconciledCount++;
          }
        }
        reconciliation.push(`✅ ${reconciledCount} commande(s) restaurant réconciliée(s)`);
      }

      await supabase.from('cash_transactions').insert({
        site_id: siteId,
        type: 'INCOME',
        category: 'ROOM_PAYMENT',
        amount: grandTotal,
        payment_method: paymentMethod,
        status: 'PAID',
        provider_name: `${stay.customers?.last_name || ''} ${stay.customers?.first_name || ''}`.trim() || 'Client',
        description: `Check-out Ch. ${roomNumber} - ${nights} nuit(s) + ${roomCharges.length} charge(s)`,
        reference_id: stay.id,
        reference_table: 'stays',
        received_by: user?.id,
        amount_received: amountReceived,
        change_amount: Math.max(0, amountReceived - grandTotal),
        receipt_number: `REC-${Date.now().toString().slice(-8)}`,
        transaction_date: new Date().toISOString(),
      });
      reconciliation.push('✅ Transaction caisse créée');

      alert(`✅ CHECK-OUT TERMINÉ — Chambre ${roomNumber}\n\nMontant: ${grandTotal.toLocaleString('fr-FR')} fcfa\nMode: ${paymentMethod}\n\nRéconciliation:\n${reconciliation.join('\n')}`);
      
      onSuccess();
    } catch (err: any) {
      console.error('Erreur check-out:', err);
      setError(err.message || 'Erreur lors du check-out');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || !stay) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay">
      <div className="app-card-solid w-full max-w-4xl max-h-[95vh] overflow-y-auto rounded-xl">

        {/* Header — dégradé conservé */}
        <div className="bg-gradient-to-r from-indigo-600 to-purple-700 text-white px-6 py-4 flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-3">
            <Hotel className="w-6 h-6" />
            <div>
              <h2 className="text-xl font-bold">
                {step === 'summary' ? 'Récapitulatif du Séjour (Folio)' : 'Paiement et Check-out'}
              </h2>
              <p className="text-xs text-indigo-100">
                {stay.customers?.first_name} {stay.customers?.last_name} • Chambre {roomNum}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="hover:bg-white/20 p-2 rounded-lg"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-6 space-y-4">
          {error && (
            <div className={`p-3 rounded-lg border text-sm flex items-start gap-2 ${
              error.includes('caisse est actuellement fermée')
                ? 'bg-amber-50 text-amber-900 border-amber-300'
                : 'bg-red-50 text-red-700 border-red-200'
            }`}>
              {error.includes('caisse est actuellement fermée') ? <Lock className="w-4 h-4 mt-0.5 flex-shrink-0" /> : <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />}
              <span>{error}</span>
            </div>
          )}

          {/* Étape résumé */}
          {step === 'summary' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-4 text-center">
                  <div className="text-xs text-indigo-700 mb-1">Nuitées</div>
                  <div className="text-2xl font-bold text-indigo-900">{nights}</div>
                  <div className="text-xs text-indigo-600">× {nightlyRate.toLocaleString('fr-FR')} fcfa</div>
                </div>
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-center">
                  <div className="text-xs text-amber-700 mb-1">Consommations</div>
                  <div className="text-2xl font-bold text-amber-900">{totalCharges.toLocaleString('fr-FR')} fcfa</div>
                  <div className="text-xs text-amber-600">{roomCharges.length} opération(s)</div>
                </div>
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 text-center">
                  <div className="text-xs text-emerald-700 mb-1">Total à payer</div>
                  <div className="text-3xl font-bold text-emerald-900">{grandTotal.toLocaleString('fr-FR')} fcfa</div>
                </div>
              </div>

              <div className="border border-[var(--app-border)] rounded-lg overflow-hidden">
                <div className="bg-[var(--app-card-hover)] px-4 py-3 border-b border-[var(--app-border)] flex items-center gap-2">
                  <FileText className="w-4 h-4 app-text-secondary" />
                  <h3 className="font-semibold app-text text-sm">Détail des prestations</h3>
                </div>
                <table className="w-full text-sm">
                  <thead className="bg-[var(--app-card-hover)] text-xs uppercase app-text-secondary">
                    <tr><th className="px-4 py-2 text-left">Date</th><th className="px-4 py-2 text-left">Description</th><th className="px-4 py-2 text-right">Montant</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--app-border)]">
                    <tr className="bg-indigo-50/50">
                      <td className="px-4 py-3 app-text-secondary">{new Date(stay.check_in_at).toLocaleDateString('fr-FR')}</td>
                      <td className="px-4 py-3 font-medium app-text flex items-center gap-2">
                        <Bed className="w-4 h-4 text-indigo-600" /> Hébergement - Chambre {roomNum} ({nights} nuit(s))
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-indigo-900">{totalNights.toLocaleString('fr-FR')} fcfa</td>
                    </tr>
                    {roomCharges.length > 0 ? roomCharges.map(charge => (
                      <tr key={charge.id} className="hover:bg-[var(--app-card-hover)]">
                        <td className="px-4 py-3 app-text-secondary">{new Date(charge.charge_date).toLocaleDateString('fr-FR')}</td>
                        <td className="px-4 py-3 app-text flex items-center gap-2">
                          <Utensils className="w-4 h-4 text-amber-600" />
                          {charge.description || 'Consommation Restaurant/Bar'}
                          {charge.order_id && <span className="text-xs app-text-muted">(Cmd: {charge.order_id.slice(0, 8)})</span>}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-amber-900">{Number(charge.amount).toLocaleString('fr-FR')} fcfa</td>
                      </tr>
                    )) : (
                      <tr><td colSpan={3} className="px-4 py-6 text-center app-text-muted italic">Aucune consommation supplémentaire.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex gap-3 pt-4 border-t border-[var(--app-border)]">
                <button onClick={handlePrintFolio}
                  className="flex-1 bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text border border-[var(--app-border)] font-semibold py-3 rounded-lg flex items-center justify-center gap-2">
                  <Printer className="w-5 h-5" /> Imprimer le folio
                </button>
                <button onClick={() => setStep('payment')}
                  className="flex-[2] bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-3 rounded-lg flex items-center justify-center gap-2">
                  Passer au paiement <ArrowRight className="w-5 h-5" />
                </button>
              </div>
            </div>
          )}

          {/* Étape paiement */}
          {step === 'payment' && (
            <div className="space-y-4">
              <div className="bg-emerald-50 border-2 border-emerald-300 rounded-lg p-4 flex justify-between items-center">
                <span className="text-lg font-bold text-emerald-900">TOTAL À PAYER</span>
                <span className="text-3xl font-bold text-emerald-900">{grandTotal.toLocaleString('fr-FR')} fcfa</span>
              </div>
              <div className="border-2 border-[var(--app-border)] rounded-lg p-4 space-y-4">
                <h3 className="font-semibold app-text flex items-center gap-2"><CreditCard className="w-5 h-5" /> Mode de paiement</h3>
                <div className="grid grid-cols-3 gap-3">
                  {(['CASH', 'CARD', 'MOBILE_MONEY'] as const).map(method => (
                    <button key={method} onClick={() => setPaymentMethod(method)}
                      className={`p-3 rounded-lg border-2 transition text-sm font-medium ${
                        paymentMethod === method
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                          : 'border-[var(--app-border)] app-card-solid app-text hover:bg-[var(--app-card-hover)]'
                      }`}>
                      {method === 'CASH' ? '💵 Espèces' : method === 'CARD' ? '💳 Carte' : '📱 Mobile Money'}
                    </button>
                  ))}
                </div>
                {paymentMethod === 'CASH' && (
                  <div className="space-y-3 pt-2">
                    <div>
                      <label className="block text-xs font-medium app-text-secondary mb-1">Montant reçu (F)</label>
                      <input type="number" value={amountReceived}
                        onChange={(e) => { const val = Number(e.target.value); setAmountReceived(val); setChangeAmount(Math.max(0, val - grandTotal)); }}
                        className="w-full app-input px-3 py-3 text-xl font-bold text-center" />
                    </div>
                    {changeAmount > 0 && (
                      <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 flex justify-between items-center">
                        <span className="text-sm font-medium text-emerald-900">Monnaie à rendre</span>
                        <span className="text-xl font-bold text-emerald-900">{changeAmount.toLocaleString('fr-FR')} fcfa</span>
                      </div>
                    )}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium app-text-secondary mb-1">Notes (optionnel)</label>
                  <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2}
                    className="w-full app-input px-3 py-2 text-sm" placeholder="Observations sur le séjour..." />
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={() => setStep('summary')} disabled={loading}
                  className="flex-1 bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text border border-[var(--app-border)] font-semibold py-3 rounded-lg flex items-center justify-center gap-2 disabled:opacity-50">
                  <ArrowLeft className="w-5 h-5" /> Retour au récapitulatif
                </button>
                <button onClick={handleCheckout} disabled={loading || (paymentMethod === 'CASH' && amountReceived < grandTotal)}
                  className="flex-[2] bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-3 rounded-lg disabled:opacity-50 flex items-center justify-center gap-2">
                  {loading ? (
                    <><div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div> Traitement...</>
                  ) : (
                    <><CheckCircle className="w-5 h-5" /> Finaliser le Check-out</>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
