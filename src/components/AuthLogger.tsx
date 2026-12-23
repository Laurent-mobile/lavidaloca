// src/components/AuthLogger.tsx
'use client';

import { useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';

export default function AuthLogger() {
  const supabase = createClient();

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        // ✅ LOGIN : logger la connexion
        if (event === 'SIGNED_IN' && session?.user) {
          const user = session.user;
          const { data: profile } = await supabase
            .from('profiles')
            .select('site_id, full_name, first_name, last_name')
            .eq('id', user.id)
            .maybeSingle();

          const userName =
            profile?.full_name ||
            `${profile?.first_name || ''} ${profile?.last_name || ''}`.trim() ||
            user.email ||
            'Utilisateur';

          await supabase.from('activity_logs').insert({
            site_id: profile?.site_id || null,
            user_id: user.id,
            user_name: userName,
            action_type: 'LOGIN',
            entity_type: 'AUTH',
            description: 'Connexion',
            created_at: new Date().toISOString(),
          });
        }

        // ✅ LOGOUT : logger la déconnexion via RPC (contourne RLS)
        if (event === 'SIGNED_OUT' && session?.user) {
          const user = session.user;
          const { data: profile } = await supabase
            .from('profiles')
            .select('site_id, full_name, first_name, last_name')
            .eq('id', user.id)
            .maybeSingle();

          const userName =
            profile?.full_name ||
            `${profile?.first_name || ''} ${profile?.last_name || ''}`.trim() ||
            user.email ||
            'Utilisateur';

          await supabase.rpc('log_logout', {
            p_user_id: user.id,
            p_user_name: userName,
            p_site_id: profile?.site_id || null,
          });
        }
      }
    );

    return () => subscription.unsubscribe();
  }, []);

  return null;
}
