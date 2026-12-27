// src/app/(app)/hotel/chambres/page.tsx
'use client';
import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useProfile } from '@/hooks/useHotel';
import {
  Bed, Bath, Users, AlertCircle, Plus, Loader2,
  Clock, LogIn, Bell, Wrench, Settings, Building2, Calendar, CheckCircle, Edit, AlertTriangle, X,
  Crown, Star, User as UserIcon
} from 'lucide-react';
import ReservationModal from '@/components/ReservationModal';
import RoomActionModal from '@/components/RoomActionModal';
import WaitlistModal from '@/components/WaitlistModal';
import WaitlistAlert from '@/components/WaitlistAlert';
import MaintenanceModal from '@/components/MaintenanceModal';
import AdminModal from '@/components/AdminModal';
import RequirePermission from '@/components/RequirePermission';
import HotelWaterButton from '@/components/HotelWaterButton';

type CustomerType = 'ORDINAIRE' | 'VIP' | 'BOSS';

const CUSTOMER_TYPE_CONFIG: Record<CustomerType, {
  short: string; label: string; icon: any;
  badge: string; cardBorder: string; cardBg: string;
}> = {
  ORDINAIRE: {
    short: 'ORDINAIRE', label: 'Client ordinaire', icon: UserIcon,
    badge: 'bg-slate-100 text-slate-700 border-slate-300',
    cardBorder: '', cardBg: '',
  },
  VIP: {
    short: 'VIP', label: 'Client VIP', icon: Star,
    badge: 'bg-purple-100 text-purple-800 border-purple-300',
    cardBorder: 'border-purple-400', cardBg: 'bg-purple-50',
  },
  BOSS: {
    short: 'BOSS', label: 'BOSS (Propriétaire)', icon: Crown,
    badge: 'bg-red-100 text-red-800 border-red-300',
    cardBorder: 'border-red-400', cardBg: 'bg-red-50',
  },
};

const statusConfig: Record<string, { label: string; color: string; icon: any }> = {
  VACANT: { label: 'Libre', color: 'bg-emerald-100 border-emerald-400 text-emerald-900', icon: Bed },
  RESERVED: { label: 'Réservée', color: 'bg-amber-100 border-amber-400 text-amber-900', icon: Bed },
  OCCUPIED: { label: 'Occupée', color: 'bg-blue-100 border-blue-400 text-blue-900', icon: Users },
  DIRTY: { label: 'À nettoyer', color: 'bg-orange-100 border-orange-400 text-orange-900', icon: Bath },
  OUT_OF_ORDER: { label: 'Hors service', color: 'bg-red-100 border-red-400 text-red-900', icon: AlertCircle },
};

// Petit composant badge réutilisable
function CustomerBadge({ type, size = 'sm' }: { type?: CustomerType; size?: 'sm' | 'xs' | 'md' }) {
  const ct = (type || 'ORDINAIRE') as CustomerType;
  if (ct === 'ORDINAIRE') return null;
  const cfg = CUSTOMER_TYPE_CONFIG[ct];
  const Icon = cfg.icon;
  const cls =
    size === 'xs' ? 'px-1.5 py-0.5 text-[9px]' :
    size === 'md' ? 'px-2.5 py-1 text-xs' :
    'px-2 py-0.5 text-[10px]';
  const iconCls = size === 'xs' ? 'w-2.5 h-2.5' : size === 'md' ? 'w-3.5 h-3.5' : 'w-3 h-3';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border font-bold whitespace-nowrap ${cfg.badge} ${cls}`}>
      <Icon className={iconCls} /> {cfg.short}
    </span>
  );
}

export default function ChambresPage() {
  const supabase = createClient();
  const router = useRouter();
  const { siteId: profileSiteId, loading: profileLoading } = useProfile();

  const [rooms, setRooms] = useState<any[]>([]);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [upcomingReservations, setUpcomingReservations] = useState<any[]>([]);
  const [activeStays, setActiveStays] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState<any>(null);
  const [isRoomModalOpen, setIsRoomModalOpen] = useState(false);

  const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);
  const [waitlistCount, setWaitlistCount] = useState(0);
  const [showWaitlistAlert, setShowWaitlistAlert] = useState(false);

  const [isMaintenanceOpen, setIsMaintenanceOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [maintenanceRoomId, setMaintenanceRoomId] = useState<string | undefined>();
  const [reservationRoomId, setReservationRoomId] = useState<string | undefined>();

  const [todayResMap, setTodayResMap] = useState<Map<string, any>>(new Map());
  const [futureResMap, setFutureResMap] = useState<Map<string, any>>(new Map());
  const [selectedReservation, setSelectedReservation] = useState<any>(null);
  const [editingReservation, setEditingReservation] = useState<any>(null);
  const [syncing, setSyncing] = useState(false);
  const [maintenanceFromRoom, setMaintenanceFromRoom] = useState<string | undefined>();

  useEffect(() => {
    if (profileSiteId) loadData();
  }, [profileSiteId, refreshKey]);

  const loadData = async () => {
    setLoading(true);
    try {
      // ✅ 1. Synchroniser les statuts côté serveur (corrige les désynchros)
    await supabase.rpc('sync_room_statuses', { p_site_id: profileSiteId });
      // ✅ 2. Charger les chambres (avec statuts à jour)
    const { data: roomsData } = await supabase
      .from('rooms')
      .select('id, number, floor, status, category_id, out_of_order_reason, room_categories (code, name, base_price)')
      .eq('site_id', profileSiteId)
      .order('number', { ascending: true });

    if (roomsData) {
      setRooms(roomsData);
      const s = roomsData.reduce((acc: any, r: any) => { acc[r.status] = (acc[r.status] || 0) + 1; return acc; }, {});
      setStats(s);
    }

      // ✅ stays : on ajoute customer_type dans la jointure customers
      // ✅ CORRECTION : champs réels de la table "stays"
const { data: staysData } = await supabase
  .from('stays')
  .select(`
    id, check_in_at, check_out_at, status, nightly_rate, folio_balance,
    customer_id, room_id, reservation_id,
    customers(id, first_name, last_name, customer_type),
    rooms(id, number, site_id)
  `)
  .eq('status', 'IN_HOUSE')
  .eq('rooms.site_id', profileSiteId)
  .order('check_in_at', { ascending: false });

      const normalizedStays = (staysData || []).map((s: any) => {
        const customers = Array.isArray(s.customers) ? s.customers[0] : s.customers;
        return {
          ...s,
          rooms: Array.isArray(s.rooms) ? s.rooms[0] : s.rooms,
          customers: customers ? { ...customers, customer_type: (customers.customer_type || 'ORDINAIRE') as CustomerType } : customers,
          
        };
      });
      setActiveStays(normalizedStays);

      const todayStr = new Date().toISOString().split('T')[0];
      // ✅ reservations : customer_type dans la jointure customers
      // ✅ APRÈS — ajout des 4 champs de réduction
const { data: resData } = await supabase
  .from('reservations')
  .select(`
    id, number, room_id, customer_id, check_in_date, check_out_date, status,
    nightly_rate, adults, children, deposit, notes,
    discount_percent, discount_reason, original_total, discount_amount,
    customers (first_name, last_name, phone, customer_type),
    rooms (number),
    room_categories (code, name)
  `)
  .eq('site_id', profileSiteId)
  .in('status', ['CONFIRMED', 'CHECKED_IN'])
  .gte('check_in_date', todayStr)
  .order('check_in_date', { ascending: true });

      if (resData) {
        const { data: activeStaysData } = await supabase
          .from('stays')
          .select('reservation_id')
          .eq('status', 'IN_HOUSE');

        const activeReservationIds = new Set((activeStaysData || []).map((s: any) => s.reservation_id));
        const filteredReservations = resData
  .filter((r: any) => !activeReservationIds.has(r.id))
  .map((r: any) => {
    const customers = Array.isArray(r.customers) ? r.customers[0] : r.customers;
    return {
      ...r,
      customers: customers ? { ...customers, customer_type: (customers.customer_type || 'ORDINAIRE') as CustomerType } : customers,
    };
  });

        setUpcomingReservations(filteredReservations);

        const todayMap = new Map<string, any>();
        const futureMap = new Map<string, any>();
        for (const r of filteredReservations) {
          if (!r.room_id) continue;
          if (r.check_in_date === todayStr) todayMap.set(r.room_id, r);
          else if (!futureMap.has(r.room_id)) futureMap.set(r.room_id, r);
        }
        setTodayResMap(todayMap);
        setFutureResMap(futureMap);
      }

      const { count } = await supabase
        .from('waitlist')
        .select('*', { count: 'exact', head: true })
        .eq('site_id', profileSiteId)
        .eq('status', 'WAITING');
      if (count !== null) setWaitlistCount(count);

    } catch (err) {
      console.error('Erreur chargement:', err);
    } finally {
      setLoading(false);
    }
  };

  const syncRooms = async () => {
    if (!confirm('Synchroniser le statut des chambres avec les séjours actifs ?')) return;
    setSyncing(true);
    try {
      const stayRoomIds = activeStays.map(s => s.room_id).filter(Boolean);
      for (const rid of stayRoomIds) {
        await supabase.from('rooms').update({ status: 'OCCUPIED' }).eq('id', rid);
      }
      const { data: occupied } = await supabase
        .from('rooms').select('id').eq('site_id', profileSiteId).eq('status', 'OCCUPIED');
      for (const r of (occupied || [])) {
        if (!stayRoomIds.includes(r.id)) {
          await supabase.from('rooms').update({ status: 'DIRTY' }).eq('id', r.id);
        }
      }
      alert('✅ Synchronisation terminée');
      setRefreshKey(k => k + 1);
    } catch (e) { console.error(e); }
    setSyncing(false);
  };

const cancelReservation = async (res: any) => {
  if (!confirm(`⚠️ Confirmer l'annulation de la réservation ${res.number} ?\n\nClient : ${res.customers?.last_name || ''} ${res.customers?.first_name || ''}\nPériode : ${res.check_in_date} → ${res.check_out_date}\n\nCette action est irréversible.`)) return;

  try {
    // 1. Annuler la réservation
    const { error } = await supabase
      .from('reservations')
      .update({
        status: 'CANCELLED',
        cancelled_at: new Date().toISOString(),
        cancellation_reason: 'Annulée depuis le plan de chambres'
      })
      .eq('id', res.id);

    if (error) throw error;

    // ✅ 2. Libérer la chambre si elle était RESERVED (et pas d'autre résa active)
    if (res.room_id) {
      const { data: otherActive } = await supabase
        .from('reservations')
        .select('id')
        .eq('room_id', res.room_id)
        .in('status', ['CONFIRMED', 'CHECKED_IN'])
        .neq('id', res.id)
        .limit(1);

      if (!otherActive || otherActive.length === 0) {
        await supabase
          .from('rooms')
          .update({ status: 'VACANT' })
          .eq('id', res.room_id)
          .eq('status', 'RESERVED');
      }
    }

    alert(`✅ Réservation ${res.number} annulée.`);
    setRefreshKey(k => k + 1);
  } catch (err: any) {
    console.error('Erreur annulation:', err);
    alert(`❌ Erreur : ${err.message}`);
  }
};

  const roomsWithMultipleRes = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const r of upcomingReservations) {
      if (!r.room_id) continue;
      const list = map.get(r.room_id) || [];
      list.push(r);
      map.set(r.room_id, list);
    }
    const result: { roomNumber: string; count: number; periods: string; conflictType: string }[] = [];

    for (const [roomId, list] of map) {
      if (list.length < 2) continue;

      const sorted = [...list].sort((a, b) =>
        new Date(a.check_in_date).getTime() - new Date(b.check_in_date).getTime()
      );

      let hasOverlap = false;
      let overlapDetails: string[] = [];

      for (let i = 0; i < sorted.length - 1; i++) {
        const current = sorted[i];
        const next = sorted[i + 1];

        if (current.check_out_date > next.check_in_date) {
          hasOverlap = true;
          overlapDetails.push(`${current.number} (${current.check_in_date}→${current.check_out_date}) chevauche ${next.number} (${next.check_in_date}→${next.check_out_date})`);
        }
      }

      if (hasOverlap) {
        const roomNumber = rooms.find(r => r.id === roomId)?.number || '—';
        result.push({
          roomNumber,
          count: list.length,
          periods: sorted.map(r => `${r.check_in_date.slice(8,10)}/${r.check_in_date.slice(5,7)}→${r.check_out_date.slice(8,10)}/${r.check_out_date.slice(5,7)}`).join(' • '),
          conflictType: 'CHEVAUCHEMENT'
        });
      }
    }
    return result;
  }, [upcomingReservations, rooms]);

  // ✅ NOUVEAU : map roomId → type de client (depuis les stays actifs)
  const roomCustomerTypeMap = useMemo(() => {
    const map = new Map<string, CustomerType>();
    activeStays.forEach((s: any) => {
      if (s.room_id && s.customers?.customer_type) {
        map.set(s.room_id, s.customers.customer_type);
      }
    });
    return map;
  }, [activeStays]);

  // ✅ NOUVEAU : stats BOSS / VIP en séjour
  const customerStats = useMemo(() => {
    let boss = 0, vip = 0;
    activeStays.forEach((s: any) => {
      const ct = s.customers?.customer_type || 'ORDINAIRE';
      if (ct === 'BOSS') boss++;
      else if (ct === 'VIP') vip++;
    });
    return { boss, vip };
  }, [activeStays]);

  if (profileLoading || loading) {
    return (
      <div className="flex items-center justify-center py-12 app-bg">
        <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
      </div>
    );
  }
  if (!profileSiteId) return null;

  const total = rooms.length;
  const occupied = stats.OCCUPIED || 0;
  const occRate = total ? Math.round((occupied / total) * 100) : 0;
  const desync = activeStays.length !== occupied;

  const byCategory = rooms.reduce((acc: any, room: any) => {
    const catName = room.room_categories?.name || 'Non catégorisé';
    if (!acc[catName]) {
      acc[catName] = {
        name: catName,
        code: room.room_categories?.code || 'NC',
        price: room.room_categories?.base_price || 0,
        rooms: []
      };
    }
    acc[catName].rooms.push(room);
    return acc;
  }, {});

  const sortedCategories = Object.values(byCategory).sort((a: any, b: any) => b.price - a.price);

  const getDisplayStatus = (room: any) =>
    room.status !== 'VACANT' ? room.status : (todayResMap.has(room.id) ? 'RESERVED' : 'VACANT');

  const formatDateShort = (dateString: string) => {
    if (!dateString) return '';
    return new Date(dateString).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  };

  return (
    <RequirePermission perm="rooms">
      <div className="p-6 space-y-4 app-bg">
        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h1 className="text-2xl font-bold app-text">🚪 Chambres</h1>
            <p className="text-sm app-text-muted mt-1">Plan de l'hôtel — {total} chambre(s) • Clic gauche : Réserver/Actions • Clic droit : Maintenance</p>
          </div>
          <div className="flex gap-2 flex-wrap">
            <button onClick={() => setIsWaitlistOpen(true)} className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white px-3 py-2 rounded-lg text-sm font-medium relative">
              <Clock className="w-4 h-4" />
              <span className="hidden sm:inline">Liste d'attente</span>
              {waitlistCount > 0 && <span className="absolute -top-1 -right-1 bg-red-600 text-white text-xs font-bold rounded-full w-4 h-4 flex items-center justify-center">{waitlistCount}</span>}
            </button>

            <button onClick={() => router.push('/hotel/room-service')} className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 rounded-lg text-sm font-medium">
              <Building2 className="w-4 h-4" /> Room Service
            </button>

            <button onClick={() => router.push('/hotel/caisse')} className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-lg text-sm font-medium">
              <Bed className="w-4 h-4" /> Caisse
            </button>

            <button onClick={() => { setSelectedRoom(null); setIsModalOpen(true); }} className="flex items-center gap-2 bg-yellow-500 hover:bg-yellow-600 text-indigo-900 px-3 py-2 rounded-lg text-sm font-bold">
              <Plus className="w-4 h-4" /> Nouvelle Réservation
            </button>
          </div>
        </div>

        {/* Alerte de désynchronisation */}
        {desync && (
          <div className="bg-amber-50 border-2 border-amber-300 rounded-lg p-3 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 text-sm text-amber-900">
              <AlertCircle className="w-5 h-5 text-amber-600" />
              <span><b>{activeStays.length}</b> séjour(s) actif(s) ≠ <b>{occupied}</b> chambre(s) marquée(s) occupée(s).</span>
            </div>
            <button onClick={syncRooms} disabled={syncing} className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg disabled:opacity-50 flex items-center gap-1">
              {syncing ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle className="w-3 h-3" />}
              Synchroniser
            </button>
          </div>
        )}

        {/* ✅ Bandeau VIP / BOSS en séjour */}
        {(customerStats.boss > 0 || customerStats.vip > 0) && (
          <div className="flex flex-wrap gap-3">
            {customerStats.boss > 0 && (
              <div className="flex-1 min-w-[220px] flex items-center gap-3 bg-red-50 border-2 border-red-300 rounded-lg p-3">
                <div className="bg-red-600 p-2 rounded-lg">
                  <Crown className="w-5 h-5 text-white" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-red-700 uppercase">BOSS en séjour</div>
                  <div className="text-2xl font-bold text-red-900">{customerStats.boss}</div>
                </div>
              </div>
            )}
            {customerStats.vip > 0 && (
              <div className="flex-1 min-w-[220px] flex items-center gap-3 bg-purple-50 border-2 border-purple-300 rounded-lg p-3">
                <div className="bg-purple-600 p-2 rounded-lg">
                  <Star className="w-5 h-5 text-white" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-purple-700 uppercase">VIP en séjour</div>
                  <div className="text-2xl font-bold text-purple-900">{customerStats.vip}</div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {Object.entries(statusConfig).map(([key, cfg]) => {
            const Icon = cfg.icon;
            return (
              <div key={key} className={`rounded-lg border-2 p-3 ${cfg.color}`}>
                <div className="flex items-center justify-between">
                  <Icon className="w-5 h-5" />
                  <span className="text-2xl font-bold">{stats[key] || 0}</span>
                </div>
                <div className="text-xs mt-1">{cfg.label}</div>
              </div>
            );
          })}
        </div>

        {/* Taux d'occupation */}
        <div className="app-card p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium app-text-secondary">Taux d'occupation</span>
            <span className="text-xl font-bold app-text">{occRate}%</span>
          </div>
          <div className="w-full bg-[var(--app-border)] rounded-full h-2.5">
            <div className="bg-gradient-to-r from-blue-500 to-indigo-600 h-2.5 rounded-full" style={{ width: `${occRate}%` }} />
          </div>
        </div>

        {/* Plan + colonne droite */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-4">
            {sortedCategories.map((cat: any) => (
              <div key={cat.name} className="app-card overflow-hidden">
                <div className="bg-gradient-to-r from-indigo-600 to-purple-600 px-4 py-3 border-b border-indigo-200 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="bg-white/20 p-2 rounded-lg backdrop-blur-sm">
                      <Bed className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <h3 className="font-bold text-white text-base">{cat.name}</h3>
                      <p className="text-xs text-indigo-100">
                        Code: {cat.code} • {Number(cat.price).toLocaleString('fr-FR')} fcfa / nuit
                      </p>
                      <p className="text-[10px] text-indigo-200 mt-0.5">
                        🏢 Étages : {[...new Set(cat.rooms.map((r: any) => r.floor ?? '—'))].sort((a: any, b: any) => a - b).join(', ')}
                      </p>
                    </div>
                  </div>
                  <div className="bg-white/20 px-3 py-1 rounded-full text-xs font-bold text-white backdrop-blur-sm">
                    {cat.rooms.length} chambre{cat.rooms.length > 1 ? 's' : ''}
                  </div>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2 p-3">
                  {cat.rooms.map((room: any) => {
                    const ds = getDisplayStatus(room);
                    const cfg = statusConfig[ds] || statusConfig.VACANT;
                    const futureRes = ds === 'VACANT' ? futureResMap.get(room.id) : null;

                    // ✅ Type de client : depuis le stay actif OU la réservation du jour
                    const stayCt = roomCustomerTypeMap.get(room.id);
                    const todayResCt = todayResMap.get(room.id)?.customers?.customer_type;
                    const customerType: CustomerType | undefined = stayCt || todayResCt;
                    const isBoss = customerType === 'BOSS';
                    const isVip = customerType === 'VIP';
                    const ctCfg = customerType ? CUSTOMER_TYPE_CONFIG[customerType] : null;

                    return (
                      <button
                        key={room.id}
                        onClick={() => {
                          if (ds === 'VACANT') {
                            setReservationRoomId(room.id);
                            setIsModalOpen(true);
                          } else {
                            setSelectedRoom({ ...room, status: ds });
                            setSelectedReservation(todayResMap.get(room.id) || null);
                            setIsRoomModalOpen(true);
                          }
                        }}
                        onContextMenu={(e) => { e.preventDefault(); setMaintenanceRoomId(room.id); setIsMaintenanceOpen(true); }}
                        className={`rounded-lg border-2 p-2 text-left hover:shadow-md transition-all cursor-pointer relative ${cfg.color} ${
                          isBoss ? 'ring-2 ring-red-500 ring-offset-1' : isVip ? 'ring-2 ring-purple-500 ring-offset-1' : ''
                        }`}
                      >
                        {ds === 'OUT_OF_ORDER' && (
                          <div className="absolute -top-1 -right-1 bg-red-600 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs z-10">🔧</div>
                        )}

                        {/* ✅ Badge VIP / BOSS en coin */}
                        {customerType && customerType !== 'ORDINAIRE' && (
                          <div className="absolute -top-1 -left-1 z-10">
                            <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full border-2 shadow-sm ${
                              isBoss ? 'bg-red-600 border-red-700' : 'bg-purple-600 border-purple-700'
                            }`}>
                              {isBoss
                                ? <Crown className="w-3.5 h-3.5 text-white" />
                                : <Star className="w-3.5 h-3.5 text-white" />}
                            </span>
                          </div>
                        )}

                        {ds === 'VACANT' && (
                          <div className="absolute inset-0 bg-emerald-600/90 text-white flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity rounded-lg z-20">
                            <span className="font-bold text-sm flex items-center gap-1"><Plus className="w-4 h-4" /> Réserver</span>
                          </div>
                        )}

                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-base font-bold">{room.number}</span>
                            <span className="text-[9px] font-semibold text-slate-500 bg-white/60 px-1 py-0.5 rounded">📍 É{room.floor ?? '—'}</span>
                          </div>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/60 font-semibold">{cat.code}</span>
                        </div>
                        <div className="text-[10px] opacity-80">{cfg.label}</div>
                        <div className="text-[10px] mt-1 font-semibold">{Number(cat.price).toLocaleString('fr-FR')} fcfa</div>

                        {futureRes && (
                          <div className="text-[9px] mt-0.5 text-indigo-600 font-medium flex items-center gap-0.5">
                            📅 Réservée pour le {new Date(futureRes.check_in_date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })}
                          </div>
                        )}

                        {/* ✅ Si BOSS, bandeau discret */}
                        {isBoss && (
                          <div className="text-[8px] mt-1 text-red-700 font-bold uppercase tracking-wider">👑 BOSS</div>
                        )}
                        {isVip && (
                          <div className="text-[8px] mt-1 text-purple-700 font-bold uppercase tracking-wider">⭐ VIP</div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Colonne droite */}
          <div className="space-y-4">
            {/* ✅ Réservations à venir — badges + bordures */}
            <div className="app-card overflow-hidden">
              <div className="bg-amber-100 px-3 py-2 border-b border-amber-200">
                <h3 className="font-semibold text-amber-900 text-sm">📅 Réservations à venir ({upcomingReservations.length})</h3>
              </div>
              <div className="p-2 space-y-2 max-h-60 overflow-y-auto">
                {roomsWithMultipleRes.length > 0 && (
                  <div className="p-2 rounded-lg border-2 border-red-400 bg-red-100 text-red-900 text-xs">
                    <div className="font-bold mb-1 flex items-center gap-1">
                      <AlertTriangle className="w-4 h-4" />
                      ⚠️ Conflits de dates détectés :
                    </div>
                    {roomsWithMultipleRes.map(x => (
                      <div key={x.roomNumber} className="flex flex-col gap-0.5">
                        <span className="font-semibold">Ch. {x.roomNumber} ({x.count} résas)</span>
                        <span className="text-[10px]">{x.periods}</span>
                      </div>
                    ))}
                  </div>
                )}
                {upcomingReservations.length === 0 ? (
                  <p className="text-xs app-text-muted text-center py-4">Aucune réservation à venir</p>
                ) : (
                  upcomingReservations.map((res: any) => {
  const isToday = res.check_in_date === new Date().toISOString().split('T')[0];
  const isCheckIn = res.status === 'CHECKED_IN';
  const ct = (res.customers?.customer_type || 'ORDINAIRE') as CustomerType;
  const isBoss = ct === 'BOSS';
  const isVip = ct === 'VIP';

  return (
    <div
      key={res.id}
      className={`p-2 rounded-lg border group transition-all ${
        isBoss ? 'border-red-400 bg-red-50'
        : isVip ? 'border-purple-400 bg-purple-50'
        : isToday ? 'border-indigo-300 bg-indigo-50'
        : 'border-amber-200 bg-amber-50'
      }`}
    >
      <div className="flex items-start justify-between gap-1">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            {/* ✅ Couleur explicite ajoutée */}
            <span className="font-bold text-xs text-slate-900">{res.number}</span>
            {ct !== 'ORDINAIRE' && <CustomerBadge type={ct} size="xs" />}
            {isToday && (
              <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-indigo-600 text-white font-bold">
                AUJOURD'HUI
              </span>
            )}
            {isCheckIn && (
              <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-blue-600 text-white font-bold">
                EN SÉJOUR
              </span>
            )}
          </div>
          {/* ✅ Couleur explicite ajoutée */}
          <div className="text-xs truncate text-slate-800">
            👤 {res.customers?.last_name} {res.customers?.first_name}
          </div>
          {res.rooms?.number && (
            <div className="text-[10px] font-semibold text-amber-700">🚪 Ch. {res.rooms.number}</div>
          )}
          <div className="text-[10px] text-amber-600 mt-0.5">
            📅 {formatDateShort(res.check_in_date)} → {formatDateShort(res.check_out_date)}
          </div>
        </div>

                          <div className="flex items-center gap-1 flex-shrink-0">
                            <button
                              onClick={() => {
                                setEditingReservation(res);
                                setIsModalOpen(true);
                              }}
                              className="p-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg opacity-80 group-hover:opacity-100 transition-opacity"
                              title="Modifier la réservation"
                            >
                              <Edit className="w-3 h-3" />
                            </button>

                            {!isCheckIn && (
                              <button
                                onClick={() => cancelReservation(res)}
                                className="p-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg opacity-80 group-hover:opacity-100 transition-opacity"
                                title="Annuler la réservation"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* ✅ En séjour — badges + bordures */}
            <div className="app-card overflow-hidden">
              <div className="bg-blue-100 px-3 py-2 border-b border-blue-200">
                <h3 className="font-semibold text-blue-900 text-sm">🔑 En séjour ({activeStays.length})</h3>
              </div>
              <div className="p-2 space-y-2 max-h-72 overflow-y-auto">
                {activeStays.length === 0 ? (
                  <p className="text-xs app-text-muted text-center py-4">Aucun client en séjour</p>
                ) : (
                  activeStays.map((stay: any) => {
                    const ct = (stay.customers?.customer_type || 'ORDINAIRE') as CustomerType;
                    const ctCfg = CUSTOMER_TYPE_CONFIG[ct];
                    const isBoss = ct === 'BOSS';
                    const isVip = ct === 'VIP';
                    return (
                      <div
                        key={stay.id}
                        className={`p-2 rounded-lg border ${
                          isBoss ? 'border-red-300 bg-red-50'
                          : isVip ? 'border-purple-300 bg-purple-50'
                          : 'border-blue-200 bg-blue-50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="font-bold text-xs text-slate-900">🚪 Ch. {stay.rooms?.number || '—'}</div>
                          <div className="flex items-center gap-1.5">
                            {ct !== 'ORDINAIRE' && <CustomerBadge type={ct} size="xs" />}
                            {stay.reservations?.number && <span className="text-[10px] text-blue-700">{stay.reservations.number}</span>}
                          </div>
                        </div>
                        <div className="text-xs mt-0.5 text-slate-800">
                          👤 {stay.customers?.last_name} {stay.customers?.first_name}
                        </div>
                        <div className="text-[10px] text-slate-600 mt-1 flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          Depuis le {new Date(stay.check_in_at).toLocaleDateString('fr-FR')}
                        </div>
                        <div className="text-[10px] font-semibold text-blue-800 mt-1">
                          Folio : {Number(stay.folio_balance || 0).toLocaleString('fr-FR')} fcfa
                        </div>

                        {isBoss && (
                          <div className="mt-1.5 px-2 py-1 rounded bg-red-100 border border-red-200 text-[10px] text-red-800 font-semibold flex items-center gap-1">
                            <Crown className="w-3 h-3" />
                            BOSS — Crédit patron possible
                          </div>
                        )}

                        <div className="mt-1.5 pt-1.5 border-t border-blue-200">
                          <HotelWaterButton
                            siteId={profileSiteId}
                            stayId={stay.id}
                            customerId={stay.customer_id}
                            onSuccess={() => setRefreshKey(k => k + 1)}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* ✅ Légende */}
            <div className="app-card p-3 text-xs app-text-secondary">
              <div className="font-semibold app-text mb-2">🎨 Légende clients</div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-red-600">
                    <Crown className="w-3 h-3 text-white" />
                  </span>
                  <span><b>BOSS</b> — Propriétaire (crédit possible)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-purple-600">
                    <Star className="w-3 h-3 text-white" />
                  </span>
                  <span><b>VIP</b> — Gros client</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-slate-300">
                    <UserIcon className="w-3 h-3 text-slate-600" />
                  </span>
                  <span>Ordinaire (badge non affiché)</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Modals */}
        <ReservationModal
          siteId={profileSiteId}
          isOpen={isModalOpen}
          editingReservation={editingReservation}
          preselectRoomId={!editingReservation ? reservationRoomId : undefined}
          onClose={() => {
            setIsModalOpen(false);
            setReservationRoomId(undefined);
            setEditingReservation(null);
          }}
          onSuccess={() => {
            setReservationRoomId(undefined);
            setEditingReservation(null);
            setRefreshKey(k => k + 1);
            setIsModalOpen(false);
          }}
        />
        <RoomActionModal
          siteId={profileSiteId}
          room={selectedRoom}
          reservation={selectedReservation}
          isOpen={isRoomModalOpen}
          onClose={() => {
            setIsRoomModalOpen(false);
            setSelectedReservation(null);
          }}
          onSuccess={() => setRefreshKey(k => k + 1)}
          onEditReservation={(res: any) => {
            setIsRoomModalOpen(false);
            setEditingReservation(res);
            setIsModalOpen(true);
          }}
          onMaintenance={(roomId: string) => {
            setIsRoomModalOpen(false);
            setMaintenanceRoomId(roomId);
            setIsMaintenanceOpen(true);
          }}
        />
        <WaitlistModal
          siteId={profileSiteId}
          isOpen={isWaitlistOpen}
          onClose={() => setIsWaitlistOpen(false)}
          onSuccess={() => setRefreshKey(k => k + 1)}
        />
        <WaitlistAlert
          siteId={profileSiteId}
          isOpen={showWaitlistAlert}
          onClose={() => setShowWaitlistAlert(false)}
          onSuccess={() => setRefreshKey(k => k + 1)}
        />
        <MaintenanceModal
          siteId={profileSiteId}
          rooms={rooms}
          isOpen={isMaintenanceOpen}
          onClose={() => setIsMaintenanceOpen(false)}
          onSuccess={() => setRefreshKey(k => k + 1)}
          preselectRoomId={maintenanceRoomId}
        />
        <AdminModal
          siteId={profileSiteId}
          isOpen={isAdminOpen}
          onClose={() => setIsAdminOpen(false)}
          onSuccess={() => setRefreshKey(k => k + 1)}
        />
      </div>
    </RequirePermission>
  );
}
