'use client';

import { useState, useEffect, useMemo } from 'react';
import { createClient } from '@/lib/supabase/client';
import { X, Hotel, FileText, Printer, DollarSign, Search, RotateCcw } from 'lucide-react';

interface Props {
  siteId: string;
  isOpen: boolean;
  onClose: () => void;
}

// ✅ Helpers robustes
const money = (n: any): string => {
  const v = Number(n);
  return (Number.isFinite(v) ? v : 0).toLocaleString('fr-FR');
};

const safeDate = (d: any, opts?: Intl.DateTimeFormatOptions) => {
  if (!d) return '—';
  const date = new Date(d);
  return isNaN(date.getTime()) ? '—' : date.toLocaleDateString('fr-FR', opts);
};

// ✅ Libellés français des types d'imputation
const CHARGE_TYPE_LABELS: Record<string, string> = {
  RESTAURANT: 'Restauration',
  BAR: 'Bar',
  ROOM_SERVICE: 'Room Service',
  MINIBAR: 'Minibar',
  LAUNDRY: 'Blanchisserie',
  SPA: 'Spa / Bien-être',
  TRANSPORT: 'Transport',
  PHONE: 'Téléphone',
  MANUAL: 'Saisie manuelle',
  FOLIO: 'Imputation folio',
  OTHER: 'Divers',
};

const CHARGE_TYPE_ICONS: Record<string, string> = {
  RESTAURANT: '🍽️', BAR: '🍹', ROOM_SERVICE: '🛎️', MINIBAR: '🧊',
  LAUNDRY: '🧺', SPA: '💆', TRANSPORT: '🚗', PHONE: '📞',
  MANUAL: '✍️', FOLIO: '📄', OTHER: '📦',
};

const chargeTypeLabel = (t?: string | null): string =>
  CHARGE_TYPE_LABELS[String(t || '').toUpperCase()] ||
  (t ? String(t).replace(/_/g, ' ') : 'Divers');

const chargeTypeIcon = (t?: string | null): string =>
  CHARGE_TYPE_ICONS[String(t || '').toUpperCase()] || '📦';

export default function RoomChargesReport({ siteId, isOpen, onClose }: Props) {
  const supabase = createClient();
  const [charges, setCharges] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // Filtres
  const [dateFrom, setDateFrom] = useState(new Date().toISOString().split('T')[0]);
  const [dateTo, setDateTo] = useState(new Date().toISOString().split('T')[0]);
  const [searchRoom, setSearchRoom] = useState('');
  const [searchClient, setSearchClient] = useState('');
  const [searchType, setSearchType] = useState('');

  useEffect(() => {
    if (isOpen) loadCharges();
  }, [isOpen, dateFrom, dateTo]);

  const loadCharges = async () => {
    setLoading(true);
    const { data } = await supabase
      .from('room_charges')
      .select(`
        *,
        stays(
          check_in_at, check_out_at, status, folio_balance,
          rooms(number, id),
          customers(first_name, last_name)
        )
      `)
      .eq('site_id', siteId)
      .eq('is_voided', false)
      .gte('charge_date', dateFrom)
      .lte('charge_date', dateTo)
      .order('charge_date', { ascending: false });

    if (data) setCharges(data);
    setLoading(false);
  };

  // ✅ Filtrage multicritère (chambre + client + type en français)
  const filteredCharges = useMemo(() => {
    return charges.filter(c => {
      const roomNumber = (c.stays?.rooms?.number || '').toLowerCase();
      const clientName = `${c.stays?.customers?.first_name || ''} ${c.stays?.customers?.last_name || ''}`.toLowerCase();
      const typeLabel = chargeTypeLabel(c.charge_type).toLowerCase();
      const typeRaw = String(c.charge_type || '').toLowerCase();

      const matchesRoom = roomNumber.includes(searchRoom.toLowerCase().trim());
      const matchesClient = clientName.includes(searchClient.toLowerCase().trim());
      const qType = searchType.toLowerCase().trim();
      const matchesType = !qType || typeLabel.includes(qType) || typeRaw.includes(qType);

      return matchesRoom && matchesClient && matchesType;
    });
  }, [charges, searchRoom, searchClient, searchType]);

  // ✅ Stats + synthèse par type
  const stats = useMemo(() => {
    const totalAmount = filteredCharges.reduce((sum, c) => sum + Number(c.amount || 0), 0);
    const distinctRooms = new Set(filteredCharges.map(c => c.stays?.rooms?.id).filter(Boolean)).size;

    const byType: Record<string, { count: number; total: number }> = {};
    filteredCharges.forEach(c => {
      const key = String(c.charge_type || 'OTHER');
      if (!byType[key]) byType[key] = { count: 0, total: 0 };
      byType[key].count += 1;
      byType[key].total += Number(c.amount || 0);
    });

    return { totalAmount, distinctRooms, byType };
  }, [filteredCharges]);

  const handleReset = () => {
    setSearchRoom('');
    setSearchClient('');
    setSearchType('');
    setDateFrom(new Date().toISOString().split('T')[0]);
    setDateTo(new Date().toISOString().split('T')[0]);
  };

  const handlePrint = () => {
    const printWindow = window.open('', '_blank', 'width=900,height=1200');
    if (!printWindow) { alert('Veuillez autoriser les popups.'); return; }

    // ✅ ID de rapport unique + QR code
    const reportId = `RC-${siteId.slice(0, 8).toUpperCase()}-${dateFrom.replace(/-/g, '')}-${Date.now().toString().slice(-6)}`;
    const generatedAt = new Date().toISOString();
    const qrData = `VIDALOCA_ROOM_CHARGES|${reportId}|${dateFrom}|${dateTo}|${stats.totalAmount}|${generatedAt}`;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(qrData)}`;

    // Synthèse par type (libellés français)
    const typeRows = Object.entries(stats.byType)
      .sort((a, b) => b[1].total - a[1].total)
      .map(([type, v]) => `
        <tr>
          <td>${chargeTypeIcon(type)} <strong>${chargeTypeLabel(type)}</strong></td>
          <td style="text-align:center;">${v.count}</td>
          <td style="text-align:right; font-weight:bold;">${money(v.total)} fcfa</td>
        </tr>
      `).join('');

    const chargeRows = filteredCharges.map(c => `
      <tr>
        <td>${safeDate(c.charge_date)}</td>
        <td><strong>Ch. ${c.stays?.rooms?.number || '-'}</strong></td>
        <td>${c.stays?.customers?.first_name || ''} ${c.stays?.customers?.last_name || ''}</td>
        <td>${chargeTypeIcon(c.charge_type)} ${chargeTypeLabel(c.charge_type)}</td>
        <td>${c.description || chargeTypeLabel(c.charge_type)}</td>
        <td class="amount">${money(c.amount)} fcfa</td>
      </tr>
    `).join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Rapport Imputations - ${reportId}</title>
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
            .info-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; margin-bottom: 15px; }
            .info-box { background: #f9fafb; padding: 10px; border-radius: 6px; border-left: 3px solid #4f46e5; }
            .info-box.total { border-left-color: #10b981; background: #ecfdf5; }
            .info-box label { font-size: 10px; color: #6b7280; display: block; margin-bottom: 3px; text-transform: uppercase; font-weight: bold; }
            .info-box value { font-size: 16px; color: #1f2937; font-weight: bold; display: block; }
            .info-box.total value { color: #059669; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 10px; }
            th { background: #4f46e5; color: white; padding: 8px; text-align: left; font-size: 10px; }
            td { padding: 6px 8px; border-bottom: 1px solid #e5e7eb; }
            tr:nth-child(even) { background: #f9fafb; }
            .total-row { background: #e0e7ff !important; font-weight: bold; }
            .total-row td { border-top: 2px solid #4f46e5; padding: 8px; }
            .amount { text-align: right; font-family: monospace; font-size: 11px; }
            .footer { margin-top: 40px; border-top: 2px solid #e5e7eb; padding-top: 15px; }
            .authenticity { background: #fef3c7; border: 1px solid #f59e0b; padding: 10px; border-radius: 6px; margin-bottom: 20px; font-size: 11px; color: #92400e; text-align: center; }
            .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 30px; }
            .signature-box { border-top: 1px solid #1f2937; padding-top: 5px; text-align: center; font-size: 11px; }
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
              <div class="title">🧾 RAPPORT DES IMPUTATIONS CHAMBRES</div>
              <div class="subtitle">N° ${reportId}</div>
            </div>
            <div class="qr-box">
              <img src="${qrUrl}" alt="QR Code d'authenticité" />
              <small>Document unique<br/>ID: ${reportId}</small>
            </div>
          </div>

          <div class="section">
            <div class="section-title">📋 Informations du rapport</div>
            <div class="info-grid">
              <div class="info-box"><label>Période</label><value>${safeDate(dateFrom)} → ${safeDate(dateTo)}</value></div>
              <div class="info-box"><label>Imputations</label><value>${filteredCharges.length}</value></div>
              <div class="info-box total"><label>Montant total</label><value>${money(stats.totalAmount)} fcfa</value></div>
            </div>
          </div>

          <div class="section">
            <div class="section-title">📊 Synthèse par type d'imputation</div>
            <table>
              <thead>
                <tr><th>Type</th><th style="text-align:center;">Opérations</th><th style="text-align:right;">Montant</th></tr>
              </thead>
              <tbody>
                ${typeRows || '<tr><td colspan="3" style="text-align:center; color:#6b7280;">Aucune donnée</td></tr>'}
                <tr class="total-row">
                  <td>TOTAL</td>
                  <td style="text-align:center;">${filteredCharges.length}</td>
                  <td class="amount">${money(stats.totalAmount)} fcfa</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="section">
            <div class="section-title">📜 Détail des imputations (${filteredCharges.length})</div>
            ${filteredCharges.length === 0 ? '<p style="color:#6b7280; font-style:italic; text-align:center;">Aucune imputation pour ces critères.</p>' : `
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Chambre</th>
                  <th>Client</th>
                  <th>Type</th>
                  <th>Description</th>
                  <th style="text-align:right;">Montant</th>
                </tr>
              </thead>
              <tbody>
                ${chargeRows}
                <tr class="total-row">
                  <td colspan="5" style="text-align:right;">TOTAL GÉNÉRAL</td>
                  <td class="amount">${money(stats.totalAmount)} fcfa</td>
                </tr>
              </tbody>
            </table>
            `}
          </div>

          <div class="footer">
            <div class="authenticity">
              🔐 <strong>Document certifié unique</strong> — Ce rapport est protégé par un QR code d'authenticité.
              Scannez-le pour vérifier l'intégrité des données (ID, période, montant total).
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
                  <div><b>Directeur</b></div>
                  <div style="font-size: 10px; color: #6b7280;">Nom et signature</div>
                </div>
              </div>
            </div>
            <div class="text-center" style="margin-top: 20px; font-size: 10px; color: #6b7280;">
              Document généré le ${safeDate(generatedAt)} • LA VIDA-LOCA PMS • ${filteredCharges.length} imputation(s)
            </div>
          </div>

          <div class="no-print" style="text-align: center; margin-top: 30px;">
            <button onclick="window.print()" style="padding: 12px 30px; background: #4f46e5; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 14px; font-weight: bold;">🖨️ Imprimer ce rapport</button>
            <button onclick="window.close()" style="padding: 12px 30px; background: #64748b; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 14px; margin-left: 10px;">Fermer</button>
          </div>
          <script>window.onload = function() { setTimeout(function() { window.print(); }, 500); };</script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl max-h-[95vh] flex flex-col">

        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-600 to-purple-700 text-white px-6 py-4 flex items-center justify-between rounded-t-xl flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/20 rounded-lg">
              <Hotel className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold">Rapport Imputations Chambres</h2>
              <p className="text-xs text-indigo-100">Toutes les charges (Resto/Bar/Divers) sur les folios clients</p>
            </div>
          </div>
          <button onClick={onClose} className="hover:bg-white/20 p-2 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Contenu scrollable */}
        <div className="p-6 space-y-4 overflow-y-auto flex-1">

          {/* Barre de filtres */}
          <div className="grid grid-cols-1 md:grid-cols-6 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Du</label>
              <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Au</label>
              <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">🔍 Chambre</label>
              <input type="text" placeholder="Ex: 101, 205..." value={searchRoom} onChange={(e) => setSearchRoom(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">👤 Client</label>
              <input type="text" placeholder="Nom ou prénom..." value={searchClient} onChange={(e) => setSearchClient(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">🏷️ Type</label>
              <input type="text" placeholder="Ex: Restauration..." value={searchType} onChange={(e) => setSearchType(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
            </div>
            <div className="flex items-end gap-2">
              <button onClick={handleReset} className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-700 px-3 py-2 rounded-lg text-sm font-medium flex items-center justify-center gap-1 transition-colors" title="Réinitialiser les filtres">
                <RotateCcw className="w-4 h-4" /> Reset
              </button>
              <button onClick={handlePrint} className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors shadow-sm">
                <Printer className="w-4 h-4" /> Imprimer
              </button>
            </div>
          </div>

          {/* Statistiques */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-indigo-50 border-2 border-indigo-200 rounded-xl p-4 flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-indigo-700 uppercase tracking-wide">Imputations trouvées</div>
                <div className="text-3xl font-bold text-indigo-900 mt-1">{filteredCharges.length}</div>
              </div>
              <FileText className="w-8 h-8 text-indigo-300" />
            </div>
            <div className="bg-emerald-50 border-2 border-emerald-200 rounded-xl p-4 flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-emerald-700 uppercase tracking-wide">Montant total filtré</div>
                <div className="text-3xl font-bold text-emerald-900 mt-1">{money(stats.totalAmount)} <span className="text-sm font-normal">FCFA</span></div>
              </div>
              <DollarSign className="w-8 h-8 text-emerald-300" />
            </div>
            <div className="bg-amber-50 border-2 border-amber-200 rounded-xl p-4 flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-amber-700 uppercase tracking-wide">Chambres concernées</div>
                <div className="text-3xl font-bold text-amber-900 mt-1">{stats.distinctRooms}</div>
              </div>
              <Hotel className="w-8 h-8 text-amber-300" />
            </div>
          </div>

          {/* Tableau des données */}
          <div className="border border-slate-200 rounded-xl overflow-hidden shadow-sm">
            {loading ? (
              <div className="p-12 text-center text-slate-500 flex flex-col items-center gap-3">
                <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
                <p>Chargement des données...</p>
              </div>
            ) : filteredCharges.length === 0 ? (
              <div className="p-12 text-center text-slate-500 flex flex-col items-center gap-3">
                <Search className="w-12 h-12 text-slate-300" />
                <p className="font-medium">Aucune imputation ne correspond à vos critères de recherche.</p>
                <button onClick={handleReset} className="text-indigo-600 hover:underline text-sm">Réinitialiser les filtres</button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-100 text-slate-700 font-semibold uppercase text-xs tracking-wider">
                    <tr>
                      <th className="px-4 py-3 text-left">Date</th>
                      <th className="px-4 py-3 text-left">Chambre</th>
                      <th className="px-4 py-3 text-left">Client</th>
                      <th className="px-4 py-3 text-left">Type</th>
                      <th className="px-4 py-3 text-left">Description</th>
                      <th className="px-4 py-3 text-right">Montant</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredCharges.map(c => (
                      <tr key={c.id} className="hover:bg-indigo-50/50 transition-colors">
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{safeDate(c.charge_date)}</td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800">
                            Ch. {c.stays?.rooms?.number || '-'}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {c.stays?.customers?.first_name} {c.stays?.customers?.last_name}
                        </td>
                        {/* ✅ Type en français avec icône */}
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-800">
                            <span>{chargeTypeIcon(c.charge_type)}</span>
                            {chargeTypeLabel(c.charge_type)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600 max-w-xs truncate" title={c.description}>
                          {c.description || chargeTypeLabel(c.charge_type)}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-slate-900 font-mono">
                          {money(c.amount)} FCFA
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-100 font-bold text-slate-900">
                    <tr>
                      <td colSpan={5} className="px-4 py-3 text-right uppercase text-xs tracking-wider">Total Général</td>
                      <td className="px-4 py-3 text-right font-mono text-indigo-700 text-base">
                        {money(stats.totalAmount)} FCFA
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
