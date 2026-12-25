// src/components/UnifiedSidebar.tsx
'use client';
import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ChevronDown, Home, Bed, Utensils, Wrench, Landmark, Settings, LogOut, X,
  LayoutDashboard, Calendar, Users, DollarSign, BarChart3, Moon, Grid3X3,
  ClipboardList, ChefHat, BookOpen, Package, History, Truck, ShoppingCart,
  TrendingDown, UserCog, type LucideIcon,
} from 'lucide-react';
import { getSectionsForPermissions, type SectionId } from '@/lib/permissions';
import { usePermissions } from '@/hooks/usePermissions';

const ICONS: Record<string, LucideIcon> = {
  LayoutDashboard, Bed, Calendar, Users, Utensils, DollarSign, BarChart3, Moon,
  Grid3X3, ClipboardList, ChefHat, BookOpen, Package, History, Wrench, Truck,
  ShoppingCart, TrendingDown, Landmark, Settings, UserCog,
};

const SECTION_ICONS: Record<SectionId, LucideIcon> = {
  PRINCIPAL: Home, HOTEL: Bed, RESTAURANT: Utensils, ACHATS: Wrench, BANQUE: Landmark, ADMIN: Settings,
};

interface UnifiedSidebarProps {
  role?: string;
  siteName?: string;
  userEmail?: string;
  onLogout?: () => void;
  pendingOrdersCount?: number;
  kitchenOrdersCount?: number;
}

export default function UnifiedSidebar({
  role, siteName, userEmail, onLogout,
  pendingOrdersCount = 0, kitchenOrdersCount = 0,
}: UnifiedSidebarProps) {
  const pathname = usePathname();
  const { perms, roleName, loading } = usePermissions();
  const [closed, setClosed] = useState<Record<string, boolean>>({});

  const groups = getSectionsForPermissions(perms);

  const isActive = (path: string) =>
    path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(path + '/');

  const badgeFor = (id: string) =>
    id === 'resto-cashier' ? pendingOrdersCount : id === 'kitchen' ? kitchenOrdersCount : 0;

  const toggle = (s: string) => setClosed(prev => ({ ...prev, [s]: !prev[s] }));

  return (
    <aside
      className="fixed top-0 left-0 h-full w-64 z-40 flex flex-col lg:static"
      style={{
        background: 'var(--app-sidebar-bg, var(--app-card))',
        borderRight: '1px solid var(--app-border)',
      }}
    >
      {/* Header */}
      <div className="flex items-center gap-3 p-4 border-b flex-shrink-0" style={{ borderColor: 'var(--app-border)' }}>
        <div className="w-11 h-11 flex items-center justify-center bg-white rounded-lg p-1 shadow-sm flex-shrink-0">
          <img src="/logo.png" alt="La Vida Loca" className="w-full h-full object-contain" />
        </div>
        <div className="min-w-0">
          <h2 className="font-bold text-base leading-tight truncate" style={{ color: '#ffffff' }}>
            LA VIDA-LOCA
          </h2>
          <p className="text-[11px] truncate" style={{ color: 'rgba(255,255,255,0.8)' }}>
            {siteName || 'Hôtel • Resto • Lounge'}
          </p>
        </div>
      </div>

      {/* Rôle */}
      <div className="px-4 py-2 border-b flex-shrink-0" style={{ borderColor: 'var(--app-border)' }}>
        <span className="text-[10px] uppercase tracking-wider" style={{ color: 'rgba(255,255,255,0.7)' }}>
          Rôle :{' '}
        </span>
        <span className="text-[11px] font-semibold" style={{ color: '#ffffff' }}>
          {roleName || role || '—'}
        </span>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-3 px-3">
        {loading ? (
          <p className="text-sm px-3" style={{ color: 'rgba(255,255,255,0.8)' }}>
            Chargement du menu…
          </p>
        ) : (
          groups.map(group => {
            const SectionIcon = SECTION_ICONS[group.section];
            const isClosed = !!closed[group.section];
            return (
              <div key={group.section} className="mb-1">
                {/* Titre de section — BLANC PUR */}
                <button
                  onClick={() => toggle(group.section)}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-[11px] font-semibold uppercase tracking-wider transition-colors hover:bg-white/10"
                  style={{ color: '#ffffff' }}
                >
                  <span className="flex items-center gap-2">
                    <SectionIcon className="w-4 h-4" /> {group.label}
                  </span>
                  <ChevronDown className={`w-4 h-4 transition-transform ${isClosed ? '-rotate-90' : ''}`} />
                </button>

                {!isClosed && (
                  <div className="mt-1 space-y-0.5">
                    {group.modules.map(m => {
                      const Icon = ICONS[m.icon] || LayoutDashboard;
                      const active = isActive(m.path);
                      const badge = badgeFor(m.id);
                      return (
                        <Link
                          key={m.id}
                          href={m.path}
                          className={`flex items-center justify-between pl-8 pr-3 py-2.5 rounded-lg text-sm transition-colors ${
                            active ? 'font-bold shadow-md' : 'font-medium hover:bg-white/10'
                          }`}
                          style={
                            active
                              ? { background: 'var(--app-accent)', color: '#ffffff' }
                              : { color: '#ffffff' }
                          }
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <Icon className="w-[18px] h-[18px] flex-shrink-0" />
                            <span className="truncate">{m.name}</span>
                          </span>
                          {badge > 0 && (
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex-shrink-0 ${m.id === 'kitchen' ? 'bg-red-500 text-white animate-pulse' : 'bg-amber-500 text-white'}`}>
                              {badge}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}

        {!loading && groups.length <= 1 && (
          <p className="text-amber-400 text-xs px-3 py-2 leading-relaxed">
            Aucune permission en base pour ce rôle. Ouvrez Paramètres → Rôles & Profils,
            sélectionnez le rôle puis « Profil par défaut » ou cochez les modules souhaités.
          </p>
        )}
      </nav>

      {/* Footer utilisateur */}
      <div className="p-4 border-t flex-shrink-0" style={{ borderColor: 'var(--app-border)' }}>
        <div className="flex items-center gap-3">
          <div
            className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold shadow flex-shrink-0"
            style={{
              background: 'linear-gradient(135deg, var(--app-accent), var(--app-accent-hover))',
              color: '#ffffff',
            }}
          >
            {userEmail?.charAt(0).toUpperCase() || 'U'}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium truncate" style={{ color: '#ffffff' }}>
              {userEmail || 'Utilisateur'}
            </div>
            <div className="text-xs truncate" style={{ color: 'rgba(255,255,255,0.8)' }}>
              {roleName || role}
            </div>
          </div>
        </div>
        {onLogout && (
          <button
            onClick={onLogout}
            className="mt-3 w-full flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 text-white text-sm font-semibold py-2 rounded-lg transition-colors"
          >
            <LogOut className="w-4 h-4" /> Déconnexion
          </button>
        )}
      </div>
    </aside>
  );
}
