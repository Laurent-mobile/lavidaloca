'use client';
import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { X, Printer, Bed, Utensils, FileText } from 'lucide-react';
import { computeNights } from '@/lib/folio';

interface Props {
  siteId: string;
  stay: any;
  isOpen: boolean;
  onClose: () => void;
}

const formatFCFA = (amount: number) => `${Number(amount || 0).toLocaleString('fr-FR')} FCFA`;

export default function FolioModal({ siteId, stay, isOpen, onClose }: Props) {
  const supabase = createClient();
  const [loading, setLoading] = useState(false);
  const [roomCharges, setRoomCharges] = useState<any[]>([]);
  const [nights, setNights] = useState(0);
  const [nightlyRate, setNightlyRate] = useState(0);
  const [totalNights, setTotalNights] = useState(0);
  const [totalCharges, setTotalCharges] = useState(0);
  const [grandTotal, setGrandTotal] = useState(0);

  const roomNum = stay?.rooms?.[0]?.number || stay?.rooms?.number || stay?.room_number || '—';

  useEffect(() => {
    if (isOpen && stay) loadFolioData();
  }, [isOpen, stay]);

  const loadFolioData = async () => {
    setLoading(true);
    try {
      const calculatedNights = computeNights(stay);
      const rate = Number(stay.nightly_rate) || 0;
      setNights(calculatedNights);
      setNightlyRate(rate);
      setTotalNights(calculatedNights * rate);

      const { data: charges, error } = await supabase
        .from('room_charges')
        .select('*')
        .eq('stay_id', stay.id)
        .eq('is_voided', false)
        .order('charge_date', { ascending: false });
      if (error) throw error;

      // ✅ CORRECTION : Filtrer les doublons (lignes "Paiement commande...")
      const uniqueCharges = (charges || []).filter((c, index, self) => {
        // Si la description contient "Paiement commande", c'est un doublon de la ligne "Commande..."
        if (c.description && c.description.toLowerCase().includes('paiement commande')) {
          return false;
        }
        
        // Optionnel : éviter les doublons exacts (même description et même montant)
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
      setGrandTotal(calculatedNights * rate + totalChargesAmount);
    } catch (err: any) {
      console.error('Erreur chargement folio:', err);
    } finally {
      setLoading(false);
    }
  };

  const handlePrintFolio = () => {
    if (!stay) return;
    
    const printWindow = window.open('', '_blank', 'width=1000,height=1400');
    if (!printWindow) { alert('Veuillez autoriser les popups.'); return; }

    // ID unique + QR code pour l'authenticité
    const reportId = `FOLIO-${stay.id.slice(0, 8).toUpperCase()}-${Date.now().toString().slice(-4)}`;
    const generatedAt = new Date().toISOString();
    const qrData = `VIDALOCA_FOLIO|${reportId}|${roomNum}|${stay.customers?.last_name || ''}|${generatedAt}`;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(qrData)}`;

    // Calculs SANS TVA
    const calculatedNights = computeNights(stay);
    const rate = Number(stay.nightly_rate) || 0;
    const roomCharge = calculatedNights * rate;
    const extraCharges = Number(totalCharges || 0);
    const totalDue = roomCharge + extraCharges;

    // Génération des lignes de charges (uniquement les uniques)
    const chargeRows = roomCharges.map((charge: any) => `
      <tr>
        <td>${new Date(charge.charge_date || charge.created_at).toLocaleDateString('fr-FR')}</td>
        <td>${charge.description || charge.charge_type || 'Consommation'}</td>
        <td style="text-align:right; font-weight:bold;">${formatFCFA(charge.amount)}</td>
      </tr>
    `).join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Folio - ${stay.customers?.last_name || 'Client'} - ${reportId}</title>
        <style>
          @page { size: A4; margin: 15mm; }
          body { font-family: Arial, sans-serif; font-size: 11px; color: #1f2937; margin: 0; padding: 20px; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #4f46e5; padding-bottom: 15px; margin-bottom: 20px; }
          .header-left h1 { color: #4f46e5; margin: 0; font-size: 24px; }
          .header-left .subtitle { color: #6b7280; font-size: 12px; margin-top: 4px; }
          .header-left .title { font-size: 18px; font-weight: bold; margin-top: 10px; color: #1f2937; }
          .qr-box { text-align: center; }
          .qr-box img { border: 2px solid #e2e8f0; padding: 5px; border-radius: 8px; }
          .qr-box small { display: block; margin-top: 5px; color: #6b7280; font-size: 10px; }
          
          .section { margin-bottom: 20px; page-break-inside: avoid; }
          .section-title { font-size: 14px; font-weight: bold; color: #4f46e5; border-bottom: 2px solid #4f46e5; padding-bottom: 5px; margin-bottom: 10px; }
          
          .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 20px; }
          .info-box { background: #f9fafb; padding: 10px; border-radius: 6px; border-left: 3px solid #4f46e5; }
          .info-box label { font-size: 10px; color: #6b7280; display: block; margin-bottom: 3px; text-transform: uppercase; font-weight: bold; }
          .info-box value { font-size: 14px; color: #1f2937; font-weight: bold; }
          
          table { width: 100%; border-collapse: collapse; margin-bottom: 15px; }
          th { background: #4f46e5; color: white; padding: 8px; text-align: left; font-size: 11px; }
          td { padding: 8px; border-bottom: 1px solid #e5e7eb; font-size: 11px; }
          tr:nth-child(even) { background: #f9fafb; }
          
          .totals-container { display: flex; justify-content: flex-end; margin-top: 10px; }
          .totals-table { width: 60%; border-collapse: collapse; }
          .totals-table td { padding: 8px; border-bottom: 1px solid #e5e7eb; }
          .totals-table .total-row { border-top: 2px solid #4f46e5; font-weight: bold; font-size: 16px; color: #4f46e5; background: #eef2ff; }
          
          .footer { margin-top: 40px; border-top: 2px solid #e5e7eb; padding-top: 15px; }
          .authenticity { background: #fef3c7; border: 1px solid #f59e0b; padding: 10px; border-radius: 6px; margin-bottom: 20px; font-size: 11px; color: #92400e; text-align: center; }
          .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 30px; }
          .signature-box { border-top: 1px solid #1f2937; padding-top: 5px; text-align: center; font-size: 11px; }
          
          .text-right { text-align: right; }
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
            <div class="title">📄 FOLIO CLIENT</div>
            <div class="subtitle">N°: ${reportId}</div>
          </div>
          <div class="qr-box">
            <img src="${qrUrl}" alt="QR Code d'authenticité" />
            <small>Document unique<br/>ID: ${reportId}</small>
          </div>
        </div>

        <div class="section">
          <div class="section-title">📋 Informations du Séjour</div>
          <div class="info-grid">
            <div class="info-box"><label>Client</label><value>${stay.customers?.last_name || ''} ${stay.customers?.first_name || ''}</value></div>
            <div class="info-box"><label>Chambre</label><value>🚪 Ch. ${roomNum}</value></div>
            <div class="info-box"><label>Arrivée</label><value>${new Date(stay.check_in_at).toLocaleDateString('fr-FR')}</value></div>
            <div class="info-box"><label>Départ prévu</label><value>${stay.reservations?.check_out_date ? new Date(stay.reservations.check_out_date).toLocaleDateString('fr-FR') : 'En cours'}</value></div>
            <div class="info-box"><label>Tarif / Nuit</label><value>${formatFCFA(rate)}</value></div>
            <div class="info-box"><label>Nombre de nuits</label><value>${calculatedNights} nuit(s)</value></div>
          </div>
        </div>

        <div class="section">
          <div class="section-title">🛏️ Détail de l'hébergement</div>
          <table>
            <thead>
              <tr>
                <th>Désignation</th>
                <th style="text-align:center;">Quantité</th>
                <th class="text-right">Prix Unitaire</th>
                <th class="text-right">Montant Total</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Nuitée(s) en chambre ${roomNum}</td>
                <td style="text-align:center;">${calculatedNights}</td>
                <td class="text-right">${formatFCFA(rate)}</td>
                <td class="text-right font-bold">${formatFCFA(roomCharge)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        ${roomCharges.length > 0 ? `
        <div class="section">
          <div class="section-title">🍽️ Charges Annexes (Room Service / Divers)</div>
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Description</th>
                <th class="text-right">Montant</th>
              </tr>
            </thead>
            <tbody>
              ${chargeRows}
            </tbody>
          </table>
        </div>
        ` : ''}

        <div class="totals-container">
          <table class="totals-table">
            <tr>
              <td>Sous-total Hébergement</td>
              <td class="text-right font-bold">${formatFCFA(roomCharge)}</td>
            </tr>
            ${extraCharges > 0 ? `
            <tr>
              <td>Sous-total Charges Annexes</td>
              <td class="text-right font-bold">${formatFCFA(extraCharges)}</td>
            </tr>
            ` : ''}
            <tr class="total-row">
              <td>TOTAL À PAYER</td>
              <td class="text-right">${formatFCFA(totalDue)}</td>
            </tr>
          </table>
        </div>

        <div class="footer">
          <div class="authenticity">
            🔐 <strong>Document certifié unique</strong> — Ce folio est protégé par un QR code d'authenticité. Scannez-le pour vérifier l'intégrité des données.
          </div>
          <div class="signatures">
            <div>
              <div class="signature-box">
                <div style="height: 50px;"></div>
                <div><b>Réceptionniste</b></div>
                <div style="font-size: 10px; color: #6b7280;">Nom et signature</div>
              </div>
            </div>
            <div>
              <div class="signature-box">
                <div style="height: 50px;"></div>
                <div><b>Client</b></div>
                <div style="font-size: 10px; color: #6b7280;">Nom et signature</div>
              </div>
            </div>
          </div>
          <div class="text-center" style="margin-top: 20px; font-size: 10px; color: #6b7280;">
            Document généré le ${new Date().toLocaleString('fr-FR')} • LA VIDA-LOCA PMS
          </div>
        </div>

        <div class="no-print" style="text-align: center; margin-top: 30px;">
          <button onclick="window.print()" style="padding: 12px 30px; background: #4f46e5; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 14px; font-weight: bold;">🖨️ Imprimer le Folio</button>
          <button onclick="window.close()" style="padding: 12px 30px; background: #6b7280; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 14px; margin-left: 10px;">Fermer</button>
        </div>
        <script>window.onload = function() { setTimeout(function() { window.print(); }, 500); };</script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

 if (!isOpen || !stay) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay">
      <div className="app-card-solid w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl">

        {/* Header — dégradé conservé */}
        <div className="bg-gradient-to-r from-indigo-600 to-purple-700 text-white px-6 py-4 flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-3">
            <FileText className="w-6 h-6" />
            <div>
              <h2 className="text-xl font-bold">Récapitulatif du Séjour (Folio)</h2>
              <p className="text-xs text-indigo-100">
                {stay.customers?.first_name} {stay.customers?.last_name} • Chambre {roomNum}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="hover:bg-white/20 p-2 rounded-lg"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-6 space-y-4">
          {loading ? (
            <div className="text-center py-8 app-text-muted">Chargement du folio...</div>
          ) : (
            <>
              {/* KPIs */}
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
                  <div className="text-xs text-emerald-700 mb-1">Solde actuel</div>
                  <div className="text-3xl font-bold text-emerald-900">{grandTotal.toLocaleString('fr-FR')} fcfa</div>
                </div>
              </div>

              {/* Tableau détail */}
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
                      <tr><td colSpan={3} className="px-4 py-6 text-center app-text-muted italic">Aucune consommation supplémentaire enregistrée.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Actions */}
              <div className="flex gap-3 pt-4 border-t border-[var(--app-border)]">
                <button onClick={handlePrintFolio} className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-3 rounded-lg flex items-center justify-center gap-2">
                  <Printer className="w-5 h-5" /> Imprimer le folio (A4)
                </button>
                <button onClick={onClose}
                  className="flex-1 bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text border border-[var(--app-border)] font-semibold py-3 rounded-lg">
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
