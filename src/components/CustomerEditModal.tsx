//src/components/CustomerEditModal.tsx
'use client';
import { useState, useEffect, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  X, Save, User, CreditCard, MapPin, Plane, Briefcase, Calendar,
  FileText, Check, Eraser, Award, Printer, FileDown
} from 'lucide-react';

const TRANSPORT_OPTIONS = [
  { value: 'AVION', label: '🛫 Avion' },
  { value: 'TRAIN', label: '🚆 Train' },
  { value: 'VOITURE', label: '🚗 Voiture' },
  { value: 'BUS', label: '🚌 Bus' },
  { value: 'MOTO', label: '🏍️ Moto' },
  { value: 'AUTRE', label: '❓ Autre' },
];

const TRANSPORT_LABELS: Record<string, string> = {
  AVION: '🛫 Avion',
  TRAIN: '🚆 Train',
  VOITURE: '🚗 Voiture',
  BUS: '🚌 Bus',
  MOTO: '🏍️ Moto',
  AUTRE: '❓ Autre',
};

export default function CustomerEditModal({
  siteId, customer, isOpen, onClose, onSuccess,
}: {
  siteId: string;
  customer: any | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const supabase = createClient();
  const isEdit = !!customer;

  const [form, setForm] = useState<any>({
    first_name: '', last_name: '', phone: '', email: '', nationality: '',
    is_vip: false, id_number: '',
    date_of_birth: '', profession: '', address: '', coming_from: '', going_to: '',
    visit_purpose: '', id_issue_date: '', id_issue_place: '',
    transport_mode: '', vehicle_plate: '',
    client_signature: '',
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [signatureDirty, setSignatureDirty] = useState(false);

  // Canvas de signature
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    if (customer) {
      setForm({
        first_name: customer.first_name || '',
        last_name: customer.last_name || '',
        phone: customer.phone || '',
        email: customer.email || '',
        nationality: customer.nationality || '',
        is_vip: customer.is_vip || false,
        id_number: customer.id_number || '',
        date_of_birth: customer.date_of_birth ? String(customer.date_of_birth).slice(0, 10) : '',
        profession: customer.profession || '',
        address: customer.address || '',
        coming_from: customer.coming_from || '',
        going_to: customer.going_to || '',
        visit_purpose: customer.visit_purpose || '',
        id_issue_date: customer.id_issue_date ? String(customer.id_issue_date).slice(0, 10) : '',
        id_issue_place: customer.id_issue_place || '',
        transport_mode: customer.transport_mode || '',
        vehicle_plate: customer.vehicle_plate || '',
        client_signature: customer.client_signature || '',
      });
    } else {
      setForm({
        first_name: '', last_name: '', phone: '', email: '', nationality: '',
        is_vip: false, id_number: '',
        date_of_birth: '', profession: '', address: '', coming_from: '', going_to: '',
        visit_purpose: '', id_issue_date: '', id_issue_place: '',
        transport_mode: '', vehicle_plate: '',
        client_signature: '',
      });
    }
    setErr('');
    setSignatureDirty(false);
  }, [customer, isOpen]);

  // Initialiser le canvas quand le modal s'ouvre
  useEffect(() => {
    if (!isOpen) return;
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    if (customer?.client_signature) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, c.width, c.height);
      };
      img.src = customer.client_signature;
    }
  }, [isOpen, customer]);

  const handleSignatureStart = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const getPoint = (evt: any) => {
      const clientX = 'touches' in evt ? evt.touches[0].clientX : evt.clientX;
      const clientY = 'touches' in evt ? evt.touches[0].clientY : evt.clientY;
      return {
        x: ((clientX - rect.left) / rect.width) * canvas.width,
        y: ((clientY - rect.top) / rect.height) * canvas.height,
      };
    };
    const p = getPoint(e);
    drawingRef.current = true;
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  };

  const handleSignatureMove = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const getPoint = (evt: any) => {
      const clientX = 'touches' in evt ? evt.touches[0].clientX : evt.clientX;
      const clientY = 'touches' in evt ? evt.touches[0].clientY : evt.clientY;
      return {
        x: ((clientX - rect.left) / rect.width) * canvas.width,
        y: ((clientY - rect.top) / rect.height) * canvas.height,
      };
    };
    const p = getPoint(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    setSignatureDirty(true);
  };

  const handleSignatureEnd = () => {
    drawingRef.current = false;
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setForm({ ...form, client_signature: '' });
    setSignatureDirty(true);
  };

  const captureSignature = (): string => {
    const canvas = canvasRef.current;
    if (!canvas) return form.client_signature || '';
    if (!signatureDirty) return form.client_signature || '';
    return canvas.toDataURL('image/png');
  };

  const submit = async () => {
    setErr('');
    if (!form.last_name.trim() || !form.first_name.trim()) {
      setErr('Le nom et le prénom sont obligatoires.');
      return;
    }
    setBusy(true);
    try {
      const signature = captureSignature();
      const payload: any = {
        site_id: siteId,
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        phone: form.phone?.trim() || null,
        email: form.email?.trim() || null,
        nationality: form.nationality?.trim() || null,
        is_vip: !!form.is_vip,
        id_number: form.id_number?.trim() || null,
        date_of_birth: form.date_of_birth || null,
        profession: form.profession?.trim() || null,
        address: form.address?.trim() || null,
        coming_from: form.coming_from?.trim() || null,
        going_to: form.going_to?.trim() || null,
        visit_purpose: form.visit_purpose?.trim() || null,
        id_issue_date: form.id_issue_date || null,
        id_issue_place: form.id_issue_place?.trim() || null,
        transport_mode: form.transport_mode || null,
        vehicle_plate: form.vehicle_plate?.trim() || null,
        client_signature: signature || null,
      };
      if (isEdit) {
        const { error } = await supabase.from('customers').update(payload).eq('id', customer.id);
        if (error) throw error;
      } else {
        payload.data_entry_date = new Date().toISOString();
        const { error } = await supabase.from('customers').insert(payload);
        if (error) throw error;
      }
      onSuccess();
      onClose();
    } catch (e: any) {
      setErr(e.message || 'Erreur inconnue');
    } finally {
      setBusy(false);
    }
  };

  // ==================== FICHE POLICE (3 par page A4 paysage) ====================
  const handlePrintPoliceForm = () => {
    const printWindow = window.open('', '_blank', 'width=1100,height=800');
    if (!printWindow) { alert('Veuillez autoriser les popups.'); return; }

    const nom = form.last_name || '';
    const prenom = form.first_name || '';
    const dateNaissance = form.date_of_birth
      ? new Date(form.date_of_birth).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
      : '';
    const nationalite = form.nationality || '';
    const profession = form.profession || '';
    const adresse = form.address || '';
    const venantDe = form.coming_from || '';
    const allantA = form.going_to || '';
    const motif = form.visit_purpose || '';
    const pieceIdentite = form.id_number || '';
    const dateDelivrance = form.id_issue_date
      ? new Date(form.id_issue_date).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
      : '';
    const lieuDelivrance = form.id_issue_place || '';
    const transport = form.transport_mode || '';
    const plaque = form.vehicle_plate || '';
    const dateEntree = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const heureArrivee = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const dateDuJour = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });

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
          <div class="field-row"><span class="label">Nom / Family name:</span> <span class="value underline">${nom}</span></div>
          <div class="field-row"><span class="label">Prénom(s) / Surname:</span> <span class="value underline">${prenom}</span></div>
          <div class="field-row"><span class="label">Né le / date of Birth:</span> <span class="value underline">${dateNaissance}</span></div>
          <div class="field-row"><span class="label">A/in:</span> <span class="value underline">Ouagadougou</span></div>
          <div class="field-row"><span class="label">Nationalité / Nationality:</span> <span class="value underline">${nationalite}</span></div>
          <div class="field-row"><span class="label">Profession / Occupation:</span> <span class="value underline">${profession}</span></div>
          <div class="field-row"><span class="label">Adresse complète / Permanent adress:</span> <span class="value underline">${adresse}</span></div>
          <div class="field-row"><span class="label">Venant de / Coming from:</span> <span class="value underline">${venantDe}</span></div>
          <div class="field-row"><span class="label">Allant de / Travelling to:</span> <span class="value underline">${allantA}</span></div>
          <div class="field-row"><span class="label">Motif du voyage / Reason of travelling:</span> <span class="value underline">${motif}</span></div>
          <div class="field-row"><span class="label">Pièce d'identité / Passport:</span></div>
          <div class="field-row"><span class="label">N°</span> <span class="value underline">${pieceIdentite}</span></div>
          <div class="field-row"><span class="label">Délivrée le / Date received:</span> <span class="value underline">${dateDelivrance}</span></div>
          <div class="field-row"><span class="label">A / country:</span> <span class="value underline">${lieuDelivrance}</span></div>
          <div class="field-row"><span class="label">Date entrée le / Entry in hôtel:</span> <span class="value underline">${dateEntree}</span></div>
          <div class="field-row"><span class="label">Chambre / room:</span> <span class="value underline">—</span></div>
          <div class="field-row"><span class="label">Sortie le:</span> <span class="value underline">—</span></div>
          <div class="field-row"><span class="label">Moyen de transport / Travelling by:</span> <span class="value underline">${TRANSPORT_LABELS[transport] || transport}</span></div>
          <div class="field-row"><span class="label">Avion / Plane:</span> <span class="checkbox">${isAvion ? '☑' : '☐'}</span></div>
          <div class="field-row"><span class="label">Train:</span> <span class="checkbox">${isTrain ? '☑' : '☐'}</span></div>
          <div class="field-row"><span class="label">Auto N° plaque numéralogie / Car number:</span> <span class="value underline">${plaque}</span></div>
          <div class="field-row"><span class="label">Date:</span> <span class="value underline">${dateDuJour}</span></div>
          <div class="field-row signature-row">
            <span class="label">Signature</span>
            <div class="signature-box">
              ${form.client_signature
                ? `<img src="${form.client_signature}" style="max-height:35px; max-width:80px;"/>`
                : '<span style="color:#999; font-size:10px;">(signature du client)</span>'}
            </div>
          </div>
        </div>
        <div class="footer">
          📞 +226 57 40 11 11 | ✉ lavidaloca@gmail.com | 🌐 @lavidaloca
        </div>
      </div>
    `;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Fiche Police - ${nom} ${prenom}</title>
        <style>
          @page { size: A4 landscape; margin: 0; }
          * { box-sizing: border-box; }
          body {
            font-family: Arial, sans-serif;
            font-size: 10px;
            margin: 0;
            padding: 0;
            color: #000;
          }
          .page {
            display: flex;
            flex-direction: row;
            width: 297mm;
            height: 210mm;
          }
          .fiche {
            width: 99mm;
            height: 210mm;
            padding: 4mm 5mm;
            display: flex;
            flex-direction: column;
            border-right: 1px dashed #999;
          }
          .fiche:last-child { border-right: none; }

          .header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            margin-bottom: 3mm;
            border-bottom: 1.5px solid #000;
            padding-bottom: 2mm;
          }
          .logo-section { display: flex; align-items: center; gap: 2mm; }
          .logo-icon { flex-shrink: 0; }
          .hotel-name {
            font-weight: bold;
            font-size: 11px;
            line-height: 1.2;
            letter-spacing: 0.5px;
          }
          .hotel-name .subtitle {
            font-size: 7px;
            font-weight: normal;
            letter-spacing: 1px;
          }
          .heure-arrivee {
            border: 1.5px solid #000;
            border-radius: 4mm;
            padding: 1.5mm 3mm;
            text-align: center;
            font-size: 8px;
            font-weight: bold;
            line-height: 1.3;
          }
          .heure-arrivee .heure {
            font-size: 12px;
            display: block;
            margin-top: 0.5mm;
            font-weight: bold;
          }

          .fields { flex: 1; }
          .field-row {
            margin-bottom: 1.2mm;
            line-height: 1.4;
            font-size: 9px;
          }
          .field-row .label {
            font-size: 8px;
            color: #333;
          }
          .field-row .value {
            font-weight: bold;
            font-size: 10px;
          }
          .field-row .value.underline {
            border-bottom: 1px dotted #666;
            display: inline-block;
            min-width: 35mm;
            padding: 0 1mm;
          }
          .field-row .checkbox {
            font-size: 12px;
            margin-left: 2mm;
          }
          .field-row.signature-row {
            margin-top: 2mm;
            display: flex;
            flex-direction: column;
          }
          .signature-box {
            border: 1px solid #999;
            height: 12mm;
            margin-top: 1mm;
            display: flex;
            align-items: center;
            justify-content: center;
            background: #fafafa;
          }

          .footer {
            font-size: 7px;
            text-align: center;
            border-top: 1px solid #ccc;
            padding-top: 1.5mm;
            margin-top: 2mm;
            color: #555;
          }

          @media print {
            body { margin: 0; padding: 0; }
            .fiche { page-break-inside: avoid; }
          }
        </style>
      </head>
      <body>
        <div class="page">
          ${ficheHTML}
          ${ficheHTML}
          ${ficheHTML}
        </div>
        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); }, 300);
          };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  if (!isOpen) return null;

  const needsPlate = ['VOITURE', 'MOTO', 'BUS'].includes(form.transport_mode);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay" onClick={onClose}>
      <div className="app-card-solid w-full max-w-3xl max-h-[92vh] rounded-xl overflow-hidden flex flex-col" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="bg-indigo-600 text-white px-6 py-4 flex items-center justify-between flex-shrink-0">
          <h3 className="text-lg font-bold flex items-center gap-2">
            <User className="w-5 h-5" /> {isEdit ? 'Modifier le client' : 'Nouveau client'}
          </h3>
          <button onClick={onClose} className="hover:bg-indigo-700 p-1 rounded"><X className="w-5 h-5" /></button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto">
          {err && (
            <div className="bg-red-50 border border-red-200 text-red-800 p-3 rounded-lg text-sm">
              ⚠️ {err}
            </div>
          )}

          {/* === Section 1 : Identité === */}
          <div>
            <h4 className="text-sm font-bold app-text flex items-center gap-2 mb-3 pb-1 border-b border-[var(--app-border)]">
              <User className="w-4 h-4 text-indigo-600" /> Identité
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium app-text-secondary mb-1">Nom *</label>
                <input type="text" required value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} className="w-full app-input px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium app-text-secondary mb-1">Prénom *</label>
                <input type="text" required value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} className="w-full app-input px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium app-text-secondary mb-1">Date de naissance</label>
                <input type="date" value={form.date_of_birth} onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })} className="w-full app-input px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium app-text-secondary mb-1">Profession</label>
                <input type="text" value={form.profession} onChange={(e) => setForm({ ...form, profession: e.target.value })} placeholder="Ex: Commerçant, Étudiant..." className="w-full app-input px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium app-text-secondary mb-1">Téléphone</label>
                <input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full app-input px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium app-text-secondary mb-1">Email</label>
                <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full app-input px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium app-text-secondary mb-1">Nationalité</label>
                <input type="text" value={form.nationality} onChange={(e) => setForm({ ...form, nationality: e.target.value })} className="w-full app-input px-3 py-2 text-sm" />
              </div>
              <div className="flex items-end">
                <label className="flex items-center gap-2 cursor-pointer text-sm app-text-secondary">
                  <input type="checkbox" checked={form.is_vip} onChange={(e) => setForm({ ...form, is_vip: e.target.checked })} className="w-4 h-4 accent-purple-600" />
                  <Award className="w-4 h-4 text-purple-600" /> Client VIP
                </label>
              </div>
            </div>
          </div>

          {/* === Section 2 : Pièce d'identité === */}
          <div>
            <h4 className="text-sm font-bold app-text flex items-center gap-2 mb-3 pb-1 border-b border-[var(--app-border)]">
              <CreditCard className="w-4 h-4 text-indigo-600" /> Pièce d'identité (CNIB / Passeport)
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium app-text-secondary mb-1">N° CNIB / Passeport</label>
                <input type="text" value={form.id_number} onChange={(e) => setForm({ ...form, id_number: e.target.value })} className="w-full app-input px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium app-text-secondary mb-1">Date de délivrance</label>
                <input type="date" value={form.id_issue_date} onChange={(e) => setForm({ ...form, id_issue_date: e.target.value })} className="w-full app-input px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium app-text-secondary mb-1">Lieu de délivrance</label>
                <input type="text" value={form.id_issue_place} onChange={(e) => setForm({ ...form, id_issue_place: e.target.value })} placeholder="Ex: Ouagadougou" className="w-full app-input px-3 py-2 text-sm" />
              </div>
            </div>
          </div>

          {/* === Section 3 : Adresse & voyage === */}
          <div>
            <h4 className="text-sm font-bold app-text flex items-center gap-2 mb-3 pb-1 border-b border-[var(--app-border)]">
              <MapPin className="w-4 h-4 text-indigo-600" /> Adresse & itinéraire
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium app-text-secondary mb-1">Adresse complète</label>
                <textarea value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} rows={2} placeholder="Rue, quartier, ville, pays..." className="w-full app-input px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium app-text-secondary mb-1">Venant de</label>
                <input type="text" value={form.coming_from} onChange={(e) => setForm({ ...form, coming_from: e.target.value })} placeholder="Ville / Pays d'origine" className="w-full app-input px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium app-text-secondary mb-1">Allant à</label>
                <input type="text" value={form.going_to} onChange={(e) => setForm({ ...form, going_to: e.target.value })} placeholder="Prochaine destination" className="w-full app-input px-3 py-2 text-sm" />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium app-text-secondary mb-1">Motif du séjour</label>
                <input type="text" value={form.visit_purpose} onChange={(e) => setForm({ ...form, visit_purpose: e.target.value })} placeholder="Ex: Tourisme, Affaires, Transit, Familial..." className="w-full app-input px-3 py-2 text-sm" />
              </div>
            </div>
          </div>

          {/* === Section 4 : Transport === */}
          <div>
            <h4 className="text-sm font-bold app-text flex items-center gap-2 mb-3 pb-1 border-b border-[var(--app-border)]">
              <Plane className="w-4 h-4 text-indigo-600" /> Moyen de transport
            </h4>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2 mb-3">
              {TRANSPORT_OPTIONS.map(opt => (
                <button key={opt.value} type="button" onClick={() => setForm({ ...form, transport_mode: form.transport_mode === opt.value ? '' : opt.value })}
                  className={`py-2.5 px-3 rounded-lg text-sm font-medium transition-all border-2 ${
                    form.transport_mode === opt.value
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-[var(--app-card-hover)] app-text-secondary border-transparent hover:border-[var(--app-border)]'
                  }`}>
                  {opt.label}
                </button>
              ))}
            </div>
            {needsPlate && (
              <div>
                <label className="block text-xs font-medium app-text-secondary mb-1">N° de plaque d'immatriculation *</label>
                <input type="text" value={form.vehicle_plate} onChange={(e) => setForm({ ...form, vehicle_plate: e.target.value.toUpperCase() })} placeholder="Ex: AB-123-CD" className="w-full app-input px-3 py-2 text-sm font-mono uppercase" />
              </div>
            )}
          </div>

          {/* === Section 5 : Signature === */}
          <div>
            <h4 className="text-sm font-bold app-text flex items-center gap-2 mb-3 pb-1 border-b border-[var(--app-border)]">
              <FileText className="w-4 h-4 text-indigo-600" /> Signature du client
            </h4>
            <div className="border-2 border-dashed border-[var(--app-border)] rounded-lg bg-white p-2">
              <canvas
                ref={canvasRef}
                width={600}
                height={200}
                className="w-full h-[160px] touch-none cursor-crosshair rounded"
                onMouseDown={handleSignatureStart}
                onMouseMove={handleSignatureMove}
                onMouseUp={handleSignatureEnd}
                onMouseLeave={handleSignatureEnd}
                onTouchStart={handleSignatureStart}
                onTouchMove={handleSignatureMove}
                onTouchEnd={handleSignatureEnd}
              />
            </div>
            <div className="flex items-center justify-between mt-2">
              <p className="text-[11px] app-text-muted">✍️ Signez avec la souris ou le doigt</p>
              <button type="button" onClick={clearSignature} className="flex items-center gap-1.5 text-xs text-red-600 hover:text-red-700 font-medium px-2 py-1">
                <Eraser className="w-3.5 h-3.5" /> Effacer
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-[var(--app-border)] flex gap-3 flex-shrink-0 bg-[var(--app-card-hover)]">
          <button onClick={onClose} className="flex-1 bg-white hover:bg-slate-50 app-text border border-[var(--app-border)] font-semibold py-2.5 rounded-lg text-sm">
            Annuler
          </button>
          <button
            onClick={handlePrintPoliceForm}
            disabled={!form.last_name.trim() || !form.first_name.trim()}
            className="flex-1 bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 text-white font-semibold py-2.5 rounded-lg text-sm flex items-center justify-center gap-2"
            title="Imprimer la fiche police (3 fiches par page A4)"
          >
            <Printer className="w-4 h-4" />
            Fiche Police
          </button>
          <button onClick={submit} disabled={busy} className="flex-1 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-semibold py-2.5 rounded-lg text-sm flex items-center justify-center gap-2">
            {busy ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Save className="w-4 h-4" />}
            {busy ? 'Enregistrement...' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}
