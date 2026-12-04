'use client';
import { useRouter } from 'next/navigation';
import { usePermissions } from '@/hooks/usePermissions';
import RolesManager from '@/components/RolesManager';
import { Loader2, Shield } from 'lucide-react';

export default function UtilisateursPage() {
  const router = useRouter();
  const { has, loading: permsLoading } = usePermissions();

  // Redirection si pas de permission
  if (!permsLoading && !has('users')) {
    router.push('/');
    return null;
  }

  if (permsLoading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-4 lg:p-6 space-y-6">
      <div className="flex items-center justify-between pb-4 border-b border-slate-200">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-purple-100 rounded-lg">
            <Shield className="w-6 h-6 text-purple-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Gestion des Utilisateurs</h1>
            <p className="text-sm text-slate-500 mt-0.5">Rôles, permissions et comptes utilisateurs</p>
          </div>
        </div>
      </div>

      <RolesManager />
    </div>
  );
}
