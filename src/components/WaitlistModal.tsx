'use client';
import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  X, UserPlus, Clock, Trash2, ArrowLeft, User, CalendarCheck, LogIn, BedDouble, RefreshCw, CheckCircle2,
} from 'lucide-react';
import { addToOutbox } from '@/lib/outbox';

interface Props {
  siteId: string;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  prefillCategory?: string;
}

const todayStr = () => new Date().toISOString().split('T')[0];
const nextDay = (d: string) => new Date(new Date(d).getTime() + 86400000).toISOString().split('T')[0];
const nightsBetween = (a: string, b: string) =>
  Math.max(1, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000));
const money = (n: number) => Number(n || 0).toLocaleString('fr-FR');

export default function WaitlistModal({ siteId, isOpen, onClose, onSuccess, prefillCategory }: Props) {
  const supabase = createClient();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isOnline, setIsOnline] = useState(true);
  const [waitlist, setWaitlist] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [rooms, setRooms] = useState<any[]>([]);
  const [showNewCustomerForm, setShowNewCustomerForm] = useState(false);

  // ✅ Conversion liste d'attente → réservation / check-in
  const [active, setActive] = useState<{ item: any; mode: 'reservation' | 'checkin' } | null>(null);
  const [roomId, setRoomId] = useState('');
  const [converting, setConverting] = useState(false);

  const [form, setForm] = useState({
    customer_id: '',
    room_category_id: prefillCategory || '',
    check_in_date: '',
    check_out_date: '',
    adults: 1,
    children: 0,
    priority: 0,
    notes: '',
  });

  const [newCustomer, setNewCustomer] = useState({
    type: 'IND', first_name: '', last_name: '', id_number: '', phone: '', nationality: 'BF',
  });

  useEffect(() => {
    if (isOpen) {
      setIsOnline(navigator.onLine);
      loadData();
      setActive(null); setRoomId(''); setSuccessMsg(''); setError('');
      setForm(prev => ({
        ...prev,
        check_in_date: todayStr(),
        check_out_date: nextDay(todayStr()),
        room_category_id: prefillCategory || prev.room_category_id,
      }));
    }
  }, [isOpen, prefillCategory]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const loadData = async () => {
    const isOffline = !navigator.onLine;

    const { data: cust } = await supabase
      .from('customers').select('id, first_name, last_name, is_vip')
      .eq('site_id', siteId).order('last_name');
    if (cust) {
      setCustomers(cust);
      const { setCache } = await import('@/lib/localCache');
      setCache('customers', cust);
    } else if (isOffline) {
      const { getCache } = await import('@/lib/localCache');
      const cached = getCache<any[]>('customers');
      if (cached) setCustomers(cached);
    }

    const { data: cat } = await supabase
      .from('room_categories').select('id, code, name, base_price')
      .eq('site_id', siteId).order('code');
    if (cat) {
      setCategories(cat);
      const { setCache } = await import('@/lib/localCache');
      setCache('categories', cat);
    } else if (isOffline) {
      const { getCache } = await import('@/lib/localCache');
      const cached = getCache<any[]>('categories');
      if (cached) setCategories(cached);
    }

    // ✅ Chambres (pour la conversion)
    const { data: rm } = await supabase
      .from('rooms')
      .select('id, number, floor, status, category_id, room_categories(code, name, base_price)')
      .eq('site_id', siteId).order('number');
    if (rm) setRooms(rm);

    const { data: wl } = await supabase
      .from('waitlist')
      .select(`
        id, customer_id, room_category_id, check_in_date, check_out_date, adults, children,
        status, priority, notes, created_at, expires_at,
        customers (first_name, last_name, phone, is_vip),
        room_categories (code, name, base_price)
      `)
      .eq('site_id', siteId)
      .eq('status', 'WAITING')
      .order('priority', { ascending: false })
      .order('created_at', { ascending: true });
    if (wl) {
      setWaitlist(wl);
      const { setCache } = await import('@/lib/localCache');
      setCache('waitlist', wl);
    } else if (isOffline) {
      const { getCache } = await import('@/lib/localCache');
      const cached = getCache<any[]>('waitlist');
      if (cached) setWaitlist(cached);
    }
  };

  const vacantFor = (item: any) =>
    rooms.filter(r => r.status === 'VACANT' && (!item.room_category_id || r.category_id === item.room_category_id));

  const nextReservationNumber = async () => {
    const { count } = await supabase
      .from('reservations').select('*', { count: 'exact', head: true }).eq('site_id', siteId);
    return `RES-${new Date().getFullYear()}-${(count || 0) + 1}`;
  };

  // ✅ CONVERSION : liste d'attente → réservation OU check-in
  const confirmConvert = async () => {
    if (!active) return;
    const { item, mode } = active;
    if (!isOnline) { setError('La conversion nécessite une connexion internet.'); return; }

    setConverting(true); setError(''); setSuccessMsg('');
    try {
      const room = rooms.find(r => r.id === roomId) || null;
      if (mode === 'checkin' && !room) throw new Error('Choisissez une chambre libre pour le check-in.');

      const rate = Number(room?.room_categories?.base_price ?? item.room_categories?.base_price ?? 0);
      const checkIn = mode === 'checkin' ? todayStr() : (item.check_in_date || todayStr());
      const checkOut = item.check_out_date && item.check_out_date > checkIn ? item.check_out_date : nextDay(checkIn);
      const nights = nightsBetween(checkIn, checkOut);
      const number = await nextReservationNumber();

      // 1) Réservation
      const { data: res, error: resErr } = await supabase.from('reservations').insert({
        site_id: siteId,
        number,
        customer_id: item.customer_id,
        room_id: room?.id || null,
        room_category_id: item.room_category_id,
        check_in_date: checkIn,
        check_out_date: checkOut,
        adults: item.adults || 1,
        children: item.children || 0,
        nightly_rate: rate,
        total_amount: nights * rate,
        status: mode === 'checkin' ? 'CHECKED_IN' : 'CONFIRMED',
        notes: `Issue de la liste d'attente${item.notes ? ' — ' + item.notes : ''}`,
      }).select('id').single();
      if (resErr) throw resErr;

      // 2) Check-in direct : séjour + chambre occupée
      if (mode === 'checkin' && room) {
        const { error: stayErr } = await supabase.from('stays').insert({
          reservation_id: res.id,
          room_id: room.id,
          customer_id: item.customer_id,
          check_in_at: new Date().toISOString(),
          status: 'IN_HOUSE',
          folio_balance: 0,
          nightly_rate: rate,
        });
        if (stayErr) throw stayErr;

        const { error: roomErr } = await supabase.from('rooms').update({ status: 'OCCUPIED' }).eq('id', room.id);
        if (roomErr) throw roomErr;
      }

      // 3) Marquer l'attente comme convertie
      await supabase.from('waitlist').update({
        status: 'CONVERTED',
        notes: `${item.notes ? item.notes + ' — ' : ''}Converti en ${mode === 'checkin' ? 'check-in' : 'réservation'} (${number}) le ${new Date().toLocaleDateString('fr-FR')}`,
      }).eq('id', item.id);

      setSuccessMsg(
        `✅ ${item.customers?.last_name} ${item.customers?.first_name} → ` +
        (mode === 'checkin' ? `Check-in Ch. ${room?.number}` : `Réservation ${number}`)
      );
      setActive(null); setRoomId('');
      await loadData();
      onSuccess();
    } catch (e: any) {
      setError(e.message);
    }
    setConverting(false);
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true); setError('');
    if (!newCustomer.last_name.trim()) { setError('Le nom est obligatoire.'); setLoading(false); return; }

    const { data: customer, error } = await supabase.from('customers').insert({
      site_id: siteId,
      type: newCustomer.type,
      first_name: newCustomer.first_name,
      last_name: newCustomer.last_name,
      id_number: newCustomer.id_number,
      phone: newCustomer.phone,
      nationality: newCustomer.nationality,
    }).select().single();

    if (error) { setError(error.message); setLoading(false); return; }

    setCustomers(prev => [...prev, customer]);
    setForm(prev => ({ ...prev, customer_id: customer.id }));
    setShowNewCustomerForm(false);
    setNewCustomer({ type: 'IND', first_name: '', last_name: '', id_number: '', phone: '', nationality: 'BF' });
    setLoading(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true); setError('');
    if (!form.customer_id || !form.room_category_id) { setError('Client et catégorie obligatoires.'); setLoading(false); return; }

    const { data: { user } } = await supabase.auth.getUser();

    if (!isOnline) {
      try {
        await addToOutbox({
          type: 'INSERT', table: 'waitlist',
          data: {
            site_id: siteId, customer_id: form.customer_id, room_category_id: form.room_category_id,
            check_in_date: form.check_in_date, check_out_date: form.check_out_date,
            adults: form.adults, children: form.children, priority: form.priority,
            status: 'WAITING', notes: form.notes, created_by: user?.id,
          },
        });
        setLoading(false); onSuccess(); loadData();
        setForm({ ...form, customer_id: '', notes: '', priority: 0, adults: 1, children: 0 });
        return;
      } catch (err: any) { setError(`Erreur hors-ligne: ${err.message}`); setLoading(false); return; }
    }

    const { error } = await supabase.from('waitlist').insert({
      site_id: siteId, customer_id: form.customer_id, room_category_id: form.room_category_id,
      check_in_date: form.check_in_date, check_out_date: form.check_out_date,
      adults: form.adults, children: form.children, priority: form.priority,
      status: 'WAITING', notes: form.notes, created_by: user?.id,
    });

    if (error) setError(error.message);
    else {
      onSuccess(); loadData();
      setForm({ ...form, customer_id: '', notes: '', priority: 0, adults: 1, children: 0 });
    }
    setLoading(false);
  };

  const handleCancel = async (id: string) => {
    if (!isOnline) {
      await addToOutbox({ type: 'UPDATE', table: 'waitlist', data: { id, status: 'CANCELLED' } });
      loadData(); onSuccess(); return;
    }
    await supabase.from('waitlist').update({ status: 'CANCELLED' }).eq('id', id);
    loadData(); onSuccess();
  };

  const priorityLabels: Record<number, { label: string; color: string }> = {
    0: { label: 'Normal', color: 'bg-slate-200 text-slate-700' },
    1: { label: 'VIP', color: 'bg-purple-200 text-purple-900' },
    2: { label: 'Urgent', color: 'bg-red-200 text-red-900' },
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        <div className="bg-gradient-to-r from-indigo-900 to-purple-900 text-white px-6 py-4 flex items-center justify-between rounded-t-xl sticky top-0 z-10">
          <div className="flex items-center gap-3">
            <Clock className="w-6 h-6" />
            <h2 className="text-xl font-bold">Liste d'attente</h2>
          </div>
          <div className="flex items-center gap-2">
            {!isOnline && <span className="bg-red-500 text-white text-xs px-2 py-1 rounded font-medium">📴 Hors ligne</span>}
            <button onClick={onClose} className="hover:bg-white/20 p-2 rounded-lg"><X className="w-5 h-5" /></button>
          </div>
        </div>

        <div className="p-6 space-y-4">
          {error && <div className="bg-red-50 text-red-700 p-3 rounded-lg border border-red-200 text-sm">{error}</div>}
          {successMsg && (
            <div className="bg-emerald-50 text-emerald-800 p-3 rounded-lg border border-emerald-200 text-sm flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" /> {successMsg}
            </div>
          )}
          {!isOnline && (
            <div className="bg-amber-50 text-amber-900 p-3 rounded-lg border border-amber-200 text-sm">
              ⚠️ Mode hors-ligne. Les ajouts seront synchronisés automatiquement (conversion indisponible).
            </div>
          )}

          {waitlist.length > 0 && (
            <div>
              <h3 className="font-semibold text-slate-800 mb-2 flex items-center gap-2">
                <Clock className="w-4 h-4" /> En attente ({waitlist.length})
              </h3>
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {waitlist.map((item: any) => {
                  const prio = priorityLabels[item.priority] || priorityLabels[0];
                  const compatible = vacantFor(item);
                  const isActive = active?.item.id === item.id;
                  return (
                    <div key={item.id} className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-sm">
                              {item.customers?.last_name} {item.customers?.first_name}
                            </span>
                            {item.customers?.is_vip && <span className="text-xs">⭐</span>}
                            <span className={`text-xs px-2 py-0.5 rounded font-medium ${prio.color}`}>{prio.label}</span>
                            <span className="text-xs bg-indigo-100 text-indigo-900 px-2 py-0.5 rounded">
                              {item.room_categories?.code} • {money(item.room_categories?.base_price)} fcfa/nuit
                            </span>
                          </div>
                          <div className="text-xs text-slate-600 mt-1">
                            📞 {item.customers?.phone || '—'} • 📅 {item.check_in_date} → {item.check_out_date} •
                            👥 {item.adults || 1} ad.{(item.children || 0) > 0 ? ` + ${item.children} enf.` : ''}
                          </div>
                          {compatible.length === 0 && (
                            <div className="text-[11px] text-amber-700 mt-1">⚠️ Aucune chambre libre dans cette catégorie.</div>
                          )}
                        </div>
                        <div className="flex items-center gap-1 flex-shrink-0">
                          <button
                            onClick={() => { setActive({ item, mode: 'reservation' }); setRoomId(''); }}
                            disabled={!isOnline}
                            className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-semibold px-2 py-1.5 rounded"
                            title="Créer une réservation confirmée"
                          >
                            <CalendarCheck className="w-3.5 h-3.5" /> Résa
                          </button>
                          <button
                            onClick={() => { setActive({ item, mode: 'checkin' }); setRoomId(''); }}
                            disabled={!isOnline || compatible.length === 0}
                            className="flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-semibold px-2 py-1.5 rounded"
                            title={compatible.length === 0 ? 'Aucune chambre libre' : 'Check-in immédiat'}
                          >
                            <LogIn className="w-3.5 h-3.5" /> Check-in
                          </button>
                          <button onClick={() => handleCancel(item.id)} className="ml-1 text-red-600 hover:text-red-800 p-1" title="Annuler">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {isActive && (
                        <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                          <div className="text-sm font-semibold text-slate-800">
                            {active.mode === 'checkin'
                              ? `🔑 Check-in immédiat — ${item.customers?.last_name} ${item.customers?.first_name}`
                              : `📅 Réservation — ${item.customers?.last_name} ${item.customers?.first_name}`}
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">
                              <BedDouble className="w-3.5 h-3.5 inline mr-1" />
                              Chambre {active.mode === 'checkin' ? '*' : '(optionnelle)'}
                            </label>
                            <select
                              value={roomId}
                              onChange={e => setRoomId(e.target.value)}
                              className="w-full border border-slate-300 rounded-lg px-2 py-1.5 text-sm bg-white"
                            >
                              <option value="">-- Aucune / à assigner --</option>
                              {(active.mode === 'checkin' ? compatible : rooms.filter(r => r.status === 'VACANT')).map(r => (
                                <option key={r.id} value={r.id}>
                                  Ch. {r.number} • É{r.floor} • {r.room_categories?.code} • {money(r.room_categories?.base_price)} fcfa/nuit
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="flex gap-2">
                            <button
                              onClick={confirmConvert}
                              disabled={converting || (active.mode === 'checkin' && !roomId)}
                              className="flex-1 bg-orange-600 hover:bg-orange-700 disabled:bg-slate-300 text-white font-semibold py-2 rounded-lg text-sm flex items-center justify-center gap-2"
                            >
                              {converting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                              Confirmer
                            </button>
                            <button onClick={() => { setActive(null); setRoomId(''); }} className="px-4 bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold py-2 rounded-lg text-sm">
                              Annuler
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {waitlist.length === 0 && (
            <div className="text-center py-6 bg-slate-50 rounded-lg">
              <Clock className="w-8 h-8 mx-auto mb-2 text-slate-300" />
              <p className="text-sm text-slate-500">Aucun client en attente</p>
            </div>
          )}

          <div className="border-t border-slate-200 pt-4">
            <h3 className="font-semibold text-slate-800 mb-3 flex items-center gap-2">
              <UserPlus className="w-4 h-4" /> Ajouter à la liste d'attente
            </h3>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  <User className="w-3 h-3 inline mr-1" />Client *
                </label>
                {!showNewCustomerForm ? (
                  <div className="flex gap-2">
                    <select
                      value={form.customer_id}
                      onChange={(e) => setForm({ ...form, customer_id: e.target.value })}
                      className="flex-1 border border-slate-300 rounded px-2 py-1.5 text-sm"
                      required
                    >
                      <option value="">-- Sélectionner un client --</option>
                      {customers.map(c => (
                        <option key={c.id} value={c.id}>{c.last_name} {c.first_name} {c.is_vip ? '⭐' : ''}</option>
                      ))}
                    </select>
                    <button type="button" onClick={() => setShowNewCustomerForm(true)} className="flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded text-sm font-medium">
                      <UserPlus className="w-3 h-3" /> Nouveau
                    </button>
                  </div>
                ) : (
                  <div className="border border-emerald-200 rounded-lg p-3 bg-emerald-50 space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="font-semibold text-emerald-900 text-sm flex items-center gap-1"><UserPlus className="w-3 h-3" /> Nouveau client</h4>
                      <button type="button" onClick={() => setShowNewCustomerForm(false)} className="text-xs text-emerald-700 hover:text-emerald-900 flex items-center gap-1">
                        <ArrowLeft className="w-3 h-3" /> Retour
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-0.5">Type</label>
                        <select value={newCustomer.type} onChange={(e) => setNewCustomer({ ...newCustomer, type: e.target.value })} className="w-full border border-slate-300 rounded px-2 py-1 text-xs">
                          <option value="IND">Individuel</option>
                          <option value="ENT">Entreprise</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-0.5">Nationalité</label>
                        <input type="text" value={newCustomer.nationality} onChange={(e) => setNewCustomer({ ...newCustomer, nationality: e.target.value })} className="w-full border border-slate-300 rounded px-2 py-1 text-xs" placeholder="BF" />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-0.5">Nom *</label>
                        <input type="text" value={newCustomer.last_name} onChange={(e) => setNewCustomer({ ...newCustomer, last_name: e.target.value })} className="w-full border border-slate-300 rounded px-2 py-1 text-xs" required />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-0.5">Prénom</label>
                        <input type="text" value={newCustomer.first_name} onChange={(e) => setNewCustomer({ ...newCustomer, first_name: e.target.value })} className="w-full border border-slate-300 rounded px-2 py-1 text-xs" />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-0.5">Téléphone</label>
                        <input type="tel" value={newCustomer.phone} onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })} className="w-full border border-slate-300 rounded px-2 py-1 text-xs" placeholder="+226 ..." />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-0.5">N° Pièce d'identité</label>
                        <input type="text" value={newCustomer.id_number} onChange={(e) => setNewCustomer({ ...newCustomer, id_number: e.target.value })} className="w-full border border-slate-300 rounded px-2 py-1 text-xs" placeholder="CNI, Passeport..." />
                      </div>
                    </div>
                    <button type="button" onClick={handleCreateCustomer} disabled={loading} className="w-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-1.5 rounded disabled:opacity-50">
                      {loading ? 'Création...' : '✅ Créer et sélectionner ce client'}
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Catégorie *</label>
                  <select value={form.room_category_id} onChange={(e) => setForm({ ...form, room_category_id: e.target.value })} className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm" required>
                    <option value="">-- Catégorie --</option>
                    {categories.map(c => <option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Priorité</label>
                  <select value={form.priority} onChange={(e) => setForm({ ...form, priority: Number(e.target.value) })} className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm">
                    <option value="0">Normal</option>
                    <option value="1">VIP</option>
                    <option value="2">Urgent</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Arrivée souhaitée</label>
                  <input type="date" value={form.check_in_date} onChange={(e) => setForm({ ...form, check_in_date: e.target.value })} className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Départ souhaité</label>
                  <input type="date" value={form.check_out_date} onChange={(e) => setForm({ ...form, check_out_date: e.target.value })} className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Adultes</label>
                  <input type="number" min="1" value={form.adults} onChange={(e) => setForm({ ...form, adults: Number(e.target.value) })} className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Enfants</label>
                  <input type="number" min="0" value={form.children} onChange={(e) => setForm({ ...form, children: Number(e.target.value) })} className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm" placeholder="Ex: Client fidèle, préfère étage élevé..." />
              </div>

              <button
                type="submit"
                disabled={loading}
                className={`w-full font-semibold py-2 rounded-lg disabled:opacity-50 text-white ${isOnline ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-amber-600 hover:bg-amber-700'}`}
              >
                {loading ? 'Ajout...' : isOnline ? "➕ Ajouter à la liste d'attente" : '💾 Sauvegarder hors-ligne'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
