'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

export type Theme = 'classic' | 'glass' | 'neumo';
const VALID_THEMES: Theme[] = ['classic', 'glass', 'neumo'];

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => Promise<void>;
  loading: boolean;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'classic',
  setTheme: async () => {},
  loading: true,
});

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const supabase = createClient();
  const [theme, setThemeState] = useState<Theme>('classic');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const saved = localStorage.getItem('app_theme') as Theme | null;
        if (saved && VALID_THEMES.includes(saved)) {
          setThemeState(saved);
          document.documentElement.setAttribute('data-theme', saved);
        }

        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('site_id')
            .eq('id', user.id)
            .maybeSingle();

          if (profile?.site_id) {
            const { data: settings } = await supabase
              .from('site_settings')
              .select('theme')
              .eq('site_id', profile.site_id)
              .maybeSingle();

            if (settings?.theme && VALID_THEMES.includes(settings.theme as Theme)) {
              setThemeState(settings.theme as Theme);
              document.documentElement.setAttribute('data-theme', settings.theme);
              localStorage.setItem('app_theme', settings.theme);
            }
          }
        }
      } catch (err) {
        console.error('Erreur chargement thème:', err);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const setTheme = async (newTheme: Theme) => {
    if (!VALID_THEMES.includes(newTheme)) return;
    setThemeState(newTheme);
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('app_theme', newTheme);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data: profile } = await supabase
        .from('profiles')
        .select('site_id')
        .eq('id', user.id)
        .maybeSingle();

      if (profile?.site_id) {
        const { data: existing } = await supabase
          .from('site_settings')
          .select('id')
          .eq('site_id', profile.site_id)
          .maybeSingle();

        if (existing) {
          await supabase
            .from('site_settings')
            .update({ theme: newTheme })
            .eq('id', existing.id);
        } else {
          await supabase
            .from('site_settings')
            .insert({ site_id: profile.site_id, theme: newTheme });
        }
      }
    } catch (err) {
      console.error('Erreur sauvegarde thème:', err);
    }
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme, loading }}>
      {children}
    </ThemeContext.Provider>
  );
}
