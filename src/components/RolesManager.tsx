// src/components/RolesManager.tsx
// Version production : écritures vérifiées en base, journal repliable, compteurs cohérents.
'use client';
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useProfile } from '@/hooks/useHotel';
import { usePermissions } from '@/hooks/usePermissions';
import {
  PERMISSION_CATALOG, SECTION_ORDER, SECTION_LABELS, ROLE_LABELS,
  DEFAULT_PERMISSIONS_BY_ROLE, normalizeRole, resolvePermissionCode,
  type SectionId,
} from '@/lib/permissions';
import {
  Plus, Trash2, Lock, ShieldCheck, Users, Search, Check,
  RefreshCw, Wand2, UserCheck, UserX, Sparkles, Database, AlertTriangle, Terminal,
} from 'lucide-react';

export default function RolesManager() {
  const supabase = createClient();
  const { siteId } = useProfile();
  const { has, loading: permLoading, source, grantCount, refresh: refreshOwnPerms } = usePermissions();

  const [tab, setTab] = useState<'roles' | 'users'>('roles');
  const [roles, setRoles] = useState<any[]>([]);
  const [permRows, setPermRows] = useState<any[]>([]);
  const [profiles, setProfiles] = useState<any[]>([]);
  const [selectedRole, setSelectedRole] = useState<any>(null);
  const [granted, setGranted] = useState<Set<string>>(new Set());
  const [dbGrantCount, setDbGrantCount] = useState(0);
  const [newRole, setNewRole] = useState({ code: '', name: '' });
  const [userSearch, setUserSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [savingPerm, setSavingPerm] = useState<string | null>(null);
  const [savingUser, setSavingUser] = useState<string | null>(null);
  const [loadingData, setLoadingData] = useState(true);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showJournal, setShowJournal] = useState(false);
  const [debugLogs, setDebugLogs] = useState<string[]>([]);

  // ✅ Ref partagée : évite les closures obsolètes dans readRoleGrants
  const moduleToRowIdsRef = useRef(new Map<string, string[]>());

  const addLog = (msg: string) => {
    const line = `[${new Date().toLocaleTimeString()}] ${msg}`;
    console.log(`[RolesManager] ${msg}`);
    setDebugLogs(prev => [...prev.slice(-30), line]);
  };

  const flash = (type: 'ok' | 'err', text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 9000);
  };

  const notifyAll = () => {
    window.dispatchEvent(new CustomEvent('permissions-updated'));
    refreshOwnPerms();
  };

  useEffect(() => { if (siteId) bootstrap(); }, [siteId]);

  const syncCatalog = async (): Promise<number> => {
    const payload = PERMISSION_CATALOG.map(({ code, label, module }) => ({ code, label, module }));
    const { data: existing, error: readErr } = await supabase.from('permissions').select('code');
    if (readErr) throw readErr;
    const known = new Set((existing || []).map((p: any) => p.code));
    const created = payload.filter(p => !known.has(p.code)).length;
    if (created > 0) {
      const { error } = await supabase.from('permissions').upsert(payload, { onConflict: 'code' });
      if (error) throw error;
    }
    return created;
  };

  const bootstrap = async () => {
    setLoadingData(true);
    try {
      const created = await syncCatalog();
      await loadAll();
      if (created > 0) flash('ok', `${created} permission(s) ajoutée(s) au catalogue.`);
    } catch (e: any) {
      flash('err', `Synchronisation du catalogue : ${e?.message || 'erreur inconnue'}`);
      await loadAll();
    }
  };

  const loadAll = async () => {
    const [r, p, pr] = await Promise.all([
      supabase.from('roles').select('*').order('name'),
      supabase.from('permissions').select('id, code'),
      supabase.from('profiles').select('id, full_name, first_name, last_name, role, role_id, is_active').eq('site_id', siteId),
    ]);
    setRoles(r.data || []);
    setPermRows(p.data || []);
    setProfiles(pr.data || []);
    setLoadingData(false);
  };

  const moduleToRowIds = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const row of permRows) {
      const moduleId = resolvePermissionCode(row.code);
      if (!moduleId) continue;
      const list = map.get(moduleId) || [];
      if (row.code === moduleId) list.unshift(row.id);
      else list.push(row.id);
      map.set(moduleId, list);
    }
    moduleToRowIdsRef.current = map;
    return map;
  }, [permRows]);

  const primaryId = (moduleCode: string) => (moduleToRowIds.get(moduleCode) || [])[0];
  const matrix = useMemo(() => PERMISSION_CATALOG.filter(p => moduleToRowIds.has(p.code)), [moduleToRowIds]);
  const missingCount = PERMISSION_CATALOG.length - matrix.length;

  /** Relit l'état RÉEL en base et le convertit en modules (source de vérité). */
  const readRoleGrants = useCallback(async (roleId: string) => {
    const { data, error } = await supabase
      .from('role_permissions').select('permission_id').eq('role_id', roleId);
    if (error) throw error;
    const ids = new Set((data || []).map((x: any) => x.permission_id));
    const modules = new Set<string>();
    moduleToRowIdsRef.current.forEach((rowIds, moduleCode) => {
      if (rowIds.some(id => ids.has(id))) modules.add(moduleCode);
    });
    return { modules, rowCount: (data || []).length };
  }, []);

  const selectRole = async (role: any) => {
    setSelectedRole(role);
    setGranted(new Set());
    setDbGrantCount(0);
    addLog(`🔍 Sélection du rôle: ${role.name} (${role.id})`);
    try {
      const { modules, rowCount } = await readRoleGrants(role.id);
      setGranted(modules);
      setDbGrantCount(modules.size); // ✅ compteur en modules, pas en lignes brutes
      addLog(`✅ ${modules.size} module(s) actif(s) (${rowCount} ligne(s) en base)`);
    } catch (e: any) {
      addLog(`❌ Lecture: ${e.message}`);
      flash('err', `Lecture des permissions : ${e.message}`);
    }
  };

  const togglePerm = async (moduleCode: string) => {
    if (!selectedRole) return;
    const rowIds = moduleToRowIds.get(moduleCode) || [];
    const target = primaryId(moduleCode);
    if (!target || rowIds.length === 0) {
      addLog(`⚠️ Aucune ligne permissions pour ${moduleCode}`);
      return flash('err', 'Permission absente du catalogue. Synchronisez le catalogue.');
    }

    const shouldGrant = !granted.has(moduleCode);
    addLog(`${shouldGrant ? '➕ Grant' : '➖ Revoke'} ${moduleCode} → ${selectedRole.name}`);
    setSavingPerm(moduleCode);
    setGranted(prev => {
      const n = new Set(prev);
      shouldGrant ? n.add(moduleCode) : n.delete(moduleCode);
      return n;
    });

    try {
      const { error: delErr } = await supabase
        .from('role_permissions').delete()
        .eq('role_id', selectedRole.id).in('permission_id', rowIds);
      if (delErr) throw delErr;

      if (shouldGrant) {
        const { error: insErr } = await supabase
          .from('role_permissions')
          .insert({ role_id: selectedRole.id, permission_id: target });
        if (insErr) throw insErr;
      }

      const { modules, rowCount } = await readRoleGrants(selectedRole.id);
      setGranted(modules);
      setDbGrantCount(modules.size);

      if (modules.has(moduleCode) !== shouldGrant) {
        throw new Error(`Écriture non persistée pour « ${moduleCode} » (vérifiez les policies RLS INSERT/DELETE).`);
      }

      addLog(`✅ Persisté : ${moduleCode} ${shouldGrant ? 'accordé' : 'retiré'} (${modules.size} module(s) au total)`);
      notifyAll();
    } catch (e: any) {
      addLog(`❌ Échec: ${e.message}`);
      try {
        const { modules } = await readRoleGrants(selectedRole.id);
        setGranted(modules);
        setDbGrantCount(modules.size);
      } catch { /* ignore */ }
      flash('err', `Échec de l'enregistrement : ${e.message}`);
    } finally {
      setSavingPerm(null);
    }
  };

  const replaceGrants = async (codes: string[], label: string) => {
    if (!selectedRole) return;
    setBusy(true);
    addLog(`🔄 Remplacement complet (${codes.length} module(s)) pour ${selectedRole.name}`);
    try {
      const rows = codes
        .map(c => primaryId(c))
        .filter(Boolean)
        .map(pid => ({ role_id: selectedRole.id, permission_id: pid }));

      const { error: delErr } = await supabase.from('role_permissions').delete().eq('role_id', selectedRole.id);
      if (delErr) throw delErr;

      if (rows.length > 0) {
        const { error: insErr } = await supabase.from('role_permissions').insert(rows);
        if (insErr) throw insErr;
      }

      const { modules } = await readRoleGrants(selectedRole.id);
      setGranted(modules);
      setDbGrantCount(modules.size);

      if (modules.size !== codes.length) {
        addLog(`⚠️ Écart après écriture : ${modules.size}/${codes.length}`);
        throw new Error(`Seulement ${modules.size}/${codes.length} module(s) persisté(s). Vérifiez les policies RLS.`);
      }

      notifyAll();
      flash('ok', label);
      addLog(`✅ ${label}`);
    } catch (e: any) {
      addLog(`❌ ${e.message}`);
      flash('err', e.message);
    } finally {
      setBusy(false);
    }
  };

  const applyDefaults = () => {
    if (!selectedRole) return;
    const canonical = normalizeRole(selectedRole.code);
    const codes = canonical ? DEFAULT_PERMISSIONS_BY_ROLE[canonical] : ['unified-dashboard'];
    if (!confirm(`Appliquer le profil par défaut « ${canonical ? ROLE_LABELS[canonical] : selectedRole.name} » ?\n\n${codes.length} module(s) accordé(s), les autres retirés.`)) return;
    replaceGrants(codes, `Profil par défaut appliqué : ${codes.length} module(s).`);
  };

  const createRole = async () => {
    const code = newRole.code.trim().toUpperCase();
    const name = newRole.name.trim();
    if (!code || !name) return flash('err', 'Code et nom requis.');
    if (roles.some(r => r.code === code)) return flash('err', `Le code « ${code} » existe déjà.`);
    setBusy(true);
    const { error } = await supabase.from('roles').insert({ code, name, site_id: siteId, is_system: false });
    setBusy(false);
    if (error) return flash('err', error.message);
    setNewRole({ code: '', name: '' });
    await loadAll();
    notifyAll();
    flash('ok', `Rôle « ${name} » créé.`);
  };

  const deleteRole = async (role: any) => {
    const users = profiles.filter(p => p.role_id === role.id).length;
    if (!confirm(`Supprimer le rôle « ${role.name} » ?${users ? `\n\n${users} utilisateur(s) perdront leurs permissions.` : ''}`)) return;
    const { error } = await supabase.from('roles').delete().eq('id', role.id);
    if (error) return flash('err', error.message);
    if (selectedRole?.id === role.id) { setSelectedRole(null); setGranted(new Set()); setDbGrantCount(0); }
    await loadAll();
    notifyAll();
    flash('ok', 'Rôle supprimé.');
  };

  const assignRole = async (profileId: string, roleId: string) => {
    setSavingUser(profileId);
    const { error } = await supabase.from('profiles').update({ role_id: roleId || null }).eq('id', profileId);
    setSavingUser(null);
    if (error) return flash('err', error.message);
    await loadAll();
    notifyAll();
    flash('ok', 'Rôle attribué. Le menu de l’utilisateur est mis à jour à son prochain chargement de page.');
  };

  const toggleActive = async (profile: any) => {
    const next = profile.is_active === false;
    if (!confirm(`${next ? 'Réactiver' : 'Désactiver'} cet utilisateur ?`)) return;
    setSavingUser(profile.id);
    const { error } = await supabase.from('profiles').update({ is_active: next }).eq('id', profile.id);
    setSavingUser(null);
    if (error) return flash('err', error.message);
    await loadAll();
  };

  const filteredProfiles = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter(u =>
      (u.full_name || '').toLowerCase().includes(q) ||
      `${u.first_name || ''} ${u.last_name || ''}`.toLowerCase().includes(q) ||
      (u.role || '').toLowerCase().includes(q)
    );
  }, [profiles, userSearch]);

  const displayName = (u: any) => u.full_name || `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.id.slice(0, 8);
  const usersOfRole = (id: string) => profiles.filter(p => p.role_id === id).length;
  const unlinked = profiles.filter(p => !p.role_id).length;

  if (permLoading) return <div className="p-6 app-text-muted text-sm">Chargement des permissions…</div>;
  if (!has('settings')) return (
    <div className="p-6 text-red-700 flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl">
      <Lock className="w-5 h-5 flex-shrink-0" /> Accès refusé : permission « Paramètres » requise.
    </div>
  );

  return (
    <div className="space-y-4">
      {message && (
        <div className={`p-3 rounded-lg text-sm border whitespace-pre-line ${message.type === 'ok' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-red-50 text-red-800 border-red-200'}`}>
          {message.text}
        </div>
      )}

      {/* Barre badges + actions */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full font-medium border ${
          source === 'database' ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
          : source === 'superadmin' ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
          : 'bg-amber-50 text-amber-700 border-amber-200'
        }`}>
          <Database className="w-3.5 h-3.5" />
          {source === 'database' ? `Permissions lues en base (${grantCount})`
            : source === 'superadmin' ? 'Accès total (Direction)'
            : 'Profil par défaut (aucune permission en base)'}
        </span>
        <button onClick={() => { bootstrap(); refreshOwnPerms(); }}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-full border border-[var(--app-border)] app-text-secondary hover:bg-[var(--app-card-hover)]">
          <RefreshCw className="w-3.5 h-3.5" /> Recharger
        </button>
        <button onClick={() => setShowJournal(v => !v)}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-full border ${
            showJournal ? 'bg-slate-900 text-green-400 border-slate-900' : 'border-[var(--app-border)] app-text-secondary hover:bg-[var(--app-card-hover)]'
          }`}>
          <Terminal className="w-3.5 h-3.5" /> Journal
        </button>
      </div>

      {showJournal && (
        <div className="bg-slate-900 text-green-300 p-3 rounded-lg font-mono text-[11px] leading-relaxed max-h-44 overflow-y-auto">
          {debugLogs.length === 0 ? <span className="text-slate-500">Aucune opération enregistrée.</span> : debugLogs.map((l, i) => <div key={i}>{l}</div>)}
        </div>
      )}

      {missingCount > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-sm text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span><b>{missingCount}</b> module(s) du catalogue absent(s) de la base.</span>
          <button onClick={bootstrap} className="flex items-center gap-1 bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap">
            <Wand2 className="w-3.5 h-3.5" /> Synchroniser le catalogue
          </button>
        </div>
      )}

      {unlinked > 0 && (
        <div className="bg-[var(--app-card-hover)] border border-[var(--app-border)] rounded-xl p-3 text-sm app-text flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span><b>{unlinked}</b> utilisateur(s) sans rôle appliqué : leur menu retombe sur le profil par défaut.</span>
          <button onClick={() => setTab('users')} className="flex items-center gap-1 bg-slate-700 hover:bg-slate-800 text-white px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap">
            <Users className="w-3.5 h-3.5" /> Attribuer les rôles
          </button>
        </div>
      )}

      {/* Onglets */}
      <div className="flex gap-2 border-b border-[var(--app-border)]">
        <button onClick={() => setTab('roles')}
          className={`flex items-center gap-2 px-4 py-2 text-sm font-medium transition-colors ${
            tab === 'roles' ? 'border-b-2 border-indigo-600 text-indigo-600' : 'app-text-secondary hover:app-text'
          }`}>
          <ShieldCheck className="w-4 h-4" /> Rôles & permissions ({roles.length})
        </button>
        <button onClick={() => setTab('users')}
          className={`flex items-center gap-2 px-4 py-2 text-sm font-medium transition-colors ${
            tab === 'users' ? 'border-b-2 border-indigo-600 text-indigo-600' : 'app-text-secondary hover:app-text'
          }`}>
          <Users className="w-4 h-4" /> Utilisateurs ({profiles.length})
        </button>
      </div>

      {loadingData ? (
        <div className="p-8 text-center app-text-muted text-sm flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin" /> Chargement…
        </div>
      ) : tab === 'roles' ? (
        <div className="grid lg:grid-cols-3 gap-4">
          {/* Panneau gauche : liste des rôles */}
          <div className="app-card-solid p-4 space-y-3">
            <div className="flex gap-2">
              <input placeholder="CODE" value={newRole.code} onChange={e => setNewRole({ ...newRole, code: e.target.value.toUpperCase() })}
                className="app-input px-2 py-1.5 text-sm w-28" />
              <input placeholder="Nom du rôle" value={newRole.name} onChange={e => setNewRole({ ...newRole, name: e.target.value })}
                onKeyDown={e => { if (e.key === 'Enter') createRole(); }}
                className="app-input px-2 py-1.5 text-sm flex-1" />
              <button onClick={createRole} disabled={busy} className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-3 rounded-lg" title="Créer le rôle">
                <Plus className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1 max-h-[460px] overflow-y-auto pr-1">
              {roles.map(r => (
                <div key={r.id} onClick={() => selectRole(r)}
                  className={`flex items-center justify-between p-2 rounded-lg cursor-pointer transition-colors ${
                    selectedRole?.id === r.id ? 'bg-indigo-50 border border-indigo-300' : 'border border-transparent hover:bg-[var(--app-card-hover)]'
                  }`}>
                  <div className="min-w-0">
                    <div className="font-medium text-sm app-text truncate">{r.name}</div>
                    <div className="text-xs app-text-muted">{r.code}{r.is_system && ' • système'} • {usersOfRole(r.id)} utilisateur(s)</div>
                  </div>
                  {!r.is_system && (
                    <button onClick={e => { e.stopPropagation(); deleteRole(r); }} className="text-red-500 hover:text-red-700 p-1" title="Supprimer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
              {roles.length === 0 && <p className="text-sm app-text-muted p-2">Aucun rôle.</p>}
            </div>
          </div>

          {/* Panneau droit : permissions du rôle */}
          <div className="lg:col-span-2 app-card-solid p-4">
            {!selectedRole ? (
              <div className="app-text-muted text-sm flex items-center gap-2 p-4">
                <ShieldCheck className="w-5 h-5" /> Sélectionnez un rôle pour éditer ses permissions.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-bold app-text">Permissions de « {selectedRole.name} »</h3>
                    <p className="text-[11px] app-text-muted mt-0.5 flex items-center gap-1">
                      {dbGrantCount === 0
                        ? <><AlertTriangle className="w-3 h-3 text-amber-500" /> Aucune permission en base → profil par défaut utilisé</>
                        : <><Database className="w-3 h-3 text-emerald-600" /> {dbGrantCount} module(s) accordé(s) en base</>}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs app-text-muted">{granted.size} / {matrix.length}</span>
                    <button onClick={() => selectRole(selectedRole)}
                      className="text-xs bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text border border-[var(--app-border)] px-2 py-1 rounded font-medium" title="Relire depuis la base">
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={applyDefaults} disabled={busy}
                      className="flex items-center gap-1 text-xs bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-2 py-1 rounded font-medium disabled:opacity-50">
                      <Sparkles className="w-3.5 h-3.5" /> Profil par défaut
                    </button>
                    <button onClick={() => replaceGrants(matrix.map(m => m.code), 'Tous les modules accordés.')} disabled={busy}
                      className="text-xs bg-emerald-50 hover:bg-emerald-100 text-emerald-700 px-2 py-1 rounded font-medium disabled:opacity-50">
                      Tout accorder
                    </button>
                    <button onClick={() => { if (confirm('Retirer toutes les permissions ?')) replaceGrants([], 'Permissions retirées.'); }} disabled={busy}
                      className="text-xs bg-red-50 hover:bg-red-100 text-red-700 px-2 py-1 rounded font-medium disabled:opacity-50">
                      Tout retirer
                    </button>
                  </div>
                </div>

                {SECTION_ORDER.map((section: SectionId) => {
                  const rows = matrix.filter(m => m.module === section);
                  if (rows.length === 0) return null;
                  const allChecked = rows.every(r => granted.has(r.code));
                  return (
                    <div key={section}>
                      <div className="flex items-center justify-between mb-1">
                        <div className="text-xs font-semibold uppercase tracking-wide app-text-secondary">{SECTION_LABELS[section]}</div>
                        <button onClick={() => {
                            const codes = rows.map(r => r.code);
                            const next = new Set(granted);
                            if (allChecked) codes.forEach(c => next.delete(c));
                            else codes.forEach(c => next.add(c));
                            replaceGrants(Array.from(next), allChecked ? `Section ${SECTION_LABELS[section]} retirée.` : `Section ${SECTION_LABELS[section]} accordée.`);
                          }}
                          disabled={busy}
                          className="text-[10px] font-medium text-indigo-600 hover:text-indigo-800 disabled:opacity-50">
                          {allChecked ? 'Tout décocher' : 'Tout cocher'}
                        </button>
                      </div>
                      <div className="grid sm:grid-cols-2 gap-1">
                        {rows.map(p => {
                          const checked = granted.has(p.code);
                          return (
                            <label key={p.code}
                              className={`flex items-center gap-2 text-sm p-1.5 rounded-lg cursor-pointer transition-colors ${
                                checked ? 'bg-emerald-50 text-emerald-900' : 'hover:bg-[var(--app-card-hover)] app-text'
                              }`}>
                              <input type="checkbox" checked={checked} disabled={savingPerm === p.code || busy} onChange={() => togglePerm(p.code)} className="w-4 h-4 accent-emerald-600" />
                              <span className="flex-1">{p.label}</span>
                              {savingPerm === p.code
                                ? <RefreshCw className="w-3.5 h-3.5 animate-spin app-text-muted" />
                                : checked && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Onglet utilisateurs */
        <div className="space-y-3">
          <div className="relative max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 app-text-muted" />
            <input value={userSearch} onChange={e => setUserSearch(e.target.value)} placeholder="Rechercher un utilisateur…"
              className="w-full app-input pl-9 pr-3 py-2 text-sm" />
          </div>
          <div className="app-card-solid overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[var(--app-card-hover)] text-xs uppercase app-text-secondary">
                  <tr>
                    <th className="px-4 py-3 text-left">Utilisateur</th>
                    <th className="px-4 py-3 text-left">Rôle déclaré</th>
                    <th className="px-4 py-3 text-left">Rôle appliqué</th>
                    <th className="px-4 py-3 text-center">Statut</th>
                    <th className="px-4 py-3 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--app-border)]">
                  {filteredProfiles.map(u => {
                    const applied = roles.find(r => r.id === u.role_id);
                    const canonical = normalizeRole(applied?.code || u.role);
                    return (
                      <tr key={u.id} className="hover:bg-[var(--app-card-hover)] transition-colors">
                        <td className="px-4 py-3 font-medium app-text">{displayName(u)}</td>
                        <td className="px-4 py-3 app-text-secondary">
                          {u.role || '—'}
                          {canonical && <div className="text-[10px] app-text-muted">→ {canonical}</div>}
                        </td>
                        <td className="px-4 py-3">
                          <select value={u.role_id || ''} disabled={savingUser === u.id} onChange={e => assignRole(u.id, e.target.value)}
                            className={`app-input px-2 py-1 text-sm disabled:opacity-50 ${!u.role_id ? 'border-amber-400 text-amber-700' : ''}`}>
                            <option value="">— Aucun —</option>
                            {roles.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                          </select>
                          {applied && <div className="text-[10px] app-text-muted mt-1">{applied.code}</div>}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${u.is_active !== false ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
                            {u.is_active !== false ? 'Actif' : 'Inactif'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button onClick={() => toggleActive(u)} disabled={savingUser === u.id}
                            className={`p-1.5 rounded-lg disabled:opacity-50 ${u.is_active !== false ? 'text-red-600 hover:bg-red-50' : 'text-emerald-600 hover:bg-emerald-50'}`}
                            title={u.is_active !== false ? 'Désactiver' : 'Réactiver'}>
                            {u.is_active !== false ? <UserX className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredProfiles.length === 0 && (
                    <tr><td colSpan={5} className="px-4 py-8 text-center app-text-muted">Aucun utilisateur trouvé.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
