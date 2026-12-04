'use client';
import { usePermissions } from '@/hooks/usePermissions';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Lock, Loader2 } from 'lucide-react';

interface Props {
  perm: string;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

export default function RequirePermission({ perm, children, fallback }: Props) {
  const { has, loading } = usePermissions();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !has(perm)) {
      // Redirection douce vers la racine si pas de permission
      router.replace('/');
    }
  }, [loading, has, perm, router]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
      </div>
    );
  }

  if (!has(perm)) {
    return (
      <>{fallback ?? (
        <div className="p-8 m-4 text-red-700 flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl">
          <Lock className="w-5 h-5 flex-shrink-0" />
          <div>
            <div className="font-semibold">Accès refusé</div>
            <div className="text-sm text-red-600 mt-1">
              Vous n'avez pas la permission « {perm} » requise pour cette page.
              Redirection en cours…
            </div>
          </div>
        </div>
      )}</>
    );
  }

  return <>{children}</>;
}
