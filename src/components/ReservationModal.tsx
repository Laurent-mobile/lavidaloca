'use client';
import { useState, useEffect, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  X, User, Calendar, Bed, FileText, UserPlus, ArrowLeft, Award, LogIn,
  AlertCircle, AlertTriangle, Crown, Star, Eraser, User as UserIcon
} from 'lucide-react';
import CustomerHistoryModal from './CustomerHistoryModal';
import { addToOutbox } from '@/lib/outbox';

interface Props {
  siteId: string;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  preselectRoomId?: string;
  editingReservation?: any;
}

type Mode = 'RESERVATION' | 'WALK_IN';
type CustomerType = 'ORDINAIRE' | 'VIP' | 'BOSS';

const formatDateFr = (dateString: string) => {
  if (!dateString) return '';
  return new Date(dateString).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
};

const TRANSPORT_OPTIONS = [
  { value: 'AVION', label: '🛫 Avion' },
  { value: 'TRAIN', label: '🚆 Train' },
  { value: 'VOITURE', label: '🚗 Voiture' },
  { value: 'BUS', label: '🚌 Bus' },
  { value: 'MOTO', label: '🏍️ Moto' },
  { value: 'AUTRE', label: '❓ Autre' },
];

const EMPTY_NEW_CUSTOMER = {
  type: 'IND',
  first_name: '',
  last_name: '',
  phone: '',
  email: '',
  nationality: 'BF',
  id_type: 'CNIB',
  id_number: '',
  date_of_birth: '',
  profession: '',
  address: '',
  coming_from: '',
  going_to: '',
  visit_purpose: '',
  id_issue_date: '',
  id_issue_place: '',
  transport_mode: '',
  vehicle_plate: '',
  client_signature: '',
  customer_type: 'ORDINAIRE' as CustomerType,
};

export default function ReservationModal({ siteId, isOpen, onClose, onSuccess, preselectRoomId, editingReservation }: Props) {
  const supabase = createClient();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isOnline, setIsOnline] = useState(true);
  const [mode, setMode] = useState<Mode>('RESERVATION');
  const [customers, setCustomers] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [rooms, setRooms] = useState<any[]>([]);
  const [showNewCustomerForm, setShowNewCustomerForm] = useState(false);
  const [showCustomerHistory, setShowCustomerHistory] = useState(false);
  const [lockedRoom, setLockedRoom] = useState<any>(null);
  const [roomReservations, setRoomReservations] = useState<any[]>([]);
  const [conflictReservation, setConflictReservation] = useState<any>(null);
  const [resolutionAction, setResolutionAction] = useState<'CHANGE_ROOM' | 'CANCEL_EXISTING'>('CHANGE_ROOM');
  const [resolutionMotif, setResolutionMotif] = useState('');

  const [form, setForm] = useState({
    customer_id: '', room_category_id: '', room_id: '',
    check_in_date: '', check_out_date: '',
    adults: 1, children: 0, nightly_rate: 0, deposit: 0, notes: '',
    discount_percent: 0,
    discount_reason: '',
  });

  const [newCustomer, setNewCustomer] = useState({ ...EMPTY_NEW_CUSTOMER });
  const [signatureDirty, setSignatureDirty] = useState(false);

  // Canvas signature
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

 useEffect(() => {
  if (isOpen) {
    setIsOnline(navigator.onLine);
    loadData();
    const today = new Date().toISOString().split('T')[0];
    const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];

    // ✅ RESET COMPLET À CHAQUE OUVERTURE
    setError('');
    setConflictReservation(null);
    setResolutionMotif('');
    setResolutionAction('CHANGE_ROOM');
    setShowNewCustomerForm(false);
    setShowCustomerHistory(false);
    setRoomReservations([]);

    if (editingReservation) {
      // Mode édition
      setMode('RESERVATION');
      setForm({
        customer_id: editingReservation.customer_id || '',
        room_category_id: editingReservation.room_category_id || '',
        room_id: editingReservation.room_id || '',
        check_in_date: editingReservation.check_in_date || today,
        check_out_date: editingReservation.check_out_date || tomorrow,
        adults: editingReservation.adults || 1,
        children: editingReservation.children || 0,
        nightly_rate: editingReservation.nightly_rate || 0,
        deposit: editingReservation.deposit || 0,
        notes: editingReservation.notes || '',
        discount_percent: Number(editingReservation.discount_percent) || 0,
        discount_reason: editingReservation.discount_reason || '',
      });
      setLockedRoom(null);   // ✅ Reset lockedRoom en mode édition
      if (editingReservation.room_id) {
        hydrateRoom(editingReservation.room_id);
      }
    } else if (preselectRoomId) {
      // ✅ Mode nouvelle réservation AVEC chambre pré-sélectionnée
      setMode('RESERVATION');
      setLockedRoom(null);   // ✅ Reset AVANT hydrate
      setForm({
        customer_id: '',
        room_category_id: '',
        room_id: '',
        check_in_date: today,
        check_out_date: tomorrow,
        adults: 1,
        children: 0,
        nightly_rate: 0,
        deposit: 0,
        notes: '',
        discount_percent: 0,
        discount_reason: '',
      });
      hydrateRoom(preselectRoomId);
    } else {
      // ✅ Mode nouvelle réservation SANS pré-sélection
      setMode('RESERVATION');
      setLockedRoom(null);
      setForm({
        customer_id: '',
        room_category_id: '',
        room_id: '',
        check_in_date: today,
        check_out_date: tomorrow,
        adults: 1,
        children: 0,
        nightly_rate: 0,
        deposit: 0,
        notes: '',
        discount_percent: 0,
        discount_reason: '',
      });
    }
  }
}, [isOpen, preselectRoomId, editingReservation]);

  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  useEffect(() => {
    if (!showNewCustomerForm) return;
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    setSignatureDirty(false);
  }, [showNewCustomerForm]);

  const hydrateRoom = async (roomId: string) => {
    try {
      const { data } = await supabase
        .from('rooms')
        .select('id, number, status, category_id, room_categories(id, code, name, base_price)')
        .eq('id', roomId)
        .maybeSingle();
      if (data) {
        const cat = Array.isArray(data.room_categories) ? data.room_categories[0] : data.room_categories;
        setLockedRoom({ id: data.id, number: data.number, category: cat?.name, code: cat?.code });
        setForm(prev => ({
          ...prev,
          room_id: data.id,
          room_category_id: cat?.id || '',
          nightly_rate: cat?.base_price || 0,
        }));
      }
    } catch (err) {
      console.error('Erreur pré-sélection chambre:', err);
    }
  };

  const loadRoomReservations = async (roomId: string) => {
    if (!roomId) { setRoomReservations([]); return; }
    const { data } = await supabase
      .from('reservations')
      .select('id, number, check_in_date, check_out_date, status, customers(last_name, first_name)')
      .eq('site_id', siteId)
      .eq('room_id', roomId)
      .in('status', ['CONFIRMED', 'CHECKED_IN'])
      .neq('id', editingReservation?.id || 'none')
      .order('check_in_date', { ascending: true });
    setRoomReservations((data || []).map(r => ({
      ...r,
      customers: Array.isArray(r.customers) ? r.customers[0] : r.customers,
    })));
  };

  const loadData = async () => {
    const isOffline = !navigator.onLine;
    try {
      const { data: cust } = await supabase
        .from('customers')
        .select('id, first_name, last_name, is_vip, customer_type, default_discount_percent')
        .eq('site_id', siteId)
        .order('last_name');
      if (cust) {
        setCustomers(cust);
        const { setCache } = await import('@/lib/localCache');
        setCache('customers', cust);
      }
    } catch (err) { console.error('Erreur chargement clients:', err); }
    if (isOffline) {
      const { getCache } = await import('@/lib/localCache');
      const c = getCache<any[]>('customers');
      if (c?.length) setCustomers(c);
      else setError('⚠️ Mode hors-ligne. Aucun client en cache. Utilisez "Nouveau".');
    }
    try {
      const { data: cat } = await supabase.from('room_categories').select('id, code, name, base_price').eq('site_id', siteId).order('code');
      if (cat) {
        setCategories(cat);
        const { setCache } = await import('@/lib/localCache');
        setCache('categories', cat);
      }
    } catch (err) { console.error('Erreur chargement catégories:', err); }
    if (isOffline) {
      const { getCache } = await import('@/lib/localCache');
      const cc = getCache<any[]>('categories');
      if (cc?.length) setCategories(cc);
      else setError('⚠️ Mode hors-ligne. Aucune catégorie en cache.');
    }
  };

  useEffect(() => {
    if (form.room_category_id) loadRooms(form.room_category_id);
    else setRooms([]);
  }, [form.room_category_id]);

  useEffect(() => {
    if (form.room_id) loadRoomReservations(form.room_id);
    else setRoomReservations([]);
  }, [form.room_id]);

  const loadRooms = async (categoryId: string) => {
    const isOffline = !navigator.onLine;
    if (isOffline) {
      const { getCache } = await import('@/lib/localCache');
      const cached = getCache<any[]>(`rooms_${categoryId}`);
      setRooms(cached || []);
      return;
    }
    try {
      const { data } = await supabase
        .from('rooms')
        .select('id, number, status, category_id')
        .eq('site_id', siteId)
        .eq('category_id', categoryId)
        .in('status', ['VACANT', 'RESERVED', 'OCCUPIED'])
        .order('number');
      if (data) {
        setRooms(data);
        const { setCache } = await import('@/lib/localCache');
        setCache(`rooms_${categoryId}`, data);
      } else setRooms([]);
    } catch (err) { console.error('Erreur chargement chambres:', err); setRooms([]); }
  };

  // ==================== GESTION CLIENT & RÉDUCTION ====================
  const handleCustomerChange = (customerId: string) => {
    const customer = customers.find(c => c.id === customerId);
    setForm(prev => ({ 
      ...prev, 
      customer_id: customerId,
      discount_percent: customer?.default_discount_percent || 0,
      discount_reason: customer?.customer_type ? `Client ${customer.customer_type}` : ''
    }));
  };

  // ==================== SIGNATURE CANVAS ====================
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

  const handleSignatureEnd = () => { drawingRef.current = false; };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setSignatureDirty(false);
    setNewCustomer({ ...newCustomer, client_signature: '' });
  };

  const captureSignature = (): string => {
    const canvas = canvasRef.current;
    if (!canvas || !signatureDirty) return '';
    return canvas.toDataURL('image/png');
  };

  // ==================== CRÉATION CLIENT ====================
  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    if (!newCustomer.last_name.trim()) { setError('Le nom est obligatoire.'); setLoading(false); return; }
    if (!newCustomer.id_number?.trim()) { setError('🪪 Le numéro de pièce (CNIB) est OBLIGATOIRE.'); setLoading(false); return; }
    if (newCustomer.id_number.trim().length < 5) { setError('Le numéro doit contenir au moins 5 caractères.'); setLoading(false); return; }

    const signature = captureSignature();

    const payload: any = {
      site_id: siteId,
      type: newCustomer.type,
      first_name: newCustomer.first_name.trim(),
      last_name: newCustomer.last_name.trim(),
      phone: newCustomer.phone?.trim() || null,
      email: newCustomer.email?.trim() || null,
      nationality: newCustomer.nationality?.trim() || null,
      id_type: newCustomer.id_type || 'CNIB',
      id_number: newCustomer.id_number.trim(),
      date_of_birth: newCustomer.date_of_birth || null,
      profession: newCustomer.profession?.trim() || null,
      address: newCustomer.address?.trim() || null,
      coming_from: newCustomer.coming_from?.trim() || null,
      going_to: newCustomer.going_to?.trim() || null,
      visit_purpose: newCustomer.visit_purpose?.trim() || null,
      id_issue_date: newCustomer.id_issue_date || null,
      id_issue_place: newCustomer.id_issue_place?.trim() || null,
      transport_mode: newCustomer.transport_mode || null,
      vehicle_plate: newCustomer.vehicle_plate?.trim() || null,
      client_signature: signature || null,
      customer_type: newCustomer.customer_type || 'ORDINAIRE',
      is_vip: newCustomer.customer_type === 'VIP' || newCustomer.customer_type === 'BOSS',
      data_entry_date: new Date().toISOString(),
    };

    if (!isOnline) {
      try {
        const { createClientOffline } = await import('@/lib/localCache');
        const newId = await createClientOffline(siteId, payload);
        setCustomers(prev => [...prev, { id: newId, ...payload }]);
        setForm(prev => ({ ...prev, customer_id: newId }));
        setShowNewCustomerForm(false);
        resetNewCustomer();
        setLoading(false);
        return;
      } catch (err: any) { setError(`Erreur hors-ligne: ${err.message}`); setLoading(false); return; }
    }

    const { data: customer, error } = await supabase.from('customers').insert(payload).select().single();

    if (error) { setError(`Erreur: ${error.message}`); setLoading(false); return; }
    setCustomers(prev => [...prev, customer]);
    setForm(prev => ({ ...prev, customer_id: customer.id }));
    setShowNewCustomerForm(false);
    resetNewCustomer();
    setLoading(false);
  };

  const resetNewCustomer = () => {
    setNewCustomer({ ...EMPTY_NEW_CUSTOMER });
    setSignatureDirty(false);
  };
// ✅ Génère un numéro unique côté base (atomique, pas de race condition)
const generateReservationNumber = async (): Promise<string> => {
  const { data, error } = await supabase.rpc('generate_reservation_number', {
    p_site_id: siteId
  });
  if (error || !data) {
    console.error('Erreur génération numéro:', error);
    // Fallback : timestamp en cas d'échec RPC
    return `RES-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`;
  }
  return data;
};
// ==================== SOUMISSION RÉSERVATION ====================
const handleSubmit = async (e: React.FormEvent) => {
  e.preventDefault();
  setLoading(true);
  setError('');

  // ── 1. VALIDATIONS ──────────────────────────────────────────────
  if (!form.customer_id || !form.room_category_id || !form.check_in_date) {
    setError('Veuillez remplir client, catégorie et date d\'arrivée.');
    setLoading(false);
    return;
  }
  const isWalkIn = mode === 'WALK_IN' && !editingReservation;
  if (!isWalkIn && !form.check_out_date) {
    setError('Date de départ obligatoire.');
    setLoading(false);
    return;
  }
  if (!isWalkIn && new Date(form.check_out_date) <= new Date(form.check_in_date)) {
    setError('La date de départ doit être postérieure à l\'arrivée.');
    setLoading(false);
    return;
  }

  // ── 2. DÉTERMINER LA CHAMBRE ────────────────────────────────────
  let roomId = form.room_id;
  let roomNumber = lockedRoom?.number || '';
  if (!roomId) {
    const { data: availableRoom } = await supabase
      .from('rooms')
      .select('id, number')
      .eq('site_id', siteId)
      .eq('category_id', form.room_category_id)
      .eq('status', 'VACANT')
      .order('number')
      .limit(1)
      .maybeSingle();
    if (!availableRoom) {
      setError('Aucune chambre libre dans cette catégorie.');
      setLoading(false);
      return;
    }
    roomId = availableRoom.id;
    roomNumber = availableRoom.number;
  }

  // ── 3. DÉTECTION DE CONFLIT ─────────────────────────────────────
  const { data: existingRes } = await supabase
    .from('reservations')
    .select('id, number, room_id, check_in_date, check_out_date, status, customer_id, customers(last_name, first_name), notes')
    .eq('site_id', siteId)
    .eq('room_id', roomId)
    .in('status', ['CONFIRMED', 'CHECKED_IN'])
    .lte('check_in_date', isWalkIn ? form.check_in_date : form.check_out_date)
    .gte('check_out_date', form.check_in_date)
    .neq('id', editingReservation?.id || 'none')
    .maybeSingle();

  const newIn = form.check_in_date;
  const newOut = isWalkIn ? form.check_in_date : form.check_out_date;

  const hasConflict = existingRes && (
    (existingRes.check_in_date < newOut && existingRes.check_out_date > newIn) ||
    (existingRes.check_out_date === newIn || existingRes.check_in_date === newOut)
  );

  let conflictMotifText = '';

  if (hasConflict) {
    setConflictReservation(existingRes);
    if (!resolutionMotif.trim()) {
      setError('⚠️ Conflit détecté. Veuillez choisir une action de résolution et fournir un motif obligatoire.');
      setLoading(false);
      return;
    }

    conflictMotifText = `RÉSOLU CONFLIT : ${resolutionMotif} (Nouvelle résa: ${isWalkIn ? 'Walk-in' : `${formatDateFr(newIn)} au ${formatDateFr(newOut)}`})`;

    if (resolutionAction === 'CANCEL_EXISTING') {
      const { error: cancelErr } = await supabase
        .from('reservations')
        .update({
          status: 'CANCELLED',
          notes: `${existingRes.notes ? existingRes.notes + ' | ' : ''}${conflictMotifText}`
        })
        .eq('id', existingRes.id);
      if (cancelErr) {
        setError(`Erreur annulation ancienne réservation: ${cancelErr.message}`);
        setLoading(false);
        return;
      }
    } else if (resolutionAction === 'CHANGE_ROOM') {
      if (roomId === existingRes.room_id) {
        setError('Vous avez choisi "Changer de chambre", mais la chambre sélectionnée est la même. Veuillez en sélectionner une autre.');
        setLoading(false);
        return;
      }
    }
  } else {
    setConflictReservation(null);
    setResolutionMotif('');
  }

  // ── 4. CALCULS FINANCIERS ───────────────────────────────────────
  const nights = isWalkIn
    ? 1
    : Math.ceil((new Date(form.check_out_date).getTime() - new Date(form.check_in_date).getTime()) / 86400000);
  const baseTotal = nights * form.nightly_rate;
  const discountAmount = baseTotal * (Number(form.discount_percent || 0) / 100);
  const finalTotal = baseTotal - discountAmount;

  const { data: { user } } = await supabase.auth.getUser();

  // ── 5. NUMÉRO DE RÉSERVATION (généré côté base) ─────────────────
  let reservationNumber = editingReservation?.number || '';
  if (!reservationNumber) {
    if (isOnline) {
      const { data: numData, error: numErr } = await supabase.rpc('generate_reservation_number', {
        p_site_id: siteId,
      });
      if (numErr || !numData) {
        console.error('Erreur génération numéro:', numErr);
        // Fallback timestamp si la RPC échoue
        reservationNumber = `RES-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`;
      } else {
        reservationNumber = numData;
      }
    } else {
      reservationNumber = `RES-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`;
    }
  }

  // ── 6. CONSTRUCTION DU PAYLOAD ──────────────────────────────────
  const reservationData = {
    site_id: siteId,
    number: reservationNumber,
    customer_id: form.customer_id,
    room_category_id: form.room_category_id,
    room_id: roomId,
    check_in_date: form.check_in_date,
    check_out_date: isWalkIn ? form.check_in_date : form.check_out_date,
    adults: form.adults,
    children: form.children,
    nightly_rate: form.nightly_rate,
    total_amount: finalTotal,
    original_total: baseTotal,
    discount_percent: form.discount_percent || 0,
    discount_amount: discountAmount,
    discount_reason: form.discount_reason || null,
    deposit: form.deposit,
    status: isWalkIn ? 'CHECKED_IN' : (editingReservation?.status || 'CONFIRMED'),
    notes: form.notes
      ? (conflictMotifText ? `${form.notes} | ${conflictMotifText}` : form.notes)
      : conflictMotifText,
  };

  // ── 7. MODE HORS-LIGNE ──────────────────────────────────────────
  if (!isOnline) {
    try {
      if (editingReservation) {
        await addToOutbox({
          type: 'UPDATE',
          table: 'reservations',
          data: { ...reservationData, id: editingReservation.id },
        });
      } else {
        await addToOutbox({ type: 'INSERT', table: 'reservations', data: reservationData });
        const newRoomStatus = isWalkIn
          ? 'OCCUPIED'
          : (form.check_in_date <= new Date().toISOString().split('T')[0] ? 'RESERVED' : null);
        if (newRoomStatus) {
          await addToOutbox({ type: 'UPDATE', table: 'rooms', data: { id: roomId, status: newRoomStatus } });
        }
        if (isWalkIn) {
          await addToOutbox({
            type: 'INSERT',
            table: 'stays',
            data: {
              room_id: roomId,
              customer_id: form.customer_id,
              check_in_at: new Date().toISOString(),
              status: 'IN_HOUSE',
              folio_balance: 0,
              nightly_rate: form.nightly_rate,
            },
          });
        }
      }
      setLoading(false);
      onSuccess();
      onClose();
      return;
    } catch (err: any) {
      setError(`Erreur hors-ligne: ${err.message}`);
      setLoading(false);
      return;
    }
  }

  // ── 8. MODE EN LIGNE ────────────────────────────────────────────
  if (editingReservation) {
    // === MODIFICATION ===
    const { error: updateError } = await supabase
      .from('reservations')
      .update(reservationData)
      .eq('id', editingReservation.id);
    if (updateError) {
      setError(`Erreur modification: ${updateError.message}`);
      setLoading(false);
      return;
    }
    alert(`✅ Réservation ${reservationNumber} modifiée avec succès !`);
  } else {
    // === CRÉATION ===
    const { data: createdRes, error: resError } = await supabase
      .from('reservations')
      .insert(reservationData)
      .select('id')
      .single();

    if (resError || !createdRes) {
      setError(`Erreur réservation: ${resError?.message || 'Échec insertion'}`);
      setLoading(false);
      return;
    }

    if (isWalkIn) {
      const { error: stayErr } = await supabase.from('stays').insert({
        room_id: roomId,
        customer_id: form.customer_id,
        reservation_id: createdRes.id,
        check_in_at: new Date().toISOString(),
        status: 'IN_HOUSE',
        folio_balance: 0,
        nightly_rate: form.nightly_rate,
      });
      if (stayErr) {
        setError(`Réservation créée mais check-in échoué: ${stayErr.message}`);
        setLoading(false);
        return;
      }
      await supabase.from('rooms').update({ status: 'OCCUPIED' }).eq('id', roomId);
      alert(`✅ Check-in direct effectué !\nChambre ${roomNumber} occupée.`);
    } else if (form.check_in_date <= new Date().toISOString().split('T')[0]) {
      await supabase.from('rooms').update({ status: 'RESERVED' }).eq('id', roomId);
      alert(`✅ Réservation ${reservationNumber} créée — chambre ${roomNumber} marquée Réservée.`);
    } else {
      alert(`✅ Réservation ${reservationNumber} enregistrée pour le ${formatDateFr(form.check_in_date)}.\nLa chambre ${roomNumber} reste Libre jusqu'à l'arrivée.`);
    }
  }

  // ── 9. FIN ──────────────────────────────────────────────────────
  await new Promise(r => setTimeout(r, 400));
  setLoading(false);
  onSuccess();
  onClose();
};

  if (!isOpen) return null;

  const isEditMode = !!editingReservation;
  const isWalkIn = mode === 'WALK_IN' && !editingReservation;
  const needsPlate = ['VOITURE', 'MOTO', 'BUS'].includes(newCustomer.transport_mode);

  // Calculs pour l'affichage en temps réel
  const displayNights = mode === 'WALK_IN' ? 1 : (form.check_in_date && form.check_out_date ? Math.max(1, Math.ceil((new Date(form.check_out_date).getTime() - new Date(form.check_in_date).getTime()) / 86400000)) : 0);
  const displayBaseTotal = displayNights * form.nightly_rate;
  const displayDiscountAmount = displayBaseTotal * (Number(form.discount_percent || 0) / 100);
  const displayFinalTotal = displayBaseTotal - displayDiscountAmount;

  // Couleurs adaptées au thème sombre pour le formulaire nouveau client
  const darkLabel = 'text-indigo-200';
  const darkInput = 'w-full bg-indigo-900/70 border border-indigo-500/50 text-white placeholder-indigo-300/50 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400';
  const darkSelect = 'w-full bg-indigo-900/70 border border-indigo-500/50 text-white rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay">
      <div className="app-card-solid w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl">

        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-900 to-purple-900 text-white px-6 py-4 flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-3">
            <FileText className="w-6 h-6" />
            <h2 className="text-xl font-bold">{isEditMode ? 'Modifier la Réservation' : (mode === 'WALK_IN' ? 'Check-in direct (Walk-in)' : 'Nouvelle Réservation')}</h2>
          </div>
          <div className="flex items-center gap-2">
            {!isOnline && <span className="bg-red-500 text-white text-xs px-2 py-1 rounded font-medium">Hors ligne</span>}
            <button onClick={onClose} className="hover:bg-white/20 p-2 rounded-lg"><X className="w-5 h-5" /></button>
          </div>
        </div>

        {/* Toggles mode */}
        {!isEditMode && (
          <div className="px-6 pt-4">
            <div className="grid grid-cols-2 gap-2 bg-[var(--app-card-hover)] p-1 rounded-lg border border-[var(--app-border)]">
              <button type="button" onClick={() => setMode('RESERVATION')}
                className={`flex items-center justify-center gap-2 py-2 rounded-md text-sm font-semibold transition ${
                  mode === 'RESERVATION' ? 'bg-indigo-600 text-white shadow' : 'app-text-secondary'
                }`}>
                <Calendar className="w-4 h-4" /> Réservation
              </button>
              <button type="button" onClick={() => setMode('WALK_IN')}
                className={`flex items-center justify-center gap-2 py-2 rounded-md text-sm font-semibold transition ${
                  mode === 'WALK_IN' ? 'bg-emerald-600 text-white shadow' : 'app-text-secondary'
                }`}>
                <LogIn className="w-4 h-4" /> Check-in direct
              </button>
            </div>
            {mode === 'WALK_IN' && (
              <p className="text-xs text-emerald-700 mt-2 flex items-center gap-1">
                <LogIn className="w-3 h-3" /> Le client sera hébergé immédiatement : chambre passée en <b>Occupée</b> et séjour créé.
              </p>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="bg-red-50 text-red-700 p-3 rounded-lg border border-red-200 text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {conflictReservation && (
            <div className="bg-amber-50 border-2 border-amber-400 rounded-lg p-4 space-y-4">
              <div className="flex items-center gap-2 text-amber-900 font-bold">
                <AlertTriangle className="w-5 h-5" /> Conflit de réservation détecté
              </div>
              <div className="bg-[var(--app-card-solid)] p-3 rounded border border-amber-200 text-sm app-text space-y-1">
                <p><strong>Réservation en conflit :</strong> {conflictReservation.number}</p>
                <p><strong>Client :</strong> {conflictReservation.customers?.last_name || ''} {conflictReservation.customers?.first_name || ''}</p>
                <p><strong>Période :</strong> {formatDateFr(conflictReservation.check_in_date)} au {formatDateFr(conflictReservation.check_out_date)}</p>
              </div>
              <div>
                <label className="block text-sm font-semibold app-text mb-1">Action de résolution *</label>
                <select value={resolutionAction} onChange={(e) => setResolutionAction(e.target.value as any)} className="w-full app-input px-3 py-2 text-sm">
                  <option value="CHANGE_ROOM">🔄 Changer de chambre pour cette nouvelle réservation</option>
                  <option value="CANCEL_EXISTING">❌ Annuler la réservation existante (libérer la chambre)</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold app-text mb-1">Motif de la modification / résolution *</label>
                <textarea value={resolutionMotif} onChange={(e) => setResolutionMotif(e.target.value)} className="w-full app-input px-3 py-2 text-sm" rows={3} placeholder="Ex: Le client de la réservation existante a reporté son séjour..." required />
                <p className="text-[10px] text-amber-700 mt-1">💡 Ce motif sera enregistré dans l'historique des deux réservations pour traçabilité.</p>
              </div>
            </div>
          )}

          {lockedRoom && (
            <div className="bg-indigo-50 border-2 border-indigo-300 rounded-lg p-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bed className="w-5 h-5 text-indigo-700" />
                <div>
                  <div className="text-sm font-bold text-indigo-900">Chambre {lockedRoom.number} présélectionnée</div>
                  <div className="text-xs text-indigo-700">{lockedRoom.code} — {lockedRoom.category}</div>
                </div>
              </div>
              <button type="button" onClick={() => { setLockedRoom(null); setForm(p => ({ ...p, room_id: '', room_category_id: '', nightly_rate: 0 })); }}
                className="text-xs text-indigo-600 hover:text-indigo-800 flex items-center gap-1">
                <ArrowLeft className="w-3 h-3" /> Changer
              </button>
            </div>
          )}

          {/* Client */}
          <div>
            <label className="block text-sm font-medium app-text-secondary mb-1">
              <User className="w-4 h-4 inline mr-1" />Client *
            </label>
            {!showNewCustomerForm ? (
              <div className="flex gap-2">
                <select value={form.customer_id} onChange={(e) => handleCustomerChange(e.target.value)} className="flex-1 app-input px-3 py-2" required>
                  <option value="">-- Sélectionner un client --</option>
                  {customers.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.last_name} {c.first_name}
                      {c.customer_type === 'BOSS' ? ' 👑' : c.customer_type === 'VIP' || c.is_vip ? ' ⭐' : ''}
                    </option>
                  ))}
                </select>
                <button type="button" onClick={() => setShowNewCustomerForm(true)} className="flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-lg text-sm font-medium">
                  <UserPlus className="w-4 h-4" /> Nouveau
                </button>
                {form.customer_id && (
                  <button type="button" onClick={() => setShowCustomerHistory(true)} className="flex items-center gap-1 bg-purple-600 hover:bg-purple-700 text-white px-3 py-2 rounded-lg text-sm font-medium">
                    <Award className="w-4 h-4" /> Historique
                  </button>
                )}
              </div>
            ) : (
              /* ✅ BLOC NOUVEAU CLIENT — FOND SOMBRE + TEXTES LISIBLES */
              <div className="rounded-xl border border-indigo-500/40 bg-indigo-950/70 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-indigo-100 text-sm flex items-center gap-2">
                    <UserPlus className="w-4 h-4" /> Nouveau client
                  </h3>
                  <button type="button" onClick={() => { setShowNewCustomerForm(false); resetNewCustomer(); }}
                    className="text-xs text-indigo-300 hover:text-indigo-100 flex items-center gap-1 font-medium">
                    <ArrowLeft className="w-3 h-3" /> Retour à la liste
                  </button>
                </div>

                {/* Type + Nationalité */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={`block text-xs font-medium ${darkLabel} mb-1`}>Type</label>
                    <select value={newCustomer.type} onChange={(e) => setNewCustomer({ ...newCustomer, type: e.target.value })} className={darkSelect}>
                      <option value="IND" className="bg-indigo-900">Individuel</option>
                      <option value="ENT" className="bg-indigo-900">Entreprise</option>
                    </select>
                  </div>
                  <div>
                    <label className={`block text-xs font-medium ${darkLabel} mb-1`}>Nationalité</label>
                    <input type="text" value={newCustomer.nationality} onChange={(e) => setNewCustomer({ ...newCustomer, nationality: e.target.value })} className={darkInput} placeholder="BF" />
                  </div>
                </div>

                {/* Nom + Prénom */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={`block text-xs font-medium ${darkLabel} mb-1`}>Nom * <span className="text-red-400">(obligatoire)</span></label>
                    <input type="text" value={newCustomer.last_name} onChange={(e) => setNewCustomer({ ...newCustomer, last_name: e.target.value })} className={darkInput} required />
                  </div>
                  <div>
                    <label className={`block text-xs font-medium ${darkLabel} mb-1`}>Prénom</label>
                    <input type="text" value={newCustomer.first_name} onChange={(e) => setNewCustomer({ ...newCustomer, first_name: e.target.value })} className={darkInput} />
                  </div>
                </div>

                {/* Date naissance + Profession */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={`block text-xs font-medium ${darkLabel} mb-1`}>Date de naissance</label>
                    <input type="date" value={newCustomer.date_of_birth} onChange={(e) => setNewCustomer({ ...newCustomer, date_of_birth: e.target.value })} className={darkInput} />
                  </div>
                  <div>
                    <label className={`block text-xs font-medium ${darkLabel} mb-1`}>Profession</label>
                    <input type="text" value={newCustomer.profession} onChange={(e) => setNewCustomer({ ...newCustomer, profession: e.target.value })} className={darkInput} placeholder="Ex: Commerçant" />
                  </div>
                </div>

                {/* Téléphone + Email */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={`block text-xs font-medium ${darkLabel} mb-1`}>Téléphone</label>
                    <input type="tel" value={newCustomer.phone} onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })} className={darkInput} placeholder="+226 ..." />
                  </div>
                  <div>
                    <label className={`block text-xs font-medium ${darkLabel} mb-1`}>Email</label>
                    <input type="email" value={newCustomer.email} onChange={(e) => setNewCustomer({ ...newCustomer, email: e.target.value })} className={darkInput} />
                  </div>
                </div>

                {/* CNIB */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={`block text-xs font-medium ${darkLabel} mb-1`}>Type de pièce *</label>
                    <select value={newCustomer.id_type} onChange={(e) => setNewCustomer({ ...newCustomer, id_type: e.target.value })} className={darkSelect}>
                      <option value="CNIB" className="bg-indigo-900">CNIB</option>
                      <option value="PASSEPORT" className="bg-indigo-900">Passeport</option>
                      <option value="PERMIS" className="bg-indigo-900">Permis</option>
                      <option value="AUTRE" className="bg-indigo-900">Autre</option>
                    </select>
                  </div>
                  <div>
                    <label className={`block text-xs font-medium ${darkLabel} mb-1`}>N° Pièce d'identité * <span className="text-red-400">(obligatoire)</span></label>
                    <input type="text" value={newCustomer.id_number} onChange={(e) => setNewCustomer({ ...newCustomer, id_number: e.target.value })} className={darkInput + ' font-semibold'} placeholder="Ex: B1234567" required />
                  </div>
                </div>

                {/* Date + lieu délivrance CNIB */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={`block text-xs font-medium ${darkLabel} mb-1`}>Date de délivrance CNIB</label>
                    <input type="date" value={newCustomer.id_issue_date} onChange={(e) => setNewCustomer({ ...newCustomer, id_issue_date: e.target.value })} className={darkInput} />
                  </div>
                  <div>
                    <label className={`block text-xs font-medium ${darkLabel} mb-1`}>Lieu de délivrance</label>
                    <input type="text" value={newCustomer.id_issue_place} onChange={(e) => setNewCustomer({ ...newCustomer, id_issue_place: e.target.value })} className={darkInput} placeholder="Ex: Ouagadougou" />
                  </div>
                </div>

                {/* Adresse */}
                <div>
                  <label className={`block text-xs font-medium ${darkLabel} mb-1`}>Adresse complète</label>
                  <textarea value={newCustomer.address} onChange={(e) => setNewCustomer({ ...newCustomer, address: e.target.value })} rows={2} className={darkInput} placeholder="Rue, quartier, ville, pays..." />
                </div>

                {/* Venant de / Allant à */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={`block text-xs font-medium ${darkLabel} mb-1`}>Venant de</label>
                    <input type="text" value={newCustomer.coming_from} onChange={(e) => setNewCustomer({ ...newCustomer, coming_from: e.target.value })} className={darkInput} placeholder="Ville / pays d'origine" />
                  </div>
                  <div>
                    <label className={`block text-xs font-medium ${darkLabel} mb-1`}>Allant à</label>
                    <input type="text" value={newCustomer.going_to} onChange={(e) => setNewCustomer({ ...newCustomer, going_to: e.target.value })} className={darkInput} placeholder="Prochaine destination" />
                  </div>
                </div>

                {/* Motif */}
                <div>
                  <label className={`block text-xs font-medium ${darkLabel} mb-1`}>Motif du séjour</label>
                  <input type="text" value={newCustomer.visit_purpose} onChange={(e) => setNewCustomer({ ...newCustomer, visit_purpose: e.target.value })} className={darkInput} placeholder="Ex: Tourisme, Affaires, Transit..." />
                </div>

                {/* Transport */}
                <div>
                  <label className={`block text-xs font-medium ${darkLabel} mb-2`}>Moyen de transport</label>
                  <div className="grid grid-cols-3 gap-2">
                    {TRANSPORT_OPTIONS.map(opt => (
                      <button key={opt.value} type="button"
                        onClick={() => setNewCustomer({ ...newCustomer, transport_mode: newCustomer.transport_mode === opt.value ? '' : opt.value })}
                        className={`py-2 px-2 rounded-lg text-xs font-semibold border-2 transition-all ${
                          newCustomer.transport_mode === opt.value
                            ? 'bg-indigo-600 text-white border-indigo-400'
                            : 'bg-indigo-900/50 text-indigo-200 border-indigo-500/40 hover:border-indigo-400'
                        }`}>
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {needsPlate && (
                    <div className="mt-2">
                      <label className={`block text-xs font-medium ${darkLabel} mb-1`}>N° Plaque d'immatriculation *</label>
                      <input type="text" value={newCustomer.vehicle_plate}
                        onChange={(e) => setNewCustomer({ ...newCustomer, vehicle_plate: e.target.value.toUpperCase() })}
                        className={darkInput + ' font-mono uppercase'} placeholder="Ex: AB-123-CD" />
                    </div>
                  )}
                </div>

                {/* Type de client */}
                <div>
                  <label className={`block text-xs font-medium ${darkLabel} mb-2`}>Type de client</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['ORDINAIRE', 'VIP', 'BOSS'] as CustomerType[]).map(ct => {
                      const cfg = {
                        ORDINAIRE: { label: '👤 Ordinaire', active: 'bg-slate-600 text-white border-slate-400', Icon: UserIcon },
                        VIP: { label: '⭐ VIP', active: 'bg-purple-600 text-white border-purple-400', Icon: Star },
                        BOSS: { label: '👑 BOSS', active: 'bg-red-600 text-white border-red-400', Icon: Crown },
                      }[ct];
                      const Icon = cfg.Icon;
                      const isActive = newCustomer.customer_type === ct;
                      return (
                        <button key={ct} type="button" onClick={() => setNewCustomer({ ...newCustomer, customer_type: ct })}
                          className={`py-2 px-3 rounded-lg font-semibold text-sm border-2 transition-all flex items-center justify-center gap-1.5 ${
                            isActive ? cfg.active : 'bg-indigo-900/50 text-indigo-200 border-indigo-500/40 hover:border-indigo-400'
                          }`}>
                          <Icon className="w-4 h-4" /> {cfg.label.split(' ')[1]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Signature */}
                <div>
                  <label className={`block text-xs font-medium ${darkLabel} mb-2`}>Signature du client</label>
                  <div className="border-2 border-dashed border-indigo-500/40 rounded-lg bg-white p-1">
                    <canvas
                      ref={canvasRef}
                      width={600}
                      height={180}
                      className="w-full h-[140px] touch-none cursor-crosshair rounded"
                      onMouseDown={handleSignatureStart}
                      onMouseMove={handleSignatureMove}
                      onMouseUp={handleSignatureEnd}
                      onMouseLeave={handleSignatureEnd}
                      onTouchStart={handleSignatureStart}
                      onTouchMove={handleSignatureMove}
                      onTouchEnd={handleSignatureEnd}
                    />
                  </div>
                  <div className="flex items-center justify-between mt-1">
                    <p className="text-[10px] text-indigo-300">✍️ Signez avec la souris ou le doigt</p>
                    <button type="button" onClick={clearSignature}
                      className="flex items-center gap-1 text-xs text-red-400 hover:text-red-300 font-medium px-2 py-1">
                      <Eraser className="w-3 h-3" /> Effacer
                    </button>
                  </div>
                </div>

                <button type="button" onClick={handleCreateCustomer} disabled={loading}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold py-2.5 rounded-lg disabled:opacity-50">
                  {loading ? 'Création...' : '✅ Créer et sélectionner ce client'}
                </button>
              </div>
            )}
          </div>

          {/* Catégorie + Chambre */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium app-text-secondary mb-1">
                <Bed className="w-4 h-4 inline mr-1" />Catégorie *
              </label>
              <select value={form.room_category_id}
                onChange={(e) => { const cat = categories.find(c => c.id === e.target.value); setForm({ ...form, room_category_id: e.target.value, room_id: '', nightly_rate: cat?.base_price || 0 }); setLockedRoom(null); }}
                className="w-full app-input px-3 py-2" required>
                <option value="">-- Catégorie --</option>
                {categories.map(c => <option key={c.id} value={c.id}>{c.code} - {c.name} ({Number(c.base_price).toLocaleString('fr-FR')} F)</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium app-text-secondary mb-1">Chambre {isWalkIn ? '*' : '(auto si vide)'}</label>
              <select value={form.room_id} onChange={(e) => setForm({ ...form, room_id: e.target.value })} className="w-full app-input px-3 py-2">
                <option value="">-- Attribution automatique --</option>
                {rooms.map(r => <option key={r.id} value={r.id}>{r.number} ({r.status === 'VACANT' ? 'Libre' : r.status === 'RESERVED' ? 'Réservée' : 'Occupée'})</option>)}
              </select>
            </div>
            {form.room_id && roomReservations.length > 0 && (
              <div className="col-span-2 bg-amber-50 border border-amber-300 rounded-lg p-3">
                <div className="text-xs font-bold text-amber-900 mb-2 flex items-center gap-1">📌 Autres réservations sur cette chambre ({roomReservations.length})</div>
                <div className="space-y-1">
                  {roomReservations.map(r => (
                    <div key={r.id} className="text-xs text-amber-800 flex justify-between">
                      <span className="font-medium">{r.number}</span>
                      <span>{r.customers?.last_name} {r.customers?.first_name}</span>
                      <span className="font-semibold">{formatDateFr(r.check_in_date)} → {formatDateFr(r.check_out_date)}</span>
                    </div>
                  ))}
                </div>
                <p className="text-[10px] text-amber-700 mt-2">💡 Vérifiez qu'il n'y a pas de chevauchement avec votre nouvelle période.</p>
              </div>
            )}
          </div>

          {/* Dates */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium app-text-secondary mb-1">
                <Calendar className="w-4 h-4 inline mr-1" />Arrivée *
              </label>
              <input type="date" value={form.check_in_date} onChange={(e) => setForm({ ...form, check_in_date: e.target.value })} className="w-full app-input px-3 py-2" required />
            </div>
            <div>
              <label className="block text-sm font-medium app-text-secondary mb-1">
                <Calendar className="w-4 h-4 inline mr-1" />Départ {isWalkIn ? '' : '*'}
              </label>
              <input type="date" value={form.check_out_date} onChange={(e) => setForm({ ...form, check_out_date: e.target.value })} disabled={isWalkIn}
                className="w-full app-input px-3 py-2 disabled:opacity-60 disabled:cursor-not-allowed" required={!isWalkIn} />
            </div>
          </div>

          {/* Adultes / Enfants */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium app-text-secondary mb-1">Adultes</label>
              <input type="number" min="1" max="10" value={form.adults} onChange={(e) => setForm({ ...form, adults: Number(e.target.value) })} className="w-full app-input px-3 py-2" />
            </div>
            <div>
              <label className="block text-sm font-medium app-text-secondary mb-1">Enfants</label>
              <input type="number" min="0" max="10" value={form.children} onChange={(e) => setForm({ ...form, children: Number(e.target.value) })} className="w-full app-input px-3 py-2" />
            </div>
          </div>

          {/* Tarif / Acompte */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium app-text-secondary mb-1">Tarif nuit (FCFA) *</label>
              <input type="number" min="0" value={form.nightly_rate} onChange={(e) => setForm({ ...form, nightly_rate: Number(e.target.value) })} className="w-full app-input px-3 py-2" required />
            </div>
            <div>
              <label className="block text-sm font-medium app-text-secondary mb-1">Acompte (FCFA)</label>
              <input type="number" min="0" value={form.deposit} onChange={(e) => setForm({ ...form, deposit: Number(e.target.value) })} className="w-full app-input px-3 py-2" />
            </div>
          </div>

          {/* ✅ NOUVEAU : Bloc Réduction & Total Dynamique */}
          {/* ✅ Bloc Réduction & Total — compatible thème sombre/clair */}
{(form.check_in_date || isWalkIn) && form.nightly_rate > 0 && (
  <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-4 space-y-3">
    <h3 className="text-sm font-bold text-emerald-400 flex items-center gap-2">
      <Award className="w-4 h-4" /> Réduction & Total
    </h3>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <div>
        <label className="block text-xs font-medium app-text-secondary mb-1">
          Pourcentage de réduction (%)
        </label>
        <input
          type="number"
          min="0" max="100" step="0.5"
          value={form.discount_percent}
          onChange={(e) => setForm({ 
            ...form, 
            discount_percent: Number(e.target.value),
            discount_reason: form.discount_reason || 'Réduction manuelle'
          })}
          className="w-full app-input px-3 py-2 text-sm"
        />
      </div>
      <div>
        <label className="block text-xs font-medium app-text-secondary mb-1">
          Motif (optionnel)
        </label>
        <input
          type="text"
          value={form.discount_reason}
          onChange={(e) => setForm({ ...form, discount_reason: e.target.value })}
          placeholder="Ex: Client VIP, Partenaire..."
          className="w-full app-input px-3 py-2 text-sm"
        />
      </div>
    </div>

    <div className="border-t border-emerald-500/20 pt-2 space-y-1 text-sm">
      <div className="flex justify-between app-text-secondary">
        <span>Prix de base ({displayNights} nuit(s) × {form.nightly_rate.toLocaleString('fr-FR')} F)</span>
        <span className="font-medium app-text">{displayBaseTotal.toLocaleString('fr-FR')} FCFA</span>
      </div>
      {form.discount_percent > 0 && (
        <div className="flex justify-between text-red-400 font-medium">
          <span>− Réduction ({form.discount_percent}%) {form.discount_reason && `(${form.discount_reason})`}</span>
          <span>−{displayDiscountAmount.toLocaleString('fr-FR')} FCFA</span>
        </div>
      )}
      <div className="flex justify-between text-lg font-bold text-emerald-400 pt-1 border-t border-emerald-500/20">
        <span>Total à payer</span>
        <span>{displayFinalTotal.toLocaleString('fr-FR')} FCFA</span>
      </div>
    </div>
  </div>
)}

          <div>
            <label className="block text-sm font-medium app-text-secondary mb-1">Notes</label>
            <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} className="w-full app-input px-3 py-2" placeholder="Demandes spéciales..." />
          </div>

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose}
              className="flex-1 bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text border border-[var(--app-border)] font-semibold py-2.5 rounded-lg">
              Annuler
            </button>
            <button type="submit" disabled={loading}
              className={`flex-1 font-semibold py-2.5 rounded-lg disabled:opacity-50 text-white flex items-center justify-center gap-2 ${
                isWalkIn ? 'bg-emerald-600 hover:bg-emerald-700' : isOnline ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-amber-600 hover:bg-amber-700'
              }`}>
              {loading ? 'Enregistrement...'
                : isEditMode ? <><FileText className="w-4 h-4" /> Enregistrer les modifications</>
                : isWalkIn ? <><LogIn className="w-4 h-4" /> Check-in direct</>
                : <><FileText className="w-4 h-4" /> Confirmer la réservation</>}
            </button>
          </div>
        </form>
      </div>

      {showCustomerHistory && form.customer_id && (
        <CustomerHistoryModal siteId={siteId} customerId={form.customer_id} isOpen={showCustomerHistory} onClose={() => setShowCustomerHistory(false)} />
      )}
    </div>
  );
}

