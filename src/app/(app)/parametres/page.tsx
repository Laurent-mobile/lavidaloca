// src/app/(app)/parametres/page.tsx
'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useProfile } from '@/hooks/useHotel';
import { usePermissions } from '@/hooks/usePermissions';
import RolesManager from '@/components/RolesManager';
import {
  Settings, Plus, Bed, Tag, Edit, Trash2, Save, XCircle,
  ArrowLeft, Loader2, Percent, ShieldCheck,
  Activity, Search, Download, LogIn, LogOut, AlertTriangle, RefreshCw,
  Palette, Sparkles, Layers, LayoutTemplate
} from 'lucide-react';
import RequirePermission from '@/components/RequirePermission';
import { useTheme, type Theme } from '@/components/ThemeProvider';

export default function ParametresPage() {
  const supabase = createClient();
  const router = useRouter();
  const { siteId, loading: profileLoading } = useProfile();
  const { has, loading: permsLoading } = usePermissions();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { theme, setTheme, loading: themeLoading } = useTheme();
  const [activeTab, setActiveTab] = useState<'category' | 'room' | 'tax' | 'roles' | 'logs' | 'appearance'>('category');

  const [categories, setCategories] = useState<any[]>([]);
  const [rooms, setRooms] = useState<any[]>([]);
  const [taxSettings, setTaxSettings] = useState<any>(null);
  const [taxForm, setTaxForm] = useState({ tax_name: 'TVA', tax_rate: 18, tax_number: '' });

  const [catForm, setCatForm] = useState({
    id: '', code: '', name: '', base_price: 0, max_adults: 2, max_children: 0, description: '',
  });
  const [isEditingCat, setIsEditingCat] = useState(false);

  const [roomForm, setRoomForm] = useState({ id: '', number: '', floor: 1, category_id: '' });
  const [isEditingRoom, setIsEditingRoom] = useState(false);

  // ✅ États pour les logs
  const [logs, setLogs] = useState<any[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logSearch, setLogSearch] = useState('');
  const [logActionFilter, setLogActionFilter] = useState('ALL');
  const [logDateRange, setLogDateRange] = useState({
    start: new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0],
    end: new Date().toISOString().split('T')[0],
  });

  useEffect(() => {
    if (siteId) { loadData(); resetForms(); }
  }, [siteId]);

  // ✅ Charger les logs quand on ouvre l'onglet
  useEffect(() => {
    if (activeTab === 'logs' && siteId) loadLogs();
  }, [activeTab, siteId, logActionFilter, logDateRange]);

  const loadData = async () => {
    if (!siteId) return;
    const { data: cat } = await supabase.from('room_categories').select('*').eq('site_id', siteId).order('code');
    if (cat) setCategories(cat);

    const { data: rm } = await supabase
      .from('rooms')
      .select('id, number, floor, status, category_id, room_categories (code, name)')
      .eq('site_id', siteId).order('number');
    if (rm) setRooms(rm);

    const { data: tax } = await supabase.from('tax_settings').select('*').eq('site_id', siteId).maybeSingle();
    if (tax) {
      setTaxSettings(tax);
      setTaxForm({ tax_name: tax.tax_name, tax_rate: tax.tax_rate, tax_number: tax.tax_number || '' });
    }
  };

  // ✅ Chargement des logs
  const loadLogs = async () => {
    if (!siteId) return;
    setLogsLoading(true);
    try {
      const startISO = `${logDateRange.start}T00:00:00`;
      const endISO = `${logDateRange.end}T23:59:59`;

      let query = supabase
        .from('activity_logs')
        .select('*')
        .eq('site_id', siteId)
        .gte('created_at', startISO)
        .lte('created_at', endISO)
        .order('created_at', { ascending: false })
        .limit(500);

      if (logActionFilter !== 'ALL') {
        query = query.eq('action_type', logActionFilter);
      }

      const { data, error } = await query;
      if (error) throw error;

      let filtered = data || [];
      if (logSearch) {
        const q = logSearch.toLowerCase();
        filtered = filtered.filter((l: any) =>
          l.user_name?.toLowerCase().includes(q) ||
          l.description?.toLowerCase().includes(q) ||
          l.ip_address?.toLowerCase().includes(q) ||
          l.entity_type?.toLowerCase().includes(q)
        );
      }

      setLogs(filtered);
    } catch (err: any) {
      console.error('Erreur chargement logs:', err);
      setError('Impossible de charger les logs : ' + err.message);
    } finally {
      setLogsLoading(false);
    }
  };

const resetForms = () => {
  setCatForm({ id: '', code: '', name: '', base_price: 0, max_adults: 2, max_children: 0, description: '' });
  setRoomForm({ id: '', number: '', floor: 1, category_id: '' });
  setIsEditingCat(false);
  setIsEditingRoom(false);
  setError('');
};

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true); setError('');

    if (!catForm.code.trim() || !catForm.name.trim()) {
      setError('Code et nom obligatoires.'); setLoading(false); return;
    }

    const payload = {
      site_id: siteId,
      code: catForm.code.toUpperCase(),
      name: catForm.name,
      base_price: catForm.base_price,
      max_adults: catForm.max_adults,
      max_children: catForm.max_children,
      description: catForm.description,
    };

    try {
      let res;
      if (isEditingCat && catForm.id) {
        const { site_id, ...updatePayload } = payload;
        res = await supabase.from('room_categories').update(updatePayload).eq('id', catForm.id);
      } else {
        res = await supabase.from('room_categories').insert({ ...payload, is_active: true });
      }
      if (res.error && (res.error.message || res.error.code)) {
        setError(`Erreur : ${res.error.message || res.error.code || 'Inconnue'}`);
      } else {
        await loadData(); resetForms();
      }
    } catch (err: any) {
      setError(`Erreur inattendue : ${err.message || 'Voir console'}`);
    } finally {
      setLoading(false);
    }
  };

const handleSaveRoom = async (e: React.FormEvent) => {
  e.preventDefault();
  setLoading(true);
  setError('');

  if (!roomForm.number.trim() || !roomForm.category_id) {
    setError('Numéro et catégorie obligatoires.');
    setLoading(false);
    return;
  }

  try {
    // ✅ Ne pas envoyer site_id en update (inutile et peut bloquer)
    if (isEditingRoom && roomForm.id) {
      const { data, error } = await supabase
        .from('rooms')
        .update({
          number: roomForm.number.trim(),
          floor: roomForm.floor,
          category_id: roomForm.category_id,
        })
        .eq('id', roomForm.id)
        .select()
        .single();

      if (error) throw error;
      alert(`✅ Chambre ${roomForm.number} modifiée avec succès !`);
    } else {
      // Création : vérifier si le numéro existe déjà dans ce site
      const { data: existing } = await supabase
        .from('rooms')
        .select('id')
        .eq('site_id', siteId)
        .eq('number', roomForm.number.trim())
        .maybeSingle();

      if (existing) {
        setError(`⛔ Le numéro "${roomForm.number}" existe déjà pour ce site.`);
        setLoading(false);
        return;
      }

      const { error } = await supabase.from('rooms').insert({
        site_id: siteId,
        number: roomForm.number.trim(),
        floor: roomForm.floor,
        category_id: roomForm.category_id,
        status: 'VACANT',
      });

      if (error) throw error;
      alert(`✅ Chambre ${roomForm.number} créée avec succès !`);
    }

    // ✅ Recharger les données + réinitialiser le formulaire
    await loadData();
    resetForms();
  } catch (err: any) {
    console.error('Erreur sauvegarde chambre:', err);
    setError(err.message || 'Erreur lors de l\'enregistrement.');
  } finally {
    setLoading(false);
  }
};

  const handleEditCategory = (cat: any) => {
    setCatForm({
      id: cat.id, code: cat.code, name: cat.name,
      base_price: cat.base_price || 0,
      max_adults: cat.max_adults ?? 2,
      max_children: cat.max_children ?? 0,
      description: cat.description || '',
    });
    setIsEditingCat(true);
    setActiveTab('category');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

const handleEditRoom = (room: any) => {
  setRoomForm({
    id: room.id,
    number: room.number,
    floor: room.floor || 1,
    category_id: room.category_id || '',
  });
  setIsEditingRoom(true);
  // ✅ Scroll en haut pour que l'utilisateur voie le formulaire
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

  const handleDeleteCategory = async (cat: any) => {
    const { count } = await supabase.from('rooms').select('*', { count: 'exact', head: true }).eq('category_id', cat.id);
    if (count && count > 0) { setError(`Impossible de supprimer : ${count} chambre(s) utilisent cette catégorie.`); return; }
    if (!confirm(`Supprimer la catégorie "${cat.code} - ${cat.name}" ?`)) return;
    await supabase.from('room_categories').delete().eq('id', cat.id);
    loadData();
  };

  const handleDeleteRoom = async (room: any) => {
    const { count: resCount } = await supabase.from('reservations').select('*', { count: 'exact', head: true }).eq('room_id', room.id);
    const { count: stayCount } = await supabase.from('stays').select('*', { count: 'exact', head: true }).eq('room_id', room.id);
    if ((resCount && resCount > 0) || (stayCount && stayCount > 0)) {
      setError('Impossible de supprimer : cette chambre a des réservations ou séjours.'); return;
    }
    if (!confirm(`Supprimer la chambre "${room.number}" ?`)) return;
    await supabase.from('rooms').delete().eq('id', room.id);
    loadData();
  };

  const toggleCategoryActive = async (id: string, currentStatus: boolean) => {
    await supabase.from('room_categories').update({ is_active: !currentStatus }).eq('id', id);
    loadData();
  };

  if (profileLoading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
      </div>
    );
  }
  if (profileLoading) {
    return (
      <div className="flex items-center justify-center h-screen app-bg">
        <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
      </div>
    );
  }
  if (!siteId) return null;

  const canManageRoles = has('settings');

  return (
    <RequirePermission perm="settings">
      <div className="p-4 lg:p-5 space-y-4 app-bg">

        {/* Header */}
        <div className="flex items-center justify-between pb-2 border-b border-[var(--app-border)]">
          <div className="flex items-center gap-2">
            <button onClick={() => router.back()} className="p-1.5 hover:bg-[var(--app-card-hover)] rounded-lg transition-colors" title="Retour">
              <ArrowLeft className="w-4 h-4 app-text-secondary" />
            </button>
            <div>
              <h1 className="text-xl font-bold app-text flex items-center gap-2">
                <Settings className="w-5 h-5 text-indigo-600" /> Paramètres de l'hôtel
              </h1>
              <p className="text-xs app-text-muted mt-0.5">Gérez les catégories de chambres, les chambres, les taxes et les rôles.</p>
            </div>
          </div>
        </div>

        {error && (
          <div className="bg-red-50 text-red-700 p-3 rounded-lg border border-red-200 text-sm flex items-start gap-2">
            <XCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            <span>{error}</span>
            <button onClick={() => setError('')} className="ml-auto hover:text-red-900 font-bold">✕</button>
          </div>
        )}

        {/* Onglets */}
        <div className="flex gap-1 border-b border-[var(--app-border)] overflow-x-auto">
          {[
            { id: 'category' as const, label: `Catégories (${categories.length})`, icon: Tag },
            { id: 'room' as const, label: `Chambres (${rooms.length})`, icon: Bed },
            { id: 'tax' as const, label: 'TVA & Taxes', icon: Percent },
          ].map(tab => (
            <button key={tab.id} onClick={() => { setActiveTab(tab.id); resetForms(); }}
              className={`flex items-center gap-2 px-4 py-3 font-medium text-sm transition-colors whitespace-nowrap ${
                activeTab === tab.id ? 'border-b-2 border-indigo-600 text-indigo-600' : 'app-text-secondary hover:app-text'
              }`}>
              <tab.icon className="w-4 h-4" /> {tab.label}
            </button>
          ))}
          {!permsLoading && canManageRoles && (
            <>
              <button onClick={() => { setActiveTab('roles'); resetForms(); }}
                className={`flex items-center gap-2 px-4 py-3 font-medium text-sm transition-colors whitespace-nowrap ${
                  activeTab === 'roles' ? 'border-b-2 border-indigo-600 text-indigo-600' : 'app-text-secondary hover:app-text'
                }`}>
                <ShieldCheck className="w-4 h-4" /> Rôles & Profils
              </button>
              <button onClick={() => { setActiveTab('logs'); resetForms(); }}
                className={`flex items-center gap-2 px-4 py-3 font-medium text-sm transition-colors whitespace-nowrap ${
                  activeTab === 'logs' ? 'border-b-2 border-indigo-600 text-indigo-600' : 'app-text-secondary hover:app-text'
                }`}>
                <Activity className="w-4 h-4" /> Logs & Activité
              </button>
              <button onClick={() => { setActiveTab('appearance'); resetForms(); }}
                className={`flex items-center gap-2 px-4 py-3 font-medium text-sm transition-colors whitespace-nowrap ${
                  activeTab === 'appearance' ? 'border-b-2 border-indigo-600 text-indigo-600' : 'app-text-secondary hover:app-text'
                }`}>
                <Palette className="w-4 h-4" /> Apparence
              </button>
            </>
          )}
        </div>

        {/* Catégories */}
        {activeTab === 'category' && (
          <div className="space-y-6">
            <form onSubmit={handleSaveCategory} className="app-card-solid p-4 space-y-3">
              <h3 className="font-semibold app-text flex items-center gap-2 text-lg">
                {isEditingCat ? <Edit className="w-5 h-5 text-indigo-600" /> : <Plus className="w-5 h-5 text-indigo-600" />}
                {isEditingCat ? 'Modifier la catégorie' : 'Nouvelle catégorie'}
                {isEditingCat && (
                  <button type="button" onClick={resetForms} className="ml-auto text-sm app-text-muted hover:app-text font-normal">✕ Annuler la modification</button>
                )}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-1">Code *</label>
                  <input type="text" value={catForm.code} onChange={(e) => setCatForm({ ...catForm, code: e.target.value.toUpperCase() })}
                    className="w-full app-input px-3 py-2 text-sm" placeholder="STD, SUP, DEL..." maxLength={5} required />
                </div>
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-1">Nom *</label>
                  <input type="text" value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                    className="w-full app-input px-3 py-2 text-sm" required />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-1">Prix de base (FCFA)</label>
                  <input type="number" min="0" value={catForm.base_price} onChange={(e) => setCatForm({ ...catForm, base_price: Number(e.target.value) })}
                    className="w-full app-input px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-1">Max adultes</label>
                  <input type="number" min="1" max="10" value={catForm.max_adults} onChange={(e) => setCatForm({ ...catForm, max_adults: Number(e.target.value) })}
                    className="w-full app-input px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-1">Max enfants</label>
                  <input type="number" min="0" max="10" value={catForm.max_children} onChange={(e) => setCatForm({ ...catForm, max_children: Number(e.target.value) })}
                    className="w-full app-input px-3 py-2 text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium app-text-secondary mb-1">Description</label>
                <input type="text" value={catForm.description} onChange={(e) => setCatForm({ ...catForm, description: e.target.value })}
                  className="w-full app-input px-3 py-2 text-sm" placeholder="Climatisée, WiFi, TV..." />
              </div>
              <button type="submit" disabled={loading}
                className="w-full md:w-auto bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2.5 px-6 rounded-lg disabled:opacity-50 flex items-center justify-center gap-2 transition-colors">
                <Save className="w-4 h-4" /> {loading ? 'Enregistrement...' : isEditingCat ? 'Enregistrer les modifications' : 'Créer la catégorie'}
              </button>
            </form>

            <div className="space-y-3">
              <h4 className="font-semibold app-text-secondary text-sm uppercase tracking-wider">Catégories existantes</h4>
              {categories.length === 0 ? (
                <div className="text-center py-8 app-card-solid border-dashed border-[var(--app-border)]">
                  <Tag className="w-8 h-8 app-text-muted mx-auto mb-2" />
                  <p className="app-text-muted text-sm">Aucune catégorie créée pour le moment.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
                  {categories.map(cat => (
                    <div key={cat.id} className="flex items-center justify-between app-card-solid p-3 hover:shadow-md transition-shadow">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-bold text-sm bg-indigo-100 text-indigo-900 px-2 py-0.5 rounded">{cat.code}</span>
                          <span className="text-sm font-medium app-text">{cat.name}</span>
                          {!cat.is_active && <span className="text-xs bg-red-100 text-red-900 px-2 py-0.5 rounded-full">Inactive</span>}
                        </div>
                        <div className="text-xs app-text-muted">
                          {Number(cat.base_price).toLocaleString('fr-FR')} F • 👥 {cat.max_adults} ad. + {cat.max_children} enf.
                          {cat.description && ` • ${cat.description}`}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 ml-2">
                        <button onClick={() => toggleCategoryActive(cat.id, cat.is_active)}
                          className={`text-xs px-2 py-1 rounded font-medium transition-colors ${cat.is_active ? 'bg-emerald-100 text-emerald-900 hover:bg-emerald-200' : 'bg-red-100 text-red-900 hover:bg-red-200'}`}
                          title={cat.is_active ? 'Désactiver' : 'Activer'}>
                          {cat.is_active ? '✓ Actif' : '✗ Inactif'}
                        </button>
                        <button onClick={() => handleEditCategory(cat)} className="text-blue-600 hover:bg-blue-50 p-1.5 rounded-lg transition-colors" title="Modifier"><Edit className="w-4 h-4" /></button>
                        <button onClick={() => handleDeleteCategory(cat)} className="text-red-600 hover:bg-red-50 p-1.5 rounded-lg transition-colors" title="Supprimer"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TVA */}
        {activeTab === 'tax' && (
          <div className="space-y-6">
            <form onSubmit={async (e) => {
                e.preventDefault();
                setLoading(true);
                const { error } = taxSettings
                  ? await supabase.from('tax_settings').update(taxForm).eq('id', taxSettings.id)
                  : await supabase.from('tax_settings').insert({ site_id: siteId, ...taxForm });
                if (!error) { loadData(); setError(''); } else setError(error.message);
                setLoading(false);
              }}
              className="app-card-solid p-4 space-y-3 max-w-xl">
              <h3 className="font-semibold app-text flex items-center gap-2 text-lg">
                <Percent className="w-5 h-5 text-indigo-600" /> Paramètres de TVA
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-1">Nom de la taxe</label>
                  <input type="text" value={taxForm.tax_name} onChange={(e) => setTaxForm({ ...taxForm, tax_name: e.target.value })} className="w-full app-input px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-1">Numéro de taxe</label>
                  <input type="text" value={taxForm.tax_number} onChange={(e) => setTaxForm({ ...taxForm, tax_number: e.target.value })} className="w-full app-input px-3 py-2 text-sm" placeholder="TVA-001" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium app-text-secondary mb-1">Taux de TVA (%)</label>
                <input type="number" min="0" max="100" step="0.01" value={taxForm.tax_rate}
                  onChange={(e) => setTaxForm({ ...taxForm, tax_rate: Number(e.target.value) })} className="w-full app-input px-3 py-2 text-sm" />
                <p className="text-xs app-text-muted mt-1">💡 Actuellement utilisé : {taxForm.tax_rate}% sur toutes les factures</p>
              </div>
              <button type="submit" disabled={loading}
                className="w-full md:w-auto bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2.5 px-6 rounded-lg disabled:opacity-50 flex items-center justify-center gap-2 transition-colors">
                <Save className="w-4 h-4" /> {loading ? 'Enregistrement...' : 'Enregistrer les paramètres'}
              </button>
            </form>
          </div>
        )}

        {/* Chambres */}
        {activeTab === 'room' && (
          <div className="space-y-6">
            <form onSubmit={handleSaveRoom} className="app-card-solid p-4 space-y-3">
              <h3 className="font-semibold app-text flex items-center gap-2 text-lg">
                {isEditingRoom ? <Edit className="w-5 h-5 text-indigo-600" /> : <Plus className="w-5 h-5 text-indigo-600" />}
                {isEditingRoom ? 'Modifier la chambre' : 'Nouvelle chambre'}
                {isEditingRoom && (
  <div className="bg-amber-50 border border-amber-200 rounded-lg p-2 mb-3 flex items-center gap-2 text-xs text-amber-900">
    <AlertTriangle className="w-4 h-4" />
    <span>Mode édition : chambre <strong>{roomForm.number}</strong> — cliquez sur « Enregistrer les modifications » pour valider.</span>
  </div>
)}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-1">Numéro *</label>
                  <input type="text" value={roomForm.number} onChange={(e) => setRoomForm({ ...roomForm, number: e.target.value })} className="w-full app-input px-3 py-2 text-sm" required />
                </div>
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-1">Étage</label>
                  <input type="number" min="0" max="20" value={roomForm.floor} onChange={(e) => setRoomForm({ ...roomForm, floor: Number(e.target.value) })} className="w-full app-input px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-1">Catégorie *</label>
                  <select value={roomForm.category_id} onChange={(e) => setRoomForm({ ...roomForm, category_id: e.target.value })} className="w-full app-input px-3 py-2 text-sm" required>
                    <option value="">-- Sélectionner une catégorie --</option>
                    {categories.filter(c => c.is_active).map(c => (<option key={c.id} value={c.id}>{c.code} - {c.name}</option>))}
                  </select>
                </div>
              </div>
              <button type="submit" disabled={loading}
                className="w-full md:w-auto bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2.5 px-6 rounded-lg disabled:opacity-50 flex items-center justify-center gap-2 transition-colors">
                <Save className="w-4 h-4" /> {loading ? 'Enregistrement...' : isEditingRoom ? 'Enregistrer les modifications' : 'Créer la chambre'}
              </button>
            </form>

            <div className="space-y-3">
              <h4 className="font-semibold app-text-secondary text-sm uppercase tracking-wider">Chambres existantes ({rooms.length})</h4>
              {rooms.length === 0 ? (
                <div className="text-center py-8 app-card-solid border-dashed border-[var(--app-border)]">
                  <Bed className="w-8 h-8 app-text-muted mx-auto mb-2" />
                  <p className="app-text-muted text-sm">Aucune chambre créée pour le moment.</p>
                </div>
              ) : (
                <div className="app-card-solid overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-[var(--app-card-hover)] border-b border-[var(--app-border)]">
                        <tr>
                          <th className="px-4 py-3 text-left font-semibold app-text-secondary">N°</th>
                          <th className="px-4 py-3 text-left font-semibold app-text-secondary">Étage</th>
                          <th className="px-4 py-3 text-left font-semibold app-text-secondary">Catégorie</th>
                          <th className="px-4 py-3 text-left font-semibold app-text-secondary">Statut</th>
                          <th className="px-4 py-3 text-right font-semibold app-text-secondary">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--app-border)]">
                        {rooms.map(room => (
                          <tr key={room.id} className="hover:bg-[var(--app-card-hover)] transition-colors">
                            <td className="px-4 py-3 font-bold app-text">{room.number}</td>
                            <td className="px-4 py-3 app-text-secondary">Étage {room.floor}</td>
                            <td className="px-4 py-3">
                              <span className="text-xs bg-indigo-100 text-indigo-900 px-2 py-1 rounded-full font-medium">
                                {room.room_categories?.code} - {room.room_categories?.name}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <span className={`text-xs px-2 py-1 rounded-full font-medium ${
                                room.status === 'VACANT' ? 'bg-emerald-100 text-emerald-900' :
                                room.status === 'OCCUPIED' ? 'bg-blue-100 text-blue-900' :
                                room.status === 'RESERVED' ? 'bg-amber-100 text-amber-900' :
                                room.status === 'OUT_OF_ORDER' ? 'bg-red-100 text-red-900' :
                                'bg-orange-100 text-orange-900'
                              }`}>
                                {room.status === 'VACANT' ? 'Libre' : room.status === 'OCCUPIED' ? 'Occupée' : room.status === 'RESERVED' ? 'Réservée' : room.status === 'OUT_OF_ORDER' ? 'Hors service' : 'À nettoyer'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <button onClick={() => handleEditRoom(room)} className="text-blue-600 hover:bg-blue-50 p-1.5 rounded-lg transition-colors" title="Modifier"><Edit className="w-4 h-4" /></button>
                                <button onClick={() => handleDeleteRoom(room)} className="text-red-600 hover:bg-red-50 p-1.5 rounded-lg transition-colors" title="Supprimer"><Trash2 className="w-4 h-4" /></button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'roles' && canManageRoles && <RolesManager />}

        {/* Logs */}
        {activeTab === 'logs' && canManageRoles && (
          <div className="space-y-4">
            <div className="app-card-solid p-4 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="font-semibold app-text flex items-center gap-2">
                  <Activity className="w-5 h-5 text-indigo-600" /> Journal d'activité ({logs.length} événement(s))
                </h3>
                <button onClick={loadLogs} disabled={logsLoading}
                  className="flex items-center gap-2 bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text border border-[var(--app-border)] px-3 py-1.5 rounded-lg text-sm font-medium disabled:opacity-50">
                  <RefreshCw className={`w-4 h-4 ${logsLoading ? 'animate-spin' : ''}`} /> Actualiser
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium app-text-secondary mb-1">Date début</label>
                  <input type="date" value={logDateRange.start} onChange={(e) => setLogDateRange({ ...logDateRange, start: e.target.value })} className="w-full app-input px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium app-text-secondary mb-1">Date fin</label>
                  <input type="date" value={logDateRange.end} onChange={(e) => setLogDateRange({ ...logDateRange, end: e.target.value })} className="w-full app-input px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium app-text-secondary mb-1">Type d'action</label>
                  <select value={logActionFilter} onChange={(e) => setLogActionFilter(e.target.value)} className="w-full app-input px-3 py-2 text-sm">
                    <option value="ALL">Toutes les actions</option>
                    <option value="LOGIN">🔓 Connexions</option>
                    <option value="LOGOUT">🔒 Déconnexions</option>
                    <option value="CREATE">➕ Créations</option>
                    <option value="UPDATE">✏️ Modifications</option>
                    <option value="DELETE">🗑️ Suppressions</option>
                    <option value="PAYMENT">💵 Paiements</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium app-text-secondary mb-1">Recherche</label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 app-text-muted" />
                    <input type="text" value={logSearch} onChange={(e) => setLogSearch(e.target.value)} placeholder="Nom, IP, description..." className="w-full app-input pl-9 pr-3 py-2 text-sm" />
                  </div>
                </div>
              </div>
            </div>

            <div className="app-card-solid overflow-hidden">
              {logsLoading ? (
                <div className="flex items-center justify-center py-12"><Loader2 className="w-8 h-8 text-indigo-600 animate-spin" /></div>
              ) : logs.length === 0 ? (
                <div className="text-center py-12">
                  <Activity className="w-12 h-12 app-text-muted mx-auto mb-3" />
                  <p className="app-text-muted">Aucun événement enregistré sur cette période.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-[var(--app-card-hover)] border-b border-[var(--app-border)]">
                      <tr>
                        <th className="px-4 py-3 text-left font-semibold app-text-secondary text-xs uppercase">Date & Heure</th>
                        <th className="px-4 py-3 text-left font-semibold app-text-secondary text-xs uppercase">Utilisateur</th>
                        <th className="px-4 py-3 text-left font-semibold app-text-secondary text-xs uppercase">Action</th>
                        <th className="px-4 py-3 text-left font-semibold app-text-secondary text-xs uppercase">Description</th>
                        <th className="px-4 py-3 text-left font-semibold app-text-secondary text-xs uppercase">IP</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--app-border)]">
                      {logs.map((log) => {
                        const actionConfig: Record<string, { label: string; color: string; icon: any }> = {
                          LOGIN: { label: 'Connexion', color: 'bg-emerald-100 text-emerald-800', icon: LogIn },
                          LOGOUT: { label: 'Déconnexion', color: 'bg-slate-100 text-slate-700', icon: LogOut },
                          CREATE: { label: 'Création', color: 'bg-blue-100 text-blue-800', icon: Plus },
                          UPDATE: { label: 'Modification', color: 'bg-amber-100 text-amber-800', icon: Edit },
                          DELETE: { label: 'Suppression', color: 'bg-red-100 text-red-800', icon: Trash2 },
                          PAYMENT: { label: 'Paiement', color: 'bg-purple-100 text-purple-800', icon: Percent },
                          VIEW: { label: 'Consultation', color: 'bg-slate-100 text-slate-700', icon: Search },
                        };
                        const config = actionConfig[log.action_type] || { label: log.action_type, color: 'bg-slate-100 text-slate-700', icon: Activity };
                        const Icon = config.icon;
                        return (
                          <tr key={log.id} className="hover:bg-[var(--app-card-hover)]">
                            <td className="px-4 py-3">
                              <div className="text-sm font-medium app-text">{new Date(log.created_at).toLocaleDateString('fr-FR')}</div>
                              <div className="text-xs app-text-muted">{new Date(log.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-medium app-text">{log.user_name || 'Système'}</div>
                              {log.user_id && <div className="text-xs app-text-muted font-mono">{log.user_id.slice(0, 8)}…</div>}
                            </td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${config.color}`}>
                                <Icon className="w-3 h-3" /> {config.label}
                              </span>
                            </td>
                            <td className="px-4 py-3 app-text-secondary max-w-md">
                              <div className="text-sm">{log.description}</div>
                              {log.entity_type && <div className="text-xs app-text-muted mt-0.5">Module : {log.entity_type}</div>}
                            </td>
                            <td className="px-4 py-3">
                              {log.ip_address ? (
                                <span className="font-mono text-xs bg-[var(--app-card-hover)] px-2 py-1 rounded">{log.ip_address}</span>
                              ) : (
                                <span className="app-text-muted text-xs italic">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
              <div className="text-sm text-blue-900">
                <p className="font-semibold mb-1">ℹ️ À propos des logs</p>
                <p className="text-xs leading-relaxed">
                  Ce journal enregistre automatiquement les connexions, modifications et actions sensibles.
                  Les adresses IP sont extraites côté serveur (headers HTTP) via la fonction RPC <code>log_activity</code>.
                  Seuls les administrateurs/managers peuvent consulter ces données.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Apparence */}
        {activeTab === 'appearance' && (
          <div className="space-y-6">
            <div className="app-card-solid p-6">
              <h3 className="font-bold app-text flex items-center gap-2 mb-2">
                <Palette className="w-5 h-5 text-indigo-600" /> Thème de l'application
              </h3>
              <p className="text-sm app-text-secondary mb-6">
                Choisissez le style visuel de votre interface. Le changement est instantané et s'applique à tous les utilisateurs de votre site.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  { id: 'classic' as Theme, name: 'Classic', icon: LayoutTemplate, desc: 'Style clair et classique (thème par défaut)', previewBg: 'bg-white border border-slate-200', previewCard: 'bg-white border border-slate-200 shadow-sm', previewText: 'text-slate-900' },
                  { id: 'glass' as Theme, name: 'Glassmorphism', icon: Sparkles, desc: "Transparence, flou d'arrière-plan, effets lumineux", previewBg: 'bg-gradient-to-br from-indigo-900 via-purple-900 to-slate-900', previewCard: 'bg-white/10 border border-white/20 backdrop-blur-md', previewText: 'text-white' },
                  { id: 'neumo' as Theme, name: 'Neumorphism', icon: Layers, desc: 'Relief doux, ombres internes, aspect tactile', previewBg: 'bg-[#e0e5ec]', previewCard: 'bg-[#e0e5ec]', previewText: 'text-slate-800', neumoShadow: true },
                ].map(({ id, name, icon: Icon, desc, previewBg, previewCard, previewText, neumoShadow }) => {
                  const isActive = theme === id;
                  return (
                    <button key={id} onClick={() => setTheme(id)} disabled={themeLoading}
                      className={`relative p-6 rounded-xl border-2 transition-all text-left ${
                        isActive ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-200' : 'border-[var(--app-border)] hover:border-indigo-400'
                      } ${themeLoading ? 'opacity-50 cursor-not-allowed' : ''}`}>
                      {isActive && (
                        <div className="absolute top-3 right-3 w-6 h-6 bg-indigo-600 rounded-full flex items-center justify-center">
                          <span className="text-white text-xs">✓</span>
                        </div>
                      )}
                      <div className={`h-24 mb-4 rounded-lg ${previewBg} flex items-center justify-center relative overflow-hidden`}>
                        {id === 'glass' && (
                          <>
                            <div className="absolute top-0 left-0 w-20 h-20 bg-purple-500/50 rounded-full blur-2xl" />
                            <div className="absolute bottom-0 right-0 w-24 h-24 bg-indigo-500/50 rounded-full blur-2xl" />
                          </>
                        )}
                        <div className={`relative px-4 py-2 rounded-lg ${previewCard}`}
                          style={neumoShadow ? { boxShadow: '4px 4px 8px #b8bcc4, -4px -4px 8px #ffffff' } : undefined}>
                          <div className={`text-xs font-bold ${previewText}`}>{name}</div>
                        </div>
                      </div>
                      <h4 className="font-bold app-text flex items-center gap-2"><Icon className="w-4 h-4" /> {name}</h4>
                      <p className="text-xs app-text-muted mt-1">{desc}</p>
                    </button>
                  );
                })}
              </div>

              <div className="mt-6 bg-blue-50 border border-blue-200 rounded-lg p-4 flex items-start gap-3">
                <Palette className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
                <div className="text-xs text-blue-900 leading-relaxed">
                  <strong>💡 Astuce :</strong> Le thème est sauvegardé dans les paramètres de votre site.
                  Tous les utilisateurs connectés verront le thème choisi.
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </RequirePermission>
  );
}