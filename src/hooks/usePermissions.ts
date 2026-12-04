// src/hooks/usePermissions.ts
'use client';
import { useEffect, useState, useCallback, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useProfile } from '@/hooks/useHotel';
import { ALL_PERMISSION_CODES, normalizeRole, resolvePermissionCode, ROLE_LABELS } from '@/lib/permissions';

export type PermissionSource = 'database' | 'superadmin' | 'empty' | 'anonymous';

const pick = (rel: any) => (Array.isArray(rel) ? rel[0] : rel) || null;

export function usePermissions() {
  const supabase = createClient();
  const { profile, loading: profileLoading } = useProfile();
  const [perms, setPerms] = useState<Set<string>>(new Set());
  const [roleCode, setRoleCode] = useState('');
  const [roleName, setRoleName] = useState('');
  const [source, setSource] = useState<PermissionSource>('anonymous');
  const [grantCount, setGrantCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const runId = useRef(0);

  const load = useCallback(async () => {
    if (profileLoading) return;
    const myRun = ++runId.current;

    if (!profile) {
      if (myRun === runId.current) {
        setPerms(new Set(['unified-dashboard']));
        setSource('anonymous'); setGrantCount(0); setLoading(false);
      }
      return;
    }

    let rawRole = String(profile.role || '');
    let displayName = rawRole;
    const roleId: string | null = profile.role_id || null;
    const resolved = new Set<string>();
    let linkCount = 0;
    let readError: string | null = null;

    if (roleId) {
      const { data: role, error: roleErr } = await supabase
        .from('roles').select('name, code').eq('id', roleId).maybeSingle();
      if (roleErr) readError = roleErr.message;
      if (role?.code) rawRole = String(role.code);
      if (role?.name) displayName = role.name;

      const { data: links, error: linksErr } = await supabase
        .from('role_permissions').select('permission_id').eq('role_id', roleId);
      if (linksErr) readError = linksErr.message;
      linkCount = (links || []).length;

      if (linkCount > 0) {
        const ids = (links || []).map((l: any) => l.permission_id);
        const { data: permRows, error: permErr } = await supabase
          .from('permissions').select('id, code').in('id', ids);
        if (permErr) readError = permErr.message;
        (permRows || []).forEach((p: any) => {
          const id = resolvePermissionCode(p.code);
          if (id) resolved.add(id);
        });
      }
    }

    const canonical = normalizeRole(rawRole);
    let finalSource: PermissionSource;

    if (canonical === 'DIRECTOR') {
      ALL_PERMISSION_CODES.forEach(id => resolved.add(id));
      finalSource = 'superadmin';
    } else if (linkCount > 0) {
      finalSource = 'database';          // ✅ La base fait foi, point final
    } else {
      finalSource = 'empty';              // Rôle sans aucun grant : menu vide (à configurer)
    }

    resolved.add('unified-dashboard');

    if (myRun === runId.current) {
      setPerms(resolved);
      setRoleCode(canonical || rawRole.toUpperCase());
      setRoleName(displayName || (canonical ? ROLE_LABELS[canonical] : 'Utilisateur'));
      setSource(finalSource);
      setGrantCount(linkCount);
      setError(readError);
      setLoading(false);
    }
  }, [profile?.role_id, profile?.role, profileLoading]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const refresh = () => load();
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    window.addEventListener('permissions-updated', refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('permissions-updated', refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const has = (code: string): boolean => {
    if (!code) return false;
    if (perms.has(code)) return true;
    const id = resolvePermissionCode(code);
    return id ? perms.has(id) : false;
  };

  const hasAny = (codes: string[]) => codes.some(c => has(c));

  return { has, hasAny, perms, roleCode, roleName, source, grantCount, error, refresh: load, loading: loading || profileLoading };
}
