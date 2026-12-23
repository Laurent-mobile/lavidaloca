// src/app/(app)/layout.tsx
'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import UnifiedSidebar from '@/components/UnifiedSidebar';
import AuthLogger from '@/components/AuthLogger';   // ✅ AJOUT
import { useProfile } from '@/hooks/useHotel';
import type { UserRole } from '@/lib/permissions';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const supabase = createClient();
  const { profile, siteId, role, loading } = useProfile();

  useEffect(() => {
    if (!loading && !profile) {
      router.push('/login');
    }
  }, [loading, profile, router]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push('/login');
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center app-bg">
        <div className="w-12 h-12 border-4 border-[var(--app-accent)] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!profile) return null;

  return (
    <div className="flex min-h-screen app-bg">
      <AuthLogger />   {/* ✅ AJOUT */}
      <UnifiedSidebar
        role={(role as UserRole) || 'RECEPTIONIST'}
        siteName={profile.sites?.name || 'Site'}
        userEmail={profile.email || ''}
        onLogout={handleLogout}
      />
      <main className="flex-1 overflow-auto">
        {children}
      </main>
    </div>
  );
}
