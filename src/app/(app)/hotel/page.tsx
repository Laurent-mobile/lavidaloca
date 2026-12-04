'use client';
import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { useProfile } from '@/hooks/useHotel';
import {
  Bed, BedDouble, Users, Calendar, LogIn, LogOut, Wrench, RefreshCw,
  TrendingUp, AlertTriangle, CheckCircle, Clock, ArrowRight, Loader2, DoorOpen,
  DollarSign, BarChart3
} from 'lucide-react';

type Period = 'today' | 'week' | 'month' | 'year' | 'custom';

const money = (n: number) => Number(n || 0).toLocaleString('fr-FR');

const STATUS_CFG: Record<string, { label: string; color: string; icon: any }> = {
  VACANT: { label: 'Libre', color: 'bg-emerald-100 text-emerald-800 border-emerald-200', icon: DoorOpen },
  RESERVED: { label: 'Réservée', color: 'bg-amber-100 text-amber-800 border-amber-200', icon: Calendar },
  OCCUPIED: { label: 'Occupée', color: 'bg-blue-100 text-blue-800 border-blue-200', icon: Users },
  DIRTY: { label: 'À nettoyer', color: 'bg-orange-100 text-orange-800 border-orange-200', icon: Wrench },
  OUT_OF_ORDER: { label: 'Hors service', color: 'bg-red-100 text-red-800 border-red-200', icon: AlertTriangle },
};
// ✅ Helper pour formater les dates en français
const formatDateFR = (dateStr: string | Date | null | undefined): string => {
  if (!dateStr) return '—';
  const date = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
  if (isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('fr-FR', { 
    day: '2-digit', 
    month: 'short', 
    year: 'numeric' 
  });
};

export default function HotelDashboardPage() {
  const supabase = createClient();
  const { siteId, loading: profileLoading } = useProfile();
  const [loading, setLoading] = useState(true);
  const [rooms, setRooms] = useState<any[]>([]);
  const [stays, setStays] = useState<any[]>([]);
  const [arrivals, setArrivals] = useState<any[]>([]);
  const [departures, setDepartures] = useState<any[]>([]);
  const [maintenance, setMaintenance] = useState<any[]>([]);
  const [reservations, setReservations] = useState<any[]>([]);

  // ✅ NOUVEAU : États pour la période
  const [period, setPeriod] = useState<Period>('today');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  // Calcul des dates en fonction de la période
  const getDateRange = () => {
    const now = new Date();
    let start = new Date();
    let end = new Date();

    switch (period) {
      case 'today':
        start.setHours(0, 0, 0, 0);
        end.setHours(23, 59, 59, 999);
        break;
      case 'week':
        const day = now.getDay();
        const diffToMonday = day === 0 ? -6 : 1 - day;
        start = new Date(now);
        start.setDate(now.getDate() + diffToMonday);
        start.setHours(0, 0, 0, 0);
        end = new Date(start);
        end.setDate(start.getDate() + 6);
        end.setHours(23, 59, 59, 999);
        break;
      case 'month':
        start = new Date(now.getFullYear(), now.getMonth(), 1);
        end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
        break;
      case 'year':
        start = new Date(now.getFullYear(), 0, 1);
        end = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999);
        break;
      case 'custom':
        if (customStart && customEnd) {
          start = new Date(customStart);
          end = new Date(customEnd);
          end.setHours(23, 59, 59, 999);
        } else {
          start.setHours(0, 0, 0, 0);
          end.setHours(23, 59, 59, 999);
        }
        break;
    }

    return {
      start: start.toISOString().split('T')[0],
      end: end.toISOString().split('T')[0],
      startISO: start.toISOString(),
      endISO: end.toISOString()
    };
  };

  const load = async () => {
    if (!siteId) return;
    setLoading(true);
    const { start, end, startISO, endISO } = getDateRange();

    try {
      const [roomsRes, staysRes, arrivalsRes, departuresRes, reservationsRes] = await Promise.all([
        supabase
          .from('rooms')
          .select('id, number, floor, status, category_id, room_categories(code, name, base_price)')
          .eq('site_id', siteId)
          .order('number'),

        supabase
          .from('stays')
          .select(`
            id, room_id, check_in_at, check_out_at, folio_balance, nightly_rate, status,
            rooms(number), customers(first_name, last_name), reservations(number, check_out_date, total_amount)
          `)
          .eq('status', 'IN_HOUSE')
          .order('check_in_at', { ascending: false }),

        // Arrivées sur la période
        supabase
          .from('reservations')
          .select(`
            id, number, check_in_date, check_out_date, status, adults, children, nightly_rate, total_amount,
            customers(first_name, last_name, phone), rooms(number), room_categories(code, name)
          `)
          .eq('site_id', siteId)
          .gte('check_in_date', start)
          .lte('check_in_date', end)
          .in('status', ['CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT'])
          .order('check_in_date'),

        // Départs sur la période
        supabase
          .from('reservations')
          .select(`
            id, number, check_in_date, check_out_date, status, total_amount, nightly_rate,
            customers(first_name, last_name), rooms(number), room_categories(code, name)
          `)
          .eq('site_id', siteId)
          .gte('check_out_date', start)
          .lte('check_out_date', end)
          .in('status', ['CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT'])
          .order('check_out_date'),

        // Toutes les réservations de la période pour les stats
        supabase
          .from('reservations')
          .select(`
            id, number, check_in_date, check_out_date, status, total_amount, nightly_rate, adults, children,
            customers(first_name, last_name), rooms(number), room_categories(code, name)
          `)
          .eq('site_id', siteId)
          .or(`check_in_date.gte.${start},check_out_date.gte.${start}`)
          .lte('check_in_date', end)
          .order('check_in_date', { ascending: false })
      ]);

      const pick = (rel: any) => (Array.isArray(rel) ? rel[0] : rel) || null;

      setRooms(roomsRes.data || []);
      setStays((staysRes.data || []).map((s: any) => ({
        ...s,
        rooms: pick(s.rooms),
        customers: pick(s.customers),
        reservations: pick(s.reservations)
      })));
      setArrivals((arrivalsRes.data || []).map((r: any) => ({
        ...r,
        customers: pick(r.customers),
        rooms: pick(r.rooms),
        room_categories: pick(r.room_categories)
      })));
      setDepartures((departuresRes.data || []).map((r: any) => ({
        ...r,
        customers: pick(r.customers),
        rooms: pick(r.rooms),
        room_categories: pick(r.room_categories)
      })));
      setReservations((reservationsRes.data || []).map((r: any) => ({
        ...r,
        customers: pick(r.customers),
        rooms: pick(r.rooms),
        room_categories: pick(r.room_categories)
      })));

      // Maintenance (table optionnelle)
      try {
        const { data } = await supabase
          .from('maintenance_requests')
          .select('*')
          .eq('site_id', siteId)
          .in('status', ['OPEN', 'PENDING', 'IN_PROGRESS'])
          .order('created_at', { ascending: false })
          .limit(10);
        setMaintenance(data || []);
      } catch {
        setMaintenance([]);
      }
    } catch (e) {
      console.error('Erreur dashboard hôtel:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (siteId) load();
  }, [siteId, period, customStart, customEnd]);

  // ✅ Stats calculées en fonction de la période
  const stats = useMemo(() => {
    const total = rooms.length;
    const byStatus: Record<string, number> = {};
    rooms.forEach(r => { byStatus[r.status] = (byStatus[r.status] || 0) + 1; });
    const occupied = byStatus.OCCUPIED || 0;
    const occupancy = total ? Math.round((occupied / total) * 100) : 0;
    const folioTotal = stays.reduce((s, x) => s + Number(x.folio_balance || 0), 0);

    // Revenue sur la période
    const periodRevenue = reservations
      .filter(r => ['CHECKED_OUT', 'CHECKED_IN'].includes(r.status))
      .reduce((sum, r) => sum + Number(r.total_amount || 0), 0);

    // Nombre de nuits vendues sur la période
    const nightsSold = reservations
      .filter(r => ['CHECKED_OUT', 'CHECKED_IN'].includes(r.status))
      .reduce((sum, r) => {
        const nights = Math.max(1, Math.ceil(
          (new Date(r.check_out_date).getTime() - new Date(r.check_in_date).getTime()) / 86400000
        ));
        return sum + nights;
      }, 0);

    // Taux d'occupation moyen sur la période
    const periodDays = Math.max(1, Math.ceil(
      (new Date(getDateRange().end).getTime() - new Date(getDateRange().start).getTime()) / 86400000
    ));
    const avgOccupancy = total > 0 ? Math.round((nightsSold / (total * periodDays)) * 100) : 0;

    return {
      total,
      byStatus,
      occupied,
      occupancy,
      folioTotal,
      periodRevenue,
      nightsSold,
      avgOccupancy,
      periodDays
    };
  }, [rooms, stays, reservations]);

  const categories = useMemo(() => {
    const map: Record<string, any> = {};
    rooms.forEach(r => {
      const cat = r.room_categories?.name || 'Non catégorisé';
      if (!map[cat]) map[cat] = { name: cat, code: r.room_categories?.code || 'NC', price: r.room_categories?.base_price || 0, total: 0, occupied: 0 };
      map[cat].total += 1;
      if (r.status === 'OCCUPIED') map[cat].occupied += 1;
    });
    return Object.values(map).sort((a, b) => b.price - a.price);
  }, [rooms]);

  const periodLabels: Record<Period, string> = {
    today: "Aujourd'hui",
    week: 'Cette semaine',
    month: 'Ce mois',
    year: 'Cette année',
    custom: 'Période personnalisée'
  };

  if (profileLoading || loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-4 lg:p-6 space-y-6">
      {/* Header avec sélecteur de période */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <BedDouble className="w-7 h-7 text-indigo-600" /> Tableau de bord Hôtel
          </h1>
          <p className="text-sm text-slate-500 mt-1 capitalize">
            {new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={load} className="flex items-center gap-2 bg-white border border-slate-200 hover:bg-slate-50 px-3 py-2 rounded-lg text-sm font-medium">
            <RefreshCw className="w-4 h-4" /> Actualiser
          </button>
          <Link href="/hotel/chambres" className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 rounded-lg text-sm font-medium">
            Plan des chambres <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>

      {/* ✅ NOUVEAU : Sélecteur de période */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
        <div className="flex flex-col lg:flex-row lg:items-center gap-4">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-indigo-600" />
            <span className="font-semibold text-slate-900">Période :</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {(['today', 'week', 'month', 'year'] as const).map(p => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                  period === p
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {periodLabels[p]}
              </button>
            ))}
            <button
              onClick={() => setPeriod('custom')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                period === 'custom'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Personnalisée
            </button>
          </div>

          {period === 'custom' && (
            <div className="flex items-center gap-2 ml-auto">
              <input
                type="date"
                value={customStart}
                onChange={e => setCustomStart(e.target.value)}
                className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
              <span className="text-slate-500">au</span>
              <input
                type="date"
                value={customEnd}
                onChange={e => setCustomEnd(e.target.value)}
                className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
          )}

          {period !== 'custom' && (
            <div className="ml-auto text-sm text-slate-500">
              {getDateRange().start} → {getDateRange().end}
            </div>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4">
          <div className="text-xs text-indigo-700 mb-1 flex items-center gap-1"><TrendingUp className="w-3.5 h-3.5" /> Occupation actuelle</div>
          <div className="text-2xl font-bold text-indigo-900">{stats.occupancy}%</div>
          <div className="text-xs text-indigo-600 mt-1">{stats.occupied} / {stats.total} chambres</div>
        </div>
        <div className="bg-purple-50 border border-purple-200 rounded-xl p-4">
          <div className="text-xs text-purple-700 mb-1 flex items-center gap-1"><BarChart3 className="w-3.5 h-3.5" /> Taux moyen</div>
          <div className="text-2xl font-bold text-purple-900">{stats.avgOccupancy}%</div>
          <div className="text-xs text-purple-600 mt-1">sur {stats.periodDays} jour(s)</div>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
          <div className="text-xs text-emerald-700 mb-1 flex items-center gap-1"><DollarSign className="w-3.5 h-3.5" /> CA période</div>
          <div className="text-2xl font-bold text-emerald-900">{money(stats.periodRevenue)} fcfa</div>
          <div className="text-xs text-emerald-600 mt-1">{stats.nightsSold} nuit(s)</div>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
          <div className="text-xs text-amber-700 mb-1 flex items-center gap-1"><LogIn className="w-3.5 h-3.5" /> Arrivées</div>
          <div className="text-2xl font-bold text-amber-900">{arrivals.length}</div>
        </div>
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4">
          <div className="text-xs text-rose-700 mb-1 flex items-center gap-1"><LogOut className="w-3.5 h-3.5" /> Départs</div>
          <div className="text-2xl font-bold text-rose-900">{departures.length}</div>
        </div>
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
          <div className="text-xs text-blue-700 mb-1 flex items-center gap-1"><Users className="w-3.5 h-3.5" /> En séjour</div>
          <div className="text-2xl font-bold text-blue-900">{stays.length}</div>
          <div className="text-xs text-blue-600 mt-1">Folios: {money(stats.folioTotal)} fcfa</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Arrivées sur la période */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="bg-amber-50 px-4 py-3 border-b border-amber-200 flex items-center justify-between">
            <h3 className="font-semibold text-amber-900 text-sm flex items-center gap-2">
              <LogIn className="w-4 h-4" /> Arrivées ({arrivals.length})
            </h3>
            <Link href="/hotel/reservations" className="text-xs text-amber-700 hover:underline">Réservations</Link>
          </div>
          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {arrivals.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-400">Aucune arrivée sur cette période.</p>
            ) : arrivals.slice(0, 10).map(r => (
              <div key={r.id} className="p-3">
                <div className="flex items-center justify-between">
                  <div className="font-medium text-sm text-slate-900">{r.customers?.last_name} {r.customers?.first_name}</div>
                  <span className="text-xs bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded-full font-medium">{r.number}</span>
                </div>
                <div className="text-xs text-slate-500 mt-1">
  📅 {formatDateFR(r.check_in_date)} • {r.rooms?.number ? `Ch. ${r.rooms.number}` : r.room_categories?.code || '—'} • {money(r.nightly_rate)} fcfa/nuit
</div>
              </div>
            ))}
          </div>
        </div>

        {/* Départs sur la période */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="bg-rose-50 px-4 py-3 border-b border-rose-200 flex items-center justify-between">
            <h3 className="font-semibold text-rose-900 text-sm flex items-center gap-2">
              <LogOut className="w-4 h-4" /> Départs ({departures.length})
            </h3>
            <Link href="/hotel/caisse" className="text-xs text-rose-700 hover:underline">Caisse hôtel</Link>
          </div>
          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {departures.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-400">Aucun départ sur cette période.</p>
            ) : departures.slice(0, 10).map(r => (
              <div key={r.id} className="p-3">
                <div className="flex items-center justify-between">
                  <div className="font-medium text-sm text-slate-900">{r.customers?.last_name} {r.customers?.first_name}</div>
                  <span className="text-xs bg-rose-100 text-rose-800 px-2 py-0.5 rounded-full font-medium">{r.rooms?.number ? `Ch. ${r.rooms.number}` : '—'}</span>
                </div>
                <div className="text-xs text-slate-500 mt-1">
  📅 {formatDateFR(r.check_out_date)} • Total : {money(r.total_amount)} fcfa
</div>
              </div>
            ))}
          </div>
        </div>

        {/* Séjours en cours */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="bg-blue-50 px-4 py-3 border-b border-blue-200 flex items-center justify-between">
            <h3 className="font-semibold text-blue-900 text-sm flex items-center gap-2">
              <Users className="w-4 h-4" /> Séjours en cours ({stays.length})
            </h3>
            <span className="text-xs text-blue-700">Folios : {money(stats.folioTotal)} fcfa</span>
          </div>
          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {stays.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-400">Aucun client en séjour.</p>
            ) : stays.slice(0, 10).map(s => (
              <div key={s.id} className="p-3">
                <div className="flex items-center justify-between">
                  <div className="font-medium text-sm text-slate-900">Ch. {s.rooms?.number || '—'}</div>
                  <span className="text-xs text-blue-700 font-semibold">{money(s.folio_balance)} fcfa</span>
                </div>
                <div className="text-xs text-slate-500 mt-1">
  {s.customers?.last_name} {s.customers?.first_name} • depuis le {formatDateFR(s.check_in_at)}
</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Occupation par catégorie + statut des chambres */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200">
            <h3 className="font-semibold text-slate-900 text-sm">Occupation par catégorie (actuelle)</h3>
          </div>
          <div className="p-4 space-y-3">
            {categories.map(c => {
              const pct = c.total ? Math.round((c.occupied / c.total) * 100) : 0;
              return (
                <div key={c.name}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="font-medium text-slate-800">{c.code} — {c.name}</span>
                    <span className="text-slate-600">{c.occupied}/{c.total} • {money(c.price)} fcfa/nuit</span>
                  </div>
                  <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-indigo-500 to-purple-600 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
            {categories.length === 0 && <p className="text-sm text-slate-400 text-center py-6">Aucune chambre configurée.</p>}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200">
            <h3 className="font-semibold text-slate-900 text-sm">État du parc</h3>
          </div>
          <div className="p-4 space-y-2">
            {Object.entries(STATUS_CFG).map(([key, cfg]) => {
              const Icon = cfg.icon;
              return (
                <div key={key} className={`flex items-center justify-between p-2.5 rounded-lg border ${cfg.color}`}>
                  <div className="flex items-center gap-2 text-sm font-medium"><Icon className="w-4 h-4" /> {cfg.label}</div>
                  <div className="text-lg font-bold">{stats.byStatus[key] || 0}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Maintenance ouverte */}
      {maintenance.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2">
            <Wrench className="w-4 h-4 text-red-600" />
            <h3 className="font-semibold text-slate-900 text-sm">Maintenance en cours ({maintenance.length})</h3>
          </div>
          <div className="divide-y divide-slate-100">
            {maintenance.map(m => (
              <div key={m.id} className="p-3 flex items-center justify-between text-sm">
                <div className="text-slate-800">{m.description || m.issue || 'Intervention'}</div>
                <div className="text-xs text-slate-500 flex items-center gap-1"><Clock className="w-3 h-3" /> {formatDateFR(m.created_at)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
