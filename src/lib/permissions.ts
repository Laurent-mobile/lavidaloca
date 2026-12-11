// src/lib/permissions.ts
// MODULES = métadonnées UI (libellé, icône, route, section).
// SEED_GRANTS = modèle d'initialisation : il n'est JAMAIS lu au runtime,
//   il sert au seed SQL et au bouton « Profil par défaut » (écriture en base).
// Les droits effectifs viennent exclusivement de role_permissions (voir usePermissions).

export type UserRole =
  | 'DIRECTOR' | 'RECEPTIONIST' | 'RESTAURANT_MANAGER'
  | 'SERVER' | 'CHEF' | 'BARTENDER' | 'CASHIER' | 'HOUSEKEEPING';

export type SectionId = 'PRINCIPAL' | 'HOTEL' | 'RESTAURANT' | 'ACHATS' | 'BANQUE' | 'ADMIN';

export interface Module {
  id: string;
  name: string;
  icon: string;
  path: string;
  section: SectionId;
}

export const SECTION_LABELS: Record<SectionId, string> = {
  PRINCIPAL: 'Principal', HOTEL: 'Hôtel', RESTAURANT: 'Restaurant',
  ACHATS: 'Achats & Maint.', BANQUE: 'Banque', ADMIN: 'Administration',
};

export const SECTION_ORDER: SectionId[] = ['PRINCIPAL', 'HOTEL', 'RESTAURANT', 'ACHATS', 'BANQUE', 'ADMIN'];

export const MODULES: Module[] = [
  { id: 'unified-dashboard', name: 'Tableau de bord', icon: 'LayoutDashboard', path: '/', section: 'PRINCIPAL' },

  { id: 'hotel-dashboard', name: 'Tableau de bord', icon: 'LayoutDashboard', path: '/hotel', section: 'HOTEL' },
  { id: 'rooms', name: 'Chambres', icon: 'Bed', path: '/hotel/chambres', section: 'HOTEL' },
  { id: 'reservations', name: 'Réservations', icon: 'Calendar', path: '/hotel/reservations', section: 'HOTEL' },
  { id: 'customers', name: 'Clients', icon: 'Users', path: '/hotel/clients', section: 'HOTEL' },
  { id: 'room-service', name: 'Room Service', icon: 'Utensils', path: '/hotel/room-service', section: 'HOTEL' },
  { id: 'hotel-cashier', name: 'Caisse Hôtel', icon: 'DollarSign', path: '/hotel/caisse', section: 'HOTEL' },
  { id: 'hotel-reports', name: 'Rapports', icon: 'BarChart3', path: '/hotel/rapports', section: 'HOTEL' },
  { id: 'night-audit', name: 'Audit de nuit', icon: 'Moon', path: '/hotel/audit', section: 'HOTEL' },

  { id: 'resto-dashboard', name: 'Tableau de bord', icon: 'LayoutDashboard', path: '/restaurant', section: 'RESTAURANT' },
  { id: 'floor-plan', name: 'Plan de salle', icon: 'Grid3X3', path: '/restaurant/salle', section: 'RESTAURANT' },
  { id: 'orders', name: 'Commandes', icon: 'ClipboardList', path: '/restaurant/commandes', section: 'RESTAURANT' },
  { id: 'kitchen', name: 'Cuisine / Bar', icon: 'ChefHat', path: '/restaurant/cuisine', section: 'RESTAURANT' },
  { id: 'resto-cashier', name: 'Caisse Resto', icon: 'DollarSign', path: '/restaurant/caisse', section: 'RESTAURANT' },
  { id: 'menu', name: 'Gestion du Menu', icon: 'BookOpen', path: '/restaurant/menu', section: 'RESTAURANT' },
  { id: 'stock', name: 'Stock / Inventaire', icon: 'Package', path: '/restaurant/stock', section: 'RESTAURANT' },
  { id: 'cash-history', name: 'Historique Caisses', icon: 'History', path: '/restaurant/historique-caisses', section: 'RESTAURANT' },
  { id: 'resto-reports', name: 'Rapports Resto', icon: 'BarChart3', path: '/restaurant/rapports', section: 'RESTAURANT' },
  { id: 'employees', name: 'Employés', icon: 'Users', path: '/restaurant/employes', section: 'RESTAURANT' },

  { id: 'maintenance', name: 'Maintenance', icon: 'Wrench', path: '/hotel/maintenance', section: 'ACHATS' },
  { id: 'suppliers', name: 'Fournisseurs', icon: 'Truck', path: '/restaurant/fournisseurs', section: 'ACHATS' },
  { id: 'supplier-orders', name: 'Commandes Fourn.', icon: 'ShoppingCart', path: '/restaurant/commandes-frs', section: 'ACHATS' },
  { id: 'expenses', name: 'Dépenses', icon: 'TrendingDown', path: '/restaurant/depenses', section: 'ACHATS' },
  { id: 'mini-cash', name: 'Mini Caisse', icon: 'Wallet', path: '/mini-caisse', section: 'ACHATS' },  // ✅ AJOUTÉ

  { id: 'banque-comptes', name: 'Comptes & Rapprochement', icon: 'Landmark', path: '/banque', section: 'BANQUE' },

  { id: 'settings', name: 'Paramètres', icon: 'Settings', path: '/parametres', section: 'ADMIN' },
  { id: 'users', name: 'Utilisateurs', icon: 'UserCog', path: '/utilisateurs', section: 'ADMIN' },
  { id: 'logs', name: 'Logs & Activité', icon: 'Activity', path: '/parametres?tab=logs', section: 'ADMIN' },
];

export interface PermissionDef { code: string; label: string; module: SectionId; path: string; }

export const PERMISSION_CATALOG: PermissionDef[] = MODULES.map(m => ({
  code: m.id, label: m.name, module: m.section, path: m.path,
}));

export const ALL_PERMISSION_CODES = MODULES.map(m => m.id);

/** ⚠️ MODÈLE D'INITIALISATION UNIQUEMENT — jamais utilisé pour décider d'un accès au runtime. */
export const SEED_GRANTS: Record<UserRole, string[]> = {
  DIRECTOR: ALL_PERMISSION_CODES,
  RECEPTIONIST: ['unified-dashboard','hotel-dashboard','rooms','reservations','customers','room-service','hotel-cashier','hotel-reports','night-audit','maintenance','banque-comptes'],
  RESTAURANT_MANAGER: ['unified-dashboard','hotel-dashboard','resto-dashboard','floor-plan','orders','kitchen','resto-cashier','menu','stock','cash-history','resto-reports','employees','suppliers','supplier-orders','expenses','mini-cash','banque-comptes'],  // ✅ AJOUTÉ
  SERVER: ['unified-dashboard','room-service','floor-plan','orders'],
  CHEF: ['unified-dashboard','kitchen','menu'],
  BARTENDER: ['unified-dashboard','kitchen'],
  CASHIER: ['unified-dashboard','hotel-cashier','floor-plan','orders','resto-cashier','cash-history','expenses','mini-cash','banque-comptes'],  // ✅ AJOUTÉ
  HOUSEKEEPING: ['unified-dashboard','rooms','maintenance'],
};

/** Alias de compatibilité (RolesManager). */
export const DEFAULT_PERMISSIONS_BY_ROLE = SEED_GRANTS;

export const ROLE_LABELS: Record<UserRole, string> = {
  DIRECTOR: 'Directeur', RECEPTIONIST: 'Réceptionniste', RESTAURANT_MANAGER: 'Responsable Restaurant',
  SERVER: 'Serveur', CHEF: 'Cuisine / Chef', BARTENDER: 'Barman', CASHIER: 'Caissier', HOUSEKEEPING: 'Entretien',
};

const ROLE_ALIASES: Record<string, UserRole> = {
  DIRECTOR: 'DIRECTOR', DIRECTEUR: 'DIRECTOR', ADMIN: 'DIRECTOR', ADMINISTRATOR: 'DIRECTOR', ADMINISTRATEUR: 'DIRECTOR',
  RECEPTIONIST: 'RECEPTIONIST', RECEPTIONISTE: 'RECEPTIONIST', RECEPTION: 'RECEPTIONIST', RECEPTIONNISTE: 'RECEPTIONIST',
  RESTAURANT_MANAGER: 'RESTAURANT_MANAGER', MANAGER: 'RESTAURANT_MANAGER', RESTO_MANAGER: 'RESTAURANT_MANAGER', STOCK_MANAGER: 'RESTAURANT_MANAGER',
  SERVER: 'SERVER', SERVEUR: 'SERVER',
  CHEF: 'CHEF', CUISINIER: 'CHEF',
  BARTENDER: 'BARTENDER', BARMAN: 'BARTENDER', BAR: 'BARTENDER',
  CASHIER: 'CASHIER', CAISSIER: 'CASHIER', CAISSIERE: 'CASHIER', RESTAURANT_CASHIER: 'CASHIER',
  HOUSEKEEPING: 'HOUSEKEEPING', FEMME_DE_CHAMBRE: 'HOUSEKEEPING',
};

export function normalizeRole(role?: string | null): UserRole | null {
  return ROLE_ALIASES[String(role || '').trim().toUpperCase()] ?? null;
}

/** Modèle de seed pour un rôle (bouton « Profil par défaut » → écrit en base). */
export function defaultsForRole(role?: string | null): string[] {
  const r = normalizeRole(role);
  return r ? SEED_GRANTS[r] : ['unified-dashboard'];
}

const LEGACY_ALIASES: Record<string, string> = {
  'principal.dashboard': 'unified-dashboard',
  'hotel.dashboard': 'hotel-dashboard', '/hotel/dashboard': 'hotel-dashboard',
  'hotel.chambres': 'rooms', '/hotel/chambres': 'rooms',
  'hotel.reservations': 'reservations', '/hotel/reservations': 'reservations',
  'hotel.clients': 'customers', '/hotel/clients': 'customers',
  'hotel.roomservice': 'room-service', '/hotel/room-service': 'room-service',
  'hotel.caisse': 'hotel-cashier', '/hotel/caisse': 'hotel-cashier',
  'hotel.rapports': 'hotel-reports', '/hotel/rapports': 'hotel-reports',
  'hotel.audit': 'night-audit', '/hotel/audit': 'night-audit',
  'restaurant.dashboard': 'resto-dashboard', '/restaurant/dashboard': 'resto-dashboard',
  'restaurant.salle': 'floor-plan', '/restaurant/salle': 'floor-plan',
  'restaurant.commandes': 'orders', '/restaurant/commandes': 'orders',
  'restaurant.cuisine': 'kitchen', '/restaurant/cuisine': 'kitchen',
  'restaurant.caisse': 'resto-cashier', '/restaurant/caisse': 'resto-cashier',
  'restaurant.menu': 'menu', '/restaurant/menu': 'menu',
  'restaurant.stock': 'stock', '/restaurant/stock': 'stock',
  'restaurant.histcaisses': 'cash-history', '/restaurant/historique-caisse': 'cash-history', '/restaurant/historique-caisses': 'cash-history',
  'restaurant.rapports': 'resto-reports', '/restaurant/rapports': 'resto-reports',
  'restaurant.employes': 'employees', '/restaurant/employes': 'employees',
  'personnel': 'employees',
  'achats.commandes-frs': 'supplier-orders', '/restaurant/commandes-frs': 'supplier-orders',
  '/restaurant/fournisseurs': 'suppliers',
  'depenses': 'expenses', '/restaurant/depenses': 'expenses',
  'mini-caisse': 'mini-cash', '/mini-caisse': 'mini-cash', 
  '/hotel/maintenance': 'maintenance', '/maintenance': 'maintenance',
  'banque': 'banque-comptes', '/banque': 'banque-comptes',
  'parametres': 'settings', '/parametres': 'settings', '/restaurant/admin': 'settings',
  'roles.manage': 'users', '/roles': 'users', '/utilisateurs': 'users',
  'logs': 'logs', '/logs': 'logs', '/parametres/logs': 'logs',
};

const BY_PATH = new Map(MODULES.map(m => [m.path, m.id]));
const BY_ID = new Set(MODULES.map(m => m.id));

export function resolvePermissionCode(raw?: string | null): string | null {
  const code = String(raw || '').trim();
  if (!code) return null;
  if (BY_ID.has(code)) return code;
  if (LEGACY_ALIASES[code]) return LEGACY_ALIASES[code];
  if (BY_PATH.has(code)) return BY_PATH.get(code)!;
  const normalized = code.replace(/\/+$/, '') || '/';
  return BY_PATH.get(normalized) ?? null;
}

/** Navigation finale : uniquement les modules accordés (Set issu de la base). */
export function getSectionsForPermissions(perms: Set<string>): { section: SectionId; label: string; modules: Module[] }[] {
  return SECTION_ORDER
    .map(section => ({
      section,
      label: SECTION_LABELS[section],
      modules: MODULES.filter(m => m.section === section && perms.has(m.id)),
    }))
    .filter(g => g.modules.length > 0);
}

/* ------------------------------------------------------------------ */
/* ⛔ DÉPRÉCIÉ — filtres par rôle codés en dur. Conservés uniquement    */
/*    pour compatibilité de build ; ne plus utiliser au runtime.       */
/* ------------------------------------------------------------------ */
/** @deprecated Utilisez usePermissions() + getSectionsForPermissions() */
export function getModulesForRole(role?: string | null): Module[] {
  console.warn('[permissions] getModulesForRole est déprécié : utilisez usePermissions().');
  const r = normalizeRole(role);
  const codes = new Set(r ? SEED_GRANTS[r] : ['unified-dashboard']);
  return MODULES.filter(m => codes.has(m.id));
}
/** @deprecated Utilisez usePermissions().has() */
export function hasAccess(role: string | null | undefined, moduleId: string): boolean {
  console.warn('[permissions] hasAccess est déprécié : utilisez usePermissions().has().');
  const r = normalizeRole(role);
  return r ? SEED_GRANTS[r].includes(moduleId) : moduleId === 'unified-dashboard';
}
/** @deprecated Utilisez usePermissions() + getSectionsForPermissions() */
export function getModulesBySection(role?: string | null): Record<SectionId, Module[]> {
  console.warn('[permissions] getModulesBySection est déprécié : utilisez usePermissions().');
  const modules = getModulesForRole(role);
  return SECTION_ORDER.reduce((acc, s) => {
    acc[s] = modules.filter(m => m.section === s);
    return acc;
  }, {} as Record<SectionId, Module[]>);
}
