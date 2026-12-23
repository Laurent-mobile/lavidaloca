'use client';

import { useState, useEffect, useMemo } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  ClipboardList, Search, Eye, X, Clock, ChefHat,
  CheckCircle, Truck, DollarSign, Users, AlertCircle,
  TrendingUp, Calendar, Printer, FileDown, Ban, Plus, Minus,
  ShoppingCart, Wine, LayoutGrid, List, Bed, Edit, Send, CreditCard, Box,
  Crown, Star, User as UserIcon
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

type OrderType = 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY' | 'ROOM_SERVICE';
type CustomerType = 'ORDINAIRE' | 'VIP' | 'BOSS';

interface MenuItem {
  id: string; name: string; category: string; price: number;
  stock: number; stockManaged: boolean; destination?: string;
  sale_type?: 'bottle' | 'consumption' | 'unlimited';
}
interface CartItem extends MenuItem {
  quantity: number; orderItemId?: string; menuItemId?: string;
}
interface OrderItem {
  id: string; item_name: string; quantity: number; unit_price: number;
  total_price: number; status: string; destination?: string; menu_item_id?: string;
}
interface RestaurantOrder {
  id: string; order_number: string; table_id: string | null; room_id: string | null;
  room_number?: string; order_type?: OrderType; status: string; total_amount: number;
  created_at: string; paid_at?: string; cancellation_reason?: string; cancelled_at?: string;
  server_id?: string;
  customer_type?: CustomerType;
  restaurant_tables?: { number: string } | null;
  rooms?: { number: string } | null;
  restaurant_employees?: { first_name: string; last_name: string } | null;
  restaurant_order_items?: OrderItem[];
  stay_id?: string;
}
interface RestaurantTable { id: string; number: string; capacity: number; status: string; }
interface Room { id: string; number: string; floor?: number; status: string; }
interface Employee { id: string; first_name: string; last_name: string; role: string; }

const getDestination = (item: { name?: string; category?: string; destination?: string }): string => {
  if (item.destination) return item.destination;
  const barCategories = ['Boissons', 'Cocktails', 'Vins', 'Bières', 'Softs', 'Cafés', 'Jus'];
  const name = (item.name || '').toLowerCase();
  const category = (item.category || '').toLowerCase();
  if (barCategories.some(cat => category.includes(cat.toLowerCase())) ||
    name.includes('jus') || name.includes('eau') || name.includes('coca') ||
    name.includes('mojito') || name.includes('bière') || name.includes('vin') ||
    name.includes('sobra') || name.includes('bissap')) return 'BAR';
  return 'KITCHEN';
};

const WHISKY_KEYWORDS = ['whisky','jack daniel','hennessy','vodka','martini','ricard','maud','baileys','red label','black label','gold label','double black label'];
const isWhiskyName = (name: string) => {
  const n = (name || '').toLowerCase();
  const exclusions = ['coca','fanta','sprite','beaufort','castel','despe','heineken','guinness','sobra','xxl','malta','tonic','energy','red bull','schweppes','ira','world cola','mojito','bissap','jus','eau','café','thé'];
  if (exclusions.some(ex => n.includes(ex))) return false;
  return WHISKY_KEYWORDS.some(k => n.includes(k));
};
const applyWhiskyRule = (items: any[], sucreMenuId: string | null): any[] => {
  const whiskyItems = items.filter(i => isWhiskyName(i.item_name || i.name));
  const totalWhiskyQty = whiskyItems.reduce((sum, i) => sum + Number(i.quantity || 0), 0);
  const withoutSucre = items.filter(i => !(i.item_name || i.name || '').toLowerCase().includes('sucre'));
  if (totalWhiskyQty === 0) return withoutSucre;
  return [...withoutSucre, {
    item_name: '🎁 Sucreries offertes', name: '🎁 Sucreries offertes',
    quantity: totalWhiskyQty * 4, unit_price: 0, price: 0, total_price: 0,
    destination: 'BAR', is_free: true, id: sucreMenuId || 'sucre-offert', menuItemId: sucreMenuId || null,
  }];
};

// ==================== CONFIG TYPES CLIENT ====================
const CUSTOMER_TYPE_CONFIG: Record<CustomerType, {
  label: string;
  short: string;
  icon: any;
  badge: string;
  cardBorder: string;
  description: string;
}> = {
  ORDINAIRE: {
    label: 'Client ordinaire',
    short: 'ORDINAIRE',
    icon: UserIcon,
    badge: 'bg-slate-100 text-slate-800 border-slate-300',
    cardBorder: '',
    description: 'Client standard — paiement immédiat via la caisse.',
  },
  VIP: {
    label: 'Client VIP',
    short: 'VIP',
    icon: Star,
    badge: 'bg-purple-100 text-purple-800 border-purple-300',
    cardBorder: 'border-purple-300',
    description: 'Gros client — traitement prioritaire.',
  },
  BOSS: {
    label: 'BOSS (Propriétaire)',
    short: 'BOSS',
    icon: Crown,
    badge: 'bg-red-100 text-red-800 border-red-300',
    cardBorder: 'border-red-400',
    description: 'Propriétaire — peut consommer et payer plus tard (crédit patron).',
  },
};

export default function CommandesPage() {
  const supabase = createClient();
  const [siteId, setSiteId] = useState<string>('');
  const [orders, setOrders] = useState<RestaurantOrder[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [customerTypeFilter, setCustomerTypeFilter] = useState<'ALL' | CustomerType>('ALL');
  const [search, setSearch] = useState('');
  const [itemSearch, setItemSearch] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<RestaurantOrder | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);
  const [activeTab, setActiveTab] = useState<'new' | 'list'>('list');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [orderType, setOrderType] = useState<OrderType>('DINE_IN');
  const [customerType, setCustomerType] = useState<CustomerType>('ORDINAIRE');
  const [selectedTableId, setSelectedTableId] = useState('');
  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [selectedServerId, setSelectedServerId] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [activeCategory, setActiveCategory] = useState('ALL');
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [originalItems, setOriginalItems] = useState<OrderItem[]>([]);
  const [showSupplementsModal, setShowSupplementsModal] = useState(false);
  const [selectedPizza, setSelectedPizza] = useState<MenuItem | null>(null);
  const [selectedSupplements, setSelectedSupplements] = useState<MenuItem[]>([]);
  const [supplements, setSupplements] = useState<MenuItem[]>([]);
  const [occupiedRooms, setOccupiedRooms] = useState<any[]>([]);
  const [hotelInfo, setHotelInfo] = useState<any>(null);
  const [mainTab, setMainTab] = useState<'active' | 'history'>('active');
  const [sucreMenuId, setSucreMenuId] = useState<string | null>(null);

  useEffect(() => {
    const init = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: profile } = await supabase.from('profiles').select('site_id').eq('id', user.id).maybeSingle();
        if (profile) setSiteId(profile.site_id || '');
      }
    };
    init();
  }, []);

  useEffect(() => {
    if (siteId) {
      Promise.all([loadOrders(), loadTables(), loadRooms(), loadMenu(), loadEmployees(), loadSupplements(), loadOccupiedRooms(), loadHotelInfo()])
        .catch(err => console.error('Erreur chargement initial:', err));
    }
  }, [siteId, editingOrderId]);

  useEffect(() => {
    const handlePaymentCompleted = () => { loadOrders(); };
    window.addEventListener('payment-completed', handlePaymentCompleted);
    return () => window.removeEventListener('payment-completed', handlePaymentCompleted);
  }, []);

  const loadEmployees = async () => {
    try {
      const { data } = await supabase.from('restaurant_employees').select('id, first_name, last_name, role').eq('site_id', siteId).eq('is_active', true).order('first_name', { ascending: true });
      setEmployees(data || []);
    } catch { setEmployees([]); }
  };

  const loadOccupiedRooms = async () => {
    try {
      const { data, error } = await supabase.from('rooms')
        .select(`id, number, stays!inner(id, folio_balance, customers(first_name, last_name))`)
        .eq('site_id', siteId).eq('status', 'OCCUPIED').eq('stays.status', 'IN_HOUSE').order('number', { ascending: true });
      if (error) { setOccupiedRooms([]); return; }
      setOccupiedRooms((data || []).map((room: any) => ({
        id: room.id, number: room.number, stay_id: room.stays?.[0]?.id,
        folio_balance: room.stays?.[0]?.folio_balance || 0,
        guest_name: room.stays?.[0]?.customers ? `${room.stays[0].customers.first_name || ''} ${room.stays[0].customers.last_name || ''}`.trim() : 'Client inconnu'
      })));
    } catch { setOccupiedRooms([]); }
  };

  const loadHotelInfo = async () => {
    try {
      const { data } = await supabase.from('sites').select('name, phone, email, address').eq('id', siteId).maybeSingle();
      if (data) setHotelInfo(data);
    } catch {}
  };

  const loadOrders = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.from('restaurant_orders').select(`
          *, restaurant_tables(number), rooms(number),
          restaurant_employees!restaurant_orders_server_id_fkey(first_name, last_name),
          restaurant_order_items(id, item_name, quantity, unit_price, total_price, status, destination, menu_item_id)
        `).eq('site_id', siteId).order('created_at', { ascending: false });
      if (error) {
        const { data: fallbackData } = await supabase.from('restaurant_orders').select(`
            *, restaurant_tables(number),
            restaurant_employees!restaurant_orders_server_id_fkey(first_name, last_name),
            restaurant_order_items(id, item_name, quantity, unit_price, total_price, status, destination, menu_item_id)
          `).eq('site_id', siteId).order('created_at', { ascending: false });
        setOrders((fallbackData || []).map((o: any) => ({ ...o, customer_type: o.customer_type || 'ORDINAIRE' }))); return;
      }
      setOrders((data || []).map((o: any) => ({ ...o, customer_type: o.customer_type || 'ORDINAIRE' })));
    } catch (error: any) { console.error('❌ Erreur chargement commandes:', error.message); }
    finally { setLoading(false); }
  };

  const loadTables = async () => {
    try {
      let query = supabase.from('restaurant_tables').select('id, number, capacity, status').eq('site_id', siteId).order('number', { ascending: true });
      if (!editingOrderId) query = query.eq('status', 'AVAILABLE');
      const { data } = await query;
      setTables(data || []);
    } catch {}
  };

  const loadRooms = async () => {
    try {
      const { data } = await supabase.from('rooms').select('id, number, floor, status').eq('site_id', siteId).order('number', { ascending: true });
      setRooms(data || []);
    } catch { setRooms([]); }
  };

  const loadMenu = async () => {
    try {
      const [menuRes, recipesRes, stockRes] = await Promise.all([
        supabase.from('restaurant_items').select(`id, name, restaurant_categories(name), price, destination, is_available, sale_type, servings_per_bottle, current_servings`).eq('site_id', siteId).eq('is_available', true).order('name'),
        supabase.from('item_recipes').select('menu_item_id, stock_item_id, quantity').eq('site_id', siteId),
        supabase.from('stock_items').select('id, name, current_stock, unit').eq('site_id', siteId)
      ]);
      const menuData = menuRes.data || [];
      if (menuData.length === 0) { setMenuItems([]); return; }
      const stockMap = new Map();
      (stockRes.data || []).forEach(stock => stockMap.set(stock.id, { current_stock: Number(stock.current_stock) || 0, unit: stock.unit }));
      const menuItemsWithStock = menuData.map(menuItem => {
        // ✅ Article à stock illimité → toujours disponible
  if ((menuItem as any).sale_type === 'unlimited') {
    return {
      id: menuItem.id,
      name: menuItem.name,
      category: (menuItem as any).restaurant_categories?.name || 'Autres',
      price: menuItem.price,
      destination: menuItem.destination || undefined,
      stock: 999999,
      stockManaged: false,
      sale_type: 'unlimited' as const,
    };
  }
        const itemRecipes = (recipesRes.data || []).filter(r => r.menu_item_id === menuItem.id);
        if (itemRecipes.length === 0) return { id: menuItem.id, name: menuItem.name, category: (menuItem as any).restaurant_categories?.name || 'Autres', price: menuItem.price, destination: menuItem.destination || undefined, stock: 0, stockManaged: true };
        if (menuItem.sale_type === 'consumption') {
          const servingsLeft = Number(menuItem.current_servings) || 0;
          let physicalBottlesAvailable = Infinity;
          for (const recipe of itemRecipes) {
            const stockInfo = stockMap.get(recipe.stock_item_id);
            if (!stockInfo) { physicalBottlesAvailable = 0; break; }
            const requiredPerBottle = Number(recipe.quantity) || 1;
            const bottlesFromThisStock = Math.floor(Number(stockInfo.current_stock) / requiredPerBottle);
            if (bottlesFromThisStock < physicalBottlesAvailable) physicalBottlesAvailable = bottlesFromThisStock;
          }
          return { id: menuItem.id, name: menuItem.name, category: (menuItem as any).restaurant_categories?.name || 'Autres', price: menuItem.price, destination: menuItem.destination || undefined, stock: Math.max(0, servingsLeft + (physicalBottlesAvailable * (Number(menuItem.servings_per_bottle) || 1))), stockManaged: true };
        }
        let maxPossibleStock = Infinity; let hasValidStock = true;
        for (const recipe of itemRecipes) {
          const stockInfo = stockMap.get(recipe.stock_item_id);
          if (!stockInfo) { hasValidStock = false; break; }
          const possibleWithThisIngredient = Math.floor(Number(stockInfo.current_stock) / (Number(recipe.quantity) || 1));
          if (possibleWithThisIngredient < maxPossibleStock) maxPossibleStock = possibleWithThisIngredient;
        }
        return { id: menuItem.id, name: menuItem.name, category: (menuItem as any).restaurant_categories?.name || 'Autres', price: menuItem.price, destination: menuItem.destination || undefined, stock: hasValidStock ? Math.max(0, maxPossibleStock) : 0, stockManaged: true };
      });
      setMenuItems(menuItemsWithStock);
      const sucreItem = menuData.find((m: any) => m.name.toLowerCase().includes('sucre'));
      setSucreMenuId(sucreItem?.id || null);
    } catch (error) { console.error('Erreur chargement menu:', error); }
  };

  const loadSupplements = async () => {
    try {
      const { data } = await supabase.from('restaurant_items')
        .select('id, name, category:restaurant_categories(name), price, destination')
        .eq('site_id', siteId).eq('is_available', true).eq('restaurant_categories.name', 'SUPPLÉMENTS');
      if (data && data.length > 0) {
        setSupplements(data.map(item => ({ id: item.id, name: item.name, category: (item as any).category?.name || 'Suppléments', price: item.price, destination: 'KITCHEN', stock: Infinity, stockManaged: false })));
      }
    } catch (error) { console.error('Erreur chargement suppléments:', error); }
  };

  const toggleSupplement = (supplement: MenuItem) => {
    setSelectedSupplements(prev => prev.find(s => s.id === supplement.id) ? prev.filter(s => s.id !== supplement.id) : [...prev, supplement]);
  };

  const confirmPizzaWithSupplements = () => {
    if (!selectedPizza) return;
    addToCart(selectedPizza);
    selectedSupplements.forEach(sup => addToCart(sup));
    setShowSupplementsModal(false); setSelectedPizza(null); setSelectedSupplements([]);
  };

  const getStatusConfig = (status: string, currentOrderType?: OrderType, currentCustomerType?: CustomerType) => {
    switch (status) {
      case 'DRAFT':
        if (currentOrderType === 'ROOM_SERVICE') return { label: 'Brouillon (Folio)', badgeColor: 'bg-amber-100 text-amber-800 border-amber-200', cardBg: 'bg-amber-50', cardBorder: 'border-amber-300', icon: Clock, nextStatus: 'SENT' };
        return { label: 'Brouillon', badgeColor: 'bg-slate-100 text-slate-800 border-slate-200', cardBg: 'bg-slate-50', cardBorder: 'border-slate-300', icon: ClipboardList, nextStatus: 'SENT' };
      case 'ROOM_CHARGE': return { label: 'Imputé au folio', badgeColor: 'bg-purple-100 text-purple-800 border-purple-200', cardBg: 'bg-purple-50', cardBorder: 'border-purple-300', icon: Bed, nextStatus: null };
      case 'SENT': return { label: 'Envoyée', badgeColor: 'bg-blue-100 text-blue-800 border-blue-200', cardBg: 'bg-blue-50', cardBorder: 'border-blue-300', icon: Truck, nextStatus: 'PREPARING' };
      case 'PREPARING': return { label: 'En prép.', badgeColor: 'bg-amber-100 text-amber-800 border-amber-200', cardBg: 'bg-amber-50', cardBorder: 'border-amber-300', icon: ChefHat, nextStatus: 'READY' };
      case 'READY': return { label: 'Prête', badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-200', cardBg: 'bg-emerald-50', cardBorder: 'border-emerald-300', icon: CheckCircle, nextStatus: 'SERVED' };
      case 'SERVED':
        if (currentCustomerType === 'BOSS') return { label: 'Servie (Crédit BOSS)', badgeColor: 'bg-red-100 text-red-800 border-red-300', cardBg: 'bg-red-50', cardBorder: 'border-red-300', icon: Crown, nextStatus: null };
        return { label: 'Servie', badgeColor: 'bg-purple-100 text-purple-800 border-purple-200', cardBg: 'bg-purple-50', cardBorder: 'border-purple-300', icon: Users, nextStatus: null };
      case 'PAID': return { label: 'Payée', badgeColor: 'bg-green-100 text-green-800 border-green-200', cardBg: 'bg-green-50', cardBorder: 'border-green-300', icon: DollarSign, nextStatus: null };
      case 'CANCELLED': return { label: 'Annulée', badgeColor: 'bg-red-100 text-red-800 border-red-200', cardBg: 'bg-red-50', cardBorder: 'border-red-300', icon: Ban, nextStatus: null };
      default: return { label: status, badgeColor: 'bg-slate-100 text-slate-800 border-slate-200', cardBg: 'bg-slate-50', cardBorder: 'border-slate-300', icon: ClipboardList, nextStatus: null };
    }
  };

  const getOrderTypeLabel = (type?: OrderType) => {
    const t = type || 'DINE_IN';
    switch (t) { case 'DINE_IN': return 'Sur place'; case 'TAKEAWAY': return 'À emporter'; case 'DELIVERY': return 'Livraison'; case 'ROOM_SERVICE': return 'Chambre'; default: return 'Sur place'; }
  };
  const getOrderTypeIcon = (type?: OrderType) => {
    const t = type || 'DINE_IN';
    switch (t) { case 'DINE_IN': return '🍽️'; case 'TAKEAWAY': return '🥡'; case 'DELIVERY': return '🚚'; case 'ROOM_SERVICE': return '🛎️'; default: return '🍽️'; }
  };

  const handleStatusChange = async (orderId: string, newStatus: string) => {
    if (newStatus === 'PAID') { alert('⚠️ Impossible de passer une commande en statut "Payée" directement ici.\n\nVeuillez utiliser le module "Caisse".'); return; }
    if (!confirm(`Changer le statut vers "${getStatusConfig(newStatus).label}" ?`)) return;
    setIsUpdating(true);
    try {
      const updateData: any = { status: newStatus };
      if (newStatus === 'SENT') updateData.sent_at = new Date().toISOString();
      if (['PAID', 'CANCELLED'].includes(newStatus)) updateData.completed_at = new Date().toISOString();
      await supabase.from('restaurant_orders').update(updateData).eq('id', orderId);
      loadOrders();
      if (selectedOrder?.id === orderId) setSelectedOrder({ ...selectedOrder, status: newStatus });
    } catch { alert('Erreur lors du changement de statut.'); }
    finally { setIsUpdating(false); }
  };

  const openCancelModal = (order: RestaurantOrder) => { setSelectedOrder(order); setCancelReason(''); setIsCancelModalOpen(true); };

  const handleCancelOrder = async () => {
    if (!selectedOrder || !cancelReason.trim()) { alert('Veuillez saisir un motif d\'annulation.'); return; }
    setIsCancelling(true);
    try {
      const updateData: any = { status: 'CANCELLED', cancellation_reason: cancelReason, cancelled_at: new Date().toISOString(), completed_at: new Date().toISOString() };
      if (selectedOrder.table_id) await supabase.from('restaurant_tables').update({ status: 'AVAILABLE' }).eq('id', selectedOrder.table_id);
      await supabase.from('restaurant_orders').update(updateData).eq('id', selectedOrder.id);
      setIsCancelModalOpen(false); setCancelReason(''); setSelectedOrder(null);
      loadOrders(); loadTables();
      alert('✅ Commande annulée.');
    } catch { alert('Erreur lors de l\'annulation.'); }
    finally { setIsCancelling(false); }
  };

  const addToCart = (item: MenuItem) => {
    const fresh = menuItems.find(m => m.id === (item as any).menuItemId || m.id === item.id || m.name.toLowerCase() === item.name.toLowerCase()) || item;
    if (fresh.stock <= 0) { alert(`⚠️ Indisponible : ${fresh.name}`); return; }
    setCart(prev => {
      const existingIndex = prev.findIndex(i => {
        if (item.id && i.menuItemId && i.menuItemId === item.id) return true;
        if (item.id && i.id === item.id) return true;
        return i.name.toLowerCase() === item.name.toLowerCase();
      });
      const currentQty = existingIndex >= 0 ? prev[existingIndex].quantity : 0;
      if (currentQty + 1 > fresh.stock) { alert(`⚠️ Stock insuffisant pour : ${fresh.name}`); return prev; }
      if (existingIndex >= 0) {
        const newCart = [...prev];
        newCart[existingIndex] = { ...newCart[existingIndex], quantity: newCart[existingIndex].quantity + 1 };
        return newCart;
      }
      return [...prev, { ...item, quantity: 1, menuItemId: item.id }];
    });
  };

  const removeFromCart = (itemId: string) => {
    setCart(prev => {
      const existing = prev.find(i => i.id === itemId || i.orderItemId === itemId || i.menuItemId === itemId);
      if (!existing) return prev;
      if (existing.quantity > 1) {
        return prev.map(i => (i.id === existing.id && i.orderItemId === existing.orderItemId)
          ? { ...i, quantity: i.quantity - 1 } : i);
      }
      return prev.filter(i => !(i.id === existing.id && i.orderItemId === existing.orderItemId));
    });
  };

  const totalAmount = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  const categories = ['ALL', ...Array.from(new Set(menuItems.map(i => i.category)))];
  const cartWithRule = useMemo(() => applyWhiskyRule(cart, sucreMenuId), [cart, sucreMenuId]);
  const totalAmountWithRule = useMemo(() => cartWithRule.reduce((sum, item) => sum + (Number(item.price ?? item.unit_price ?? 0) * Number(item.quantity || 0)), 0), [cartWithRule]);
  const filteredItems = useMemo(() => {
    let items = activeCategory === 'ALL' ? menuItems : menuItems.filter(i => i.category === activeCategory);
    if (itemSearch.trim()) {
      const lowerSearch = itemSearch.toLowerCase();
      items = items.filter(i => i.name.toLowerCase().includes(lowerSearch) || i.category.toLowerCase().includes(lowerSearch));
    }
    return items;
  }, [menuItems, activeCategory, itemSearch]);

  const openEditOrder = (order: RestaurantOrder) => {
    if (['PAID', 'CANCELLED'].includes(order.status)) { alert('Impossible de modifier une commande payée ou annulée.'); return; }
    setEditingOrderId(order.id);
    setOrderType((order.order_type as OrderType) || 'DINE_IN');
    setCustomerType((order.customer_type as CustomerType) || 'ORDINAIRE');
    setSelectedTableId(order.table_id || '');
    setSelectedRoomId(order.room_id || '');
    setSelectedServerId(order.server_id || '');
    const cartItems = order.restaurant_order_items?.map(item => ({
      orderItemId: item.id, menuItemId: (item as any).menu_item_id || '', id: item.id,
      name: item.item_name, category: '', price: item.unit_price, quantity: item.quantity,
      destination: item.destination, stock: Infinity, stockManaged: false
    })) || [];
    setCart(cartItems);
    setOriginalItems(order.restaurant_order_items || []);
    setActiveTab('new'); setItemSearch('');
  };

  // ✅ Suppression robuste des articles retirés (centralisée)
  const deleteRemovedItems = async (removedItems: OrderItem[]) => {
    if (removedItems.length === 0) return;
    const idsToDelete = removedItems.map(r => r.id);
    const { error: deleteError, count } = await supabase
      .from('restaurant_order_items')
      .delete({ count: 'exact' })
      .in('id', idsToDelete);
    if (deleteError) throw new Error(`Suppression échouée: ${deleteError.message}`);
    if (!count || count === 0) {
      console.warn('⚠️ DELETE a affecté 0 ligne — vérifiez les policies RLS.');
    }
  };

  const handleCommander = async () => {
    if (cart.length === 0) { alert('Ajoutez au moins un article.'); return; }
    if (orderType === 'DINE_IN' && !selectedTableId) { alert('Sélectionnez une table.'); return; }
    if (orderType === 'ROOM_SERVICE' && !selectedRoomId) { alert('Sélectionnez une chambre.'); return; }
    if (!selectedServerId) { alert('Sélectionnez un serveur.'); return; }

    setIsSubmittingOrder(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();

      if (editingOrderId) {
        const newItems: CartItem[] = [];
        const updatedItems: CartItem[] = [];
        cart.forEach(cartItem => {
          const original = originalItems.find(orig =>
            orig.id === cartItem.orderItemId ||
            ((orig as any).menu_item_id === cartItem.menuItemId && cartItem.menuItemId)
          );
          if (!original) newItems.push(cartItem);
          else if (original.quantity !== cartItem.quantity || original.unit_price !== cartItem.price) updatedItems.push(cartItem);
        });

        const cartOrderItemIds = new Set(cart.map(c => c.orderItemId).filter(Boolean));
        const removedItems = originalItems.filter(orig => !cartOrderItemIds.has(orig.id));
        await deleteRemovedItems(removedItems);

        if (newItems.length > 0) {
          const itemsToInsert = applyWhiskyRule(newItems.map(item => ({
            item_name: item.name, name: item.name, quantity: item.quantity,
            unit_price: item.price, total_price: item.quantity * item.price,
            destination: getDestination(item), id: item.id, menuItemId: item.menuItemId,
          })), sucreMenuId);
          const { error: itemsError } = await supabase.from('restaurant_order_items').insert(
            itemsToInsert.map(item => ({
              order_id: editingOrderId,
              menu_item_id: item.menuItemId && !String(item.menuItemId).startsWith('sucre') ? item.menuItemId : null,
              item_name: item.item_name || item.name, quantity: item.quantity,
              unit_price: item.unit_price, total_price: item.total_price, status: 'PENDING',
              destination: item.destination || getDestination({ name: item.item_name || item.name }),
            }))
          );
          if (itemsError) throw itemsError;
        }

        for (const item of updatedItems) {
          await supabase.from('restaurant_order_items').update({ quantity: item.quantity, total_price: item.quantity * item.price }).eq('id', item.orderItemId);
        }

        const newTotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
        await supabase.from('restaurant_orders').update({
          total_amount: newTotal,
          status: 'SENT',
          customer_type: customerType,
        }).eq('id', editingOrderId);

        const kitchenItemsToPrint = [...newItems.filter(i => getDestination(i) === 'KITCHEN'), ...updatedItems.filter(i => getDestination(i) === 'KITCHEN')];
        const barItemsToPrint = [...newItems.filter(i => getDestination(i) === 'BAR'), ...updatedItems.filter(i => getDestination(i) === 'BAR')];

        if (kitchenItemsToPrint.length > 0 || barItemsToPrint.length > 0) {
          const tempOrder: RestaurantOrder = {
            id: editingOrderId, order_number: orders.find(o => o.id === editingOrderId)?.order_number || '',
            table_id: selectedTableId || null, room_id: selectedRoomId || null, order_type: orderType,
            customer_type: customerType,
            status: 'SENT', total_amount: newTotal, created_at: new Date().toISOString(),
            restaurant_tables: tables.find(t => t.id === selectedTableId) ? { number: tables.find(t => t.id === selectedTableId)!.number } : null,
            rooms: rooms.find(r => r.id === selectedRoomId) ? { number: rooms.find(r => r.id === selectedRoomId)!.number } : null,
            restaurant_order_items: [
              ...kitchenItemsToPrint.map(item => ({ id: item.orderItemId || item.id, item_name: item.name, quantity: item.quantity, unit_price: item.price, total_price: item.quantity * item.price, status: 'PENDING', destination: getDestination(item) })),
              ...barItemsToPrint.map(item => ({ id: item.orderItemId || item.id, item_name: item.name, quantity: item.quantity, unit_price: item.price, total_price: item.quantity * item.price, status: 'PENDING', destination: getDestination(item) }))
            ]
          };
          if (kitchenItemsToPrint.length > 0) setTimeout(() => handlePrintKitchenBond(tempOrder), 0);
          if (barItemsToPrint.length > 0) setTimeout(() => handlePrintBarBond(tempOrder), 300);
          alert('✅ Commande mise à jour et bons imprimés !');
        } else {
          alert('✅ Commande mise à jour avec succès !');
        }
      } else {
        const orderNumber = `CMD-${Date.now().toString().slice(-6)}`;
        const orderData: any = {
          site_id: siteId, order_type: orderType, order_number: orderNumber,
          customer_type: customerType,
          status: orderType === 'ROOM_SERVICE' ? 'DRAFT' : 'SENT',
          total_amount: totalAmount, subtotal: totalAmount, tax_amount: 0, discount_amount: 0,
          created_by: user?.id, server_id: selectedServerId,
          sent_at: orderType === 'ROOM_SERVICE' ? null : new Date().toISOString(),
        };
        if (orderType === 'DINE_IN') orderData.table_id = selectedTableId;
        if (orderType === 'ROOM_SERVICE') { orderData.room_id = selectedRoomId; const room = rooms.find(r => r.id === selectedRoomId); if (room) orderData.room_number = room.number; }
        const { data: order, error: orderError } = await supabase.from('restaurant_orders').insert(orderData).select('id').single();
        if (orderError) throw orderError;

        const itemsToInsert = applyWhiskyRule(cart.map(item => ({
          item_name: item.name, name: item.name, quantity: item.quantity,
          unit_price: item.price, total_price: item.quantity * item.price,
          destination: getDestination(item), menuItemId: item.menuItemId, id: item.id,
        })), sucreMenuId);

        const { error: itemsError } = await supabase.from('restaurant_order_items').insert(
          itemsToInsert.map(item => ({
            order_id: order.id,
            menu_item_id: item.menuItemId && !String(item.menuItemId).startsWith('sucre') ? item.menuItemId : null,
            item_name: item.item_name || item.name, quantity: item.quantity,
            unit_price: item.unit_price, total_price: item.total_price, status: 'PENDING',
            destination: item.destination || 'BAR',
          }))
        );
        if (itemsError) throw itemsError;

        const finalTotal = itemsToInsert.reduce((sum, item) => sum + (Number(item.unit_price || 0) * Number(item.quantity || 0)), 0);
        await supabase.from('restaurant_orders').update({ total_amount: finalTotal }).eq('id', order.id);

        if (orderType === 'DINE_IN' && selectedTableId) await supabase.from('restaurant_tables').update({ status: 'OCCUPIED' }).eq('id', selectedTableId);

        if (orderType === 'ROOM_SERVICE' && selectedRoomId && order) {
          const occupiedRoom = occupiedRooms.find(r => r.id === selectedRoomId);
          const stayId = occupiedRoom?.stay_id;
          if (stayId) {
            await supabase.from('restaurant_orders').update({ stay_id: stayId }).eq('id', order.id);
            await supabase.from('room_charges').insert({ site_id: siteId, stay_id: stayId, order_id: order.id, charge_type: 'RESTAURANT', amount: totalAmount, description: `Commande ${orderNumber} - ${cart.length} article(s) - Ch. ${occupiedRoom.number}`, charge_date: new Date().toISOString(), is_voided: false });
            await supabase.from('stays').update({ folio_balance: (occupiedRoom?.folio_balance || 0) + totalAmount }).eq('id', stayId);
            const kitchenItems = cart.filter(i => getDestination(i) === 'KITCHEN');
            const barItems = cart.filter(i => getDestination(i) === 'BAR');
            const tempOrder: RestaurantOrder = {
              id: order.id, order_number: orderNumber, table_id: null, room_id: selectedRoomId,
              order_type: 'ROOM_SERVICE', customer_type: customerType,
              status: 'DRAFT', total_amount: totalAmount, created_at: new Date().toISOString(),
              restaurant_tables: null, rooms: occupiedRoom ? { number: occupiedRoom.number } : null,
              restaurant_order_items: cart.map(item => ({ id: item.id, item_name: item.name, quantity: item.quantity, unit_price: item.price, total_price: item.quantity * item.price, status: 'PENDING', destination: getDestination(item) }))
            };
            if (kitchenItems.length > 0) setTimeout(() => handlePrintKitchenBond(tempOrder), 0);
            if (barItems.length > 0) setTimeout(() => handlePrintBarBond(tempOrder), 300);
            alert(`✅ Commande ajoutée au folio de la chambre ${occupiedRoom.number}.`);
          }
        } else {
          const kitchenItems = cart.filter(i => getDestination(i) === 'KITCHEN');
          const barItems = cart.filter(i => getDestination(i) === 'BAR');
          const tempOrder: RestaurantOrder = {
            id: order.id, order_number: orderNumber, table_id: selectedTableId || null, room_id: selectedRoomId || null,
            order_type: orderType, customer_type: customerType,
            status: 'SENT', total_amount: totalAmount, created_at: new Date().toISOString(),
            restaurant_tables: tables.find(t => t.id === selectedTableId) ? { number: tables.find(t => t.id === selectedTableId)!.number } : null,
            rooms: rooms.find(r => r.id === selectedRoomId) ? { number: rooms.find(r => r.id === selectedRoomId)!.number } : null,
            restaurant_order_items: cart.map(item => ({ id: item.id, item_name: item.name, quantity: item.quantity, unit_price: item.price, total_price: item.quantity * item.price, status: 'PENDING', destination: getDestination(item) }))
          };
          if (kitchenItems.length > 0) setTimeout(() => handlePrintKitchenBond(tempOrder), 0);
          if (barItems.length > 0) setTimeout(() => handlePrintBarBond(tempOrder), 300);
          alert(`✅ Commande ${orderNumber} envoyée et bons imprimés !`);
        }
      }

      setCart([]); setSelectedTableId(''); setSelectedRoomId(''); setSelectedServerId('');
      setCustomerType('ORDINAIRE');
      setEditingOrderId(null); setOriginalItems([]); setActiveTab('list'); setItemSearch('');
      loadOrders(); loadTables(); loadOccupiedRooms();
    } catch (error: any) { console.error('Erreur commande:', error); alert('Erreur : ' + error.message); }
    finally { setIsSubmittingOrder(false); }
  };

  const handleValiderPourCaisse = async () => {
    if (cart.length === 0) { alert('Ajoutez au moins un article.'); return; }
    if (orderType === 'DINE_IN' && !selectedTableId) { alert('Sélectionnez une table.'); return; }
    if (orderType === 'ROOM_SERVICE' && !selectedRoomId) { alert('Sélectionnez une chambre.'); return; }
    if (!selectedServerId) { alert('Sélectionnez un serveur.'); return; }
    if (!confirm('Valider cette commande et l\'envoyer à la caisse ?')) return;
    setIsSubmittingOrder(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (editingOrderId) {
        const newItems = cart.filter(item => !originalItems.find(orig => orig.id === item.orderItemId || ((orig as any).menu_item_id === item.menuItemId && item.menuItemId)));

        const cartOrderItemIds = new Set(cart.map(c => c.orderItemId).filter(Boolean));
        const removedItems = originalItems.filter(orig => !cartOrderItemIds.has(orig.id));
        await deleteRemovedItems(removedItems);

        if (newItems.length > 0) {
          const itemsToInsert = applyWhiskyRule(newItems.map(item => ({
            item_name: item.name, name: item.name, quantity: item.quantity,
            unit_price: item.price, total_price: item.quantity * item.price,
            destination: getDestination(item), menuItemId: item.menuItemId, id: item.id,
          })), sucreMenuId);
          const { error: insertError } = await supabase.from('restaurant_order_items').insert(
            itemsToInsert.map(item => ({
              order_id: editingOrderId,
              menu_item_id: item.menuItemId && !String(item.menuItemId).startsWith('sucre') ? item.menuItemId : null,
              item_name: item.item_name || item.name, quantity: item.quantity,
              unit_price: item.unit_price, total_price: item.total_price, status: 'PENDING',
              destination: item.destination || 'BAR',
            }))
          );
          if (insertError) throw insertError;
        }
        const newTotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
        await supabase.from('restaurant_orders').update({
          total_amount: newTotal, status: 'SERVED',
          customer_type: customerType,
        }).eq('id', editingOrderId);
        alert('✅ Commande mise à jour et envoyée à la caisse.');
      } else {
        const orderNumber = `CMD-${Date.now().toString().slice(-6)}`;
        const orderData: any = {
          site_id: siteId, order_type: orderType, order_number: orderNumber,
          customer_type: customerType,
          status: 'SERVED',
          total_amount: totalAmount, subtotal: totalAmount, tax_amount: 0, discount_amount: 0,
          created_by: user?.id, server_id: selectedServerId, sent_at: new Date().toISOString(),
        };
        if (orderType === 'DINE_IN') orderData.table_id = selectedTableId;
        if (orderType === 'ROOM_SERVICE') { orderData.room_id = selectedRoomId; const room = rooms.find(r => r.id === selectedRoomId); if (room) orderData.room_number = room.number; }
        const { data: order, error: orderError } = await supabase.from('restaurant_orders').insert(orderData).select(`*, restaurant_tables(number), rooms(number), restaurant_order_items(id, item_name, quantity, unit_price, total_price, status, destination)`).single();
        if (orderError) throw orderError;

        const cartWithRule = applyWhiskyRule(cart.map(item => ({
          item_name: item.name, name: item.name, quantity: item.quantity,
          unit_price: item.price, total_price: item.quantity * item.price,
          destination: getDestination(item), id: item.id, menuItemId: item.menuItemId,
        })), sucreMenuId);

        await supabase.from('restaurant_order_items').insert(cartWithRule.map(item => ({
          order_id: order.id, menu_item_id: item.menuItemId || item.id,
          item_name: item.item_name || item.name, quantity: item.quantity,
          unit_price: item.unit_price, total_price: item.total_price, status: 'PENDING',
          destination: item.destination || getDestination({ name: item.item_name || item.name })
        })));
        if (orderType === 'DINE_IN' && selectedTableId) await supabase.from('restaurant_tables').update({ status: 'OCCUPIED' }).eq('id', selectedTableId);
        alert('✅ Commande validée et envoyée à la caisse !');
      }
      setCart([]); setSelectedTableId(''); setSelectedRoomId(''); setSelectedServerId('');
      setCustomerType('ORDINAIRE');
      setEditingOrderId(null); setOriginalItems([]); setActiveTab('list'); setItemSearch('');
      loadOrders(); loadTables();
    } catch (error: any) { console.error(error); alert('Erreur : ' + error.message); }
    finally { setIsSubmittingOrder(false); }
  };

  const getLocationLabel = (order: RestaurantOrder) => {
    if (order.order_type === 'DINE_IN') return `Table ${order.restaurant_tables?.number || '-'}`;
    if (order.order_type === 'ROOM_SERVICE') return `Ch. ${order.room_number || order.rooms?.number || '-'}`;
    if (order.order_type === 'TAKEAWAY') return 'À emporter';
    if (order.order_type === 'DELIVERY') return 'Livraison';
    return '-';
  };

  const handlePrintTicket = (order: RestaurantOrder) => {
    const printWindow = window.open('', '_blank', 'width=400,height=600');
    if (!printWindow) { alert('Autorisez les popups.'); return; }
    const items = order.restaurant_order_items || [];
    const hotelName = hotelInfo?.name || 'HAPPINESS';
    const hotelPhone = hotelInfo?.phone || ''; const hotelEmail = hotelInfo?.email || ''; const hotelAddress = hotelInfo?.address || '';
    const ct = (order.customer_type || 'ORDINAIRE') as CustomerType;
    const isBossCredit = ct === 'BOSS' && order.status !== 'PAID';
    const customerBanner = ct !== 'ORDINAIRE'
      ? `<div style="text-align:center; margin:8px 0; padding:6px; border:2px solid ${ct === 'BOSS' ? '#dc2626' : '#8b5cf6'}; background:${ct === 'BOSS' ? '#fef2f2' : '#f5f3ff'}; color:${ct === 'BOSS' ? '#991b1b' : '#5b21b6'}; font-weight:bold; font-size:12px; border-radius:4px;">${ct === 'BOSS' ? '👑 CLIENT BOSS' : '⭐ CLIENT VIP'}${isBossCredit ? ' — CRÉDIT PATRON' : ''}</div>`
      : '';

    printWindow.document.write(`<!DOCTYPE html><html><head><title>Ticket ${order.order_number}</title><style>body{font-family:'Courier New',monospace;font-size:12px;padding:10px;max-width:300px;margin:0 auto;}.header{text-align:center;border-bottom:1px dashed #000;padding-bottom:10px;margin-bottom:10px;}.header h1{font-size:16px;margin:0;text-transform:uppercase;}.header p{margin:2px 0;font-size:11px;}.info{margin:10px 0;font-size:11px;}.info div{display:flex;justify-content:space-between;}.items{border-top:1px dashed #000;border-bottom:1px dashed #000;padding:10px 0;margin:10px 0;}.item{display:flex;justify-content:space-between;margin:4px 0;}.total{display:flex;justify-content:space-between;font-weight:bold;font-size:14px;margin-top:10px;}.footer{text-align:center;margin-top:20px;font-size:10px;}</style></head><body><div class="header"><h1>${hotelName}</h1>${hotelAddress ? `<p>${hotelAddress}</p>` : ''}${hotelPhone ? `<p>Tél: ${hotelPhone}</p>` : ''}${hotelEmail ? `<p>${hotelEmail}</p>` : ''}<p>${new Date().toLocaleDateString('fr-FR')} ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</p></div>${customerBanner}<div class="info"><div><span>N°:</span><span>${order.order_number}</span></div><div><span>Lieu:</span><span>${getLocationLabel(order)}</span></div><div><span>Type:</span><span>${getOrderTypeLabel(order.order_type || 'DINE_IN')}${order.order_type === 'ROOM_SERVICE' ? ' (Folio)' : ''}</span></div>${order.restaurant_employees ? `<div><span>Serveur:</span><span>${order.restaurant_employees.first_name} ${order.restaurant_employees.last_name}</span></div>` : ''}</div><div class="items">${items.map(i => `<div class="item"><span>${i.item_name} x${i.quantity}</span><span>${Number(i.total_price).toLocaleString('fr-FR')} fcfa</span></div>`).join('')}</div><div class="total"><span>TOTAL</span><span>${Number(order.total_amount).toLocaleString('fr-FR')} fcfa</span></div>${isBossCredit ? '<div style="text-align:center; margin-top:10px; font-weight:bold; color:#dc2626;">⚠️ MONTANT À RÉGLER ULTÉRIEUREMENT</div>' : ''}<div class="footer"><p>Merci de votre visite !</p></div></body></html>`);
    printWindow.document.close();
    setTimeout(() => { printWindow.print(); printWindow.close(); }, 250);
  };

  const handlePrintKitchenBond = (order: RestaurantOrder) => {
    const items = (order.restaurant_order_items || []).filter(i => i.destination === 'KITCHEN');
    if (items.length === 0) { alert('Aucun article de cuisine.'); return; }
    const printWindow = window.open('', '_blank', 'width=400,height=600');
    if (!printWindow) { alert('Autorisez les popups.'); return; }
    const location = getLocationLabel(order).toUpperCase();
    printWindow.document.write(`<!DOCTYPE html><html><head><title>Bon Cuisine ${order.order_number}</title><style>body{font-family:'Courier New',monospace;padding:10px;max-width:300px;margin:0 auto;color:#000;}.header{text-align:center;border-bottom:1px dashed #000;padding-bottom:10px;margin-bottom:10px;}.header h1{font-size:16px;margin:0;font-weight:bold;text-transform:uppercase;}.info{margin:10px 0;font-size:12px;}.info div{display:flex;justify-content:space-between;margin:2px 0;}.location{text-align:center;font-size:20px;font-weight:bold;margin:15px 0;padding:10px 0;border-top:1px solid #000;border-bottom:1px solid #000;}.items{margin-top:15px;}.item{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px dotted #ccc;font-size:14px;}.item-name{font-weight:bold;}.item-qty{font-weight:bold;}.footer{text-align:center;margin-top:20px;font-size:10px;color:#555;}</style></head><body><div class="header"><h1>BON DE CUISINE</h1><p>LA VIDA-LOCA Restaurant</p></div><div class="location">${location}</div><div class="info"><div><span>N°:</span><span>${order.order_number}</span></div><div><span>Heure:</span><span>${new Date(order.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span></div><div><span>Type:</span><span>${getOrderTypeLabel(order.order_type || 'DINE_IN')}</span></div><div><span>Articles:</span><span>${items.length}</span></div></div><div class="items">${items.map(i => `<div class="item"><span class="item-name">${i.item_name}</span><span class="item-qty">x ${i.quantity}</span></div>`).join('')}</div><div class="footer"><p>⚠️ À préparer immédiatement</p><p>Imprimé le ${new Date().toLocaleString('fr-FR')}</p></div></body></html>`);
    printWindow.document.close();
    setTimeout(() => { printWindow.print(); printWindow.close(); }, 250);
  };

  const handlePrintBarBond = (order: RestaurantOrder) => {
    const items = (order.restaurant_order_items || []).filter(i => i.destination === 'BAR');
    if (items.length === 0) { alert('Aucun article de bar.'); return; }
    const printWindow = window.open('', '_blank', 'width=400,height=600');
    if (!printWindow) { alert('Autorisez les popups.'); return; }
    const location = getLocationLabel(order).toUpperCase();
    printWindow.document.write(`<!DOCTYPE html><html><head><title>Bon Bar ${order.order_number}</title><style>body{font-family:'Courier New',monospace;padding:10px;max-width:300px;margin:0 auto;color:#000;}.header{text-align:center;border-bottom:1px dashed #000;padding-bottom:10px;margin-bottom:10px;}.header h1{font-size:16px;margin:0;font-weight:bold;text-transform:uppercase;}.info{margin:10px 0;font-size:12px;}.info div{display:flex;justify-content:space-between;margin:2px 0;}.location{text-align:center;font-size:20px;font-weight:bold;margin:15px 0;padding:10px 0;border-top:1px solid #000;border-bottom:1px solid #000;}.items{margin-top:15px;}.item{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px dotted #ccc;font-size:14px;}.item-name{font-weight:bold;}.item-qty{font-weight:bold;}.footer{text-align:center;margin-top:20px;font-size:10px;color:#555;}</style></head><body><div class="header"><h1>BON DE BAR</h1><p>LA VIDA-LOCA Lounge</p></div><div class="location">${location}</div><div class="info"><div><span>N°:</span><span>${order.order_number}</span></div><div><span>Heure:</span><span>${new Date(order.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span></div><div><span>Type:</span><span>${getOrderTypeLabel(order.order_type || 'DINE_IN')}</span></div><div><span>Articles:</span><span>${items.length}</span></div></div><div class="items">${items.map(i => `<div class="item"><span class="item-name">${i.item_name}</span><span class="item-qty">x ${i.quantity}</span></div>`).join('')}</div><div class="footer"><p>⚠️ À préparer immédiatement</p><p>Imprimé le ${new Date().toLocaleString('fr-FR')}</p></div></body></html>`);
    printWindow.document.close();
    setTimeout(() => { printWindow.print(); printWindow.close(); }, 250);
  };

  const handleExportPDF = (order: RestaurantOrder) => {
    const doc = new jsPDF();
    const items = order.restaurant_order_items || [];
    const ct = (order.customer_type || 'ORDINAIRE') as CustomerType;
    doc.setFontSize(20); doc.setTextColor(79, 70, 229);
    doc.text('LA VIDA LOCA', 105, 20, { align: 'center' });
    doc.setFontSize(12); doc.setTextColor(100, 100, 100);
    doc.text('Happiness - Hotel • Resto • Lounge', 105, 28, { align: 'center' });
    doc.setDrawColor(200, 200, 200); doc.line(20, 35, 190, 35);
    doc.setFontSize(10); doc.setTextColor(50, 50, 50);
    doc.text(`N°: ${order.order_number}`, 20, 45);
    doc.text(`Date: ${new Date(order.created_at).toLocaleString('fr-FR')}`, 20, 52);
    doc.text(`Lieu: ${getLocationLabel(order)}`, 20, 59);
    doc.text(`Type: ${getOrderTypeLabel(order.order_type || 'DINE_IN')}`, 20, 66);
    doc.text(`Statut: ${getStatusConfig(order.status, order.order_type, ct).label}`, 20, 73);
    if (ct !== 'ORDINAIRE') {
      doc.setTextColor(ct === 'BOSS' ? 220 : 139, ct === 'BOSS' ? 38 : 92, ct === 'BOSS' ? 38 : 246);
      doc.setFont('helvetica', 'bold');
      doc.text(`Client: ${CUSTOMER_TYPE_CONFIG[ct].label}`, 20, 80);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(50, 50, 50);
    }
    const startY = ct !== 'ORDINAIRE' ? 88 : 80;
    const tableData = items.map(i => [i.item_name, i.quantity.toString(), `${Number(i.unit_price).toLocaleString('fr-FR')} fcfa`, `${Number(i.total_price).toLocaleString('fr-FR')} fcfa`]);
    autoTable(doc, { startY, head: [['Article', 'Qté', 'Prix unit.', 'Total']], body: tableData, theme: 'striped', headStyles: { fillColor: [79, 70, 229], textColor: 255 }, styles: { fontSize: 10 }, columnStyles: { 0: { cellWidth: 80 }, 1: { cellWidth: 30, halign: 'center' }, 2: { cellWidth: 40, halign: 'right' }, 3: { cellWidth: 40, halign: 'right' } } });
    const finalY = (doc as any).lastAutoTable.finalY + 10;
    doc.setFontSize(14); doc.setTextColor(79, 70, 229); doc.setFont('helvetica', 'bold');
    doc.text('TOTAL:', 140, finalY); doc.text(`${Number(order.total_amount).toLocaleString('fr-FR')} fcfa`, 190, finalY, { align: 'right' });
    if (ct === 'BOSS' && order.status !== 'PAID') {
      doc.setFontSize(10); doc.setTextColor(220, 38, 38);
      doc.text('⚠️ CRÉDIT PATRON — Paiement ultérieur', 105, finalY + 12, { align: 'center' });
    }
    doc.setFontSize(9); doc.setTextColor(150, 150, 150); doc.setFont('helvetica', 'normal');
    doc.text('Merci de votre visite !', 105, 280, { align: 'center' });
    doc.save(`Commande_${order.order_number}.pdf`);
  };

  const filteredOrders = useMemo(() => {
    return orders.filter(order => {
      const isActive = ['DRAFT', 'SENT', 'PREPARING', 'READY', 'SERVED', 'ROOM_CHARGE'].includes(order.status);
      const isHistory = ['PAID', 'CANCELLED'].includes(order.status);
      if (mainTab === 'active' && !isActive) return false;
      if (mainTab === 'history' && !isHistory) return false;
      if (mainTab === 'history' && statusFilter !== 'ALL' && order.status !== statusFilter) return false;
      if (customerTypeFilter !== 'ALL' && (order.customer_type || 'ORDINAIRE') !== customerTypeFilter) return false;
      const matchesSearch = order.order_number.toLowerCase().includes(search.toLowerCase()) ||
        (order.restaurant_tables?.number || '').toLowerCase().includes(search.toLowerCase()) ||
        (order.rooms?.number || '').toLowerCase().includes(search.toLowerCase());
      return matchesSearch;
    });
  }, [orders, mainTab, statusFilter, search, customerTypeFilter]);

  const sortedOrders = useMemo(() => [...filteredOrders].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()), [filteredOrders]);

  const stats = useMemo(() => {
    const bossUnpaid = orders.filter(o => (o.customer_type === 'BOSS') && o.status !== 'PAID' && o.status !== 'CANCELLED');
    return {
      total: orders.length,
      active: orders.filter(o => !['PAID', 'CANCELLED'].includes(o.status)).length,
      paid: orders.filter(o => o.status === 'PAID').length,
      revenue: orders.filter(o => o.status === 'PAID').reduce((sum, o) => sum + (o.total_amount || 0), 0),
      bossCreditCount: bossUnpaid.length,
      bossCreditAmount: bossUnpaid.reduce((s, o) => s + (o.total_amount || 0), 0),
      vipCount: orders.filter(o => o.customer_type === 'VIP' && !['PAID', 'CANCELLED'].includes(o.status)).length,
    };
  }, [orders]);

  // ==================== RENDU ====================

  return (
    <div className="p-4 lg:p-6 h-full space-y-6 app-bg">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold app-text flex items-center gap-2">
            <ClipboardList className="w-7 h-7 text-indigo-600" /> Commandes Restaurant
          </h1>
          <p className="text-sm app-text-muted mt-1">Prise de commande et gestion des commandes.</p>
        </div>
      </div>

      {/* TABS */}
      <div className="flex gap-2 border-b border-[var(--app-border)]">
        <button onClick={() => { setActiveTab('new'); setEditingOrderId(null); setCart([]); setSelectedServerId(''); setItemSearch(''); setCustomerType('ORDINAIRE'); }}
          className={`flex items-center gap-2 px-4 py-3 font-medium text-sm transition-colors ${activeTab === 'new' ? 'border-b-2 border-indigo-600 text-indigo-600' : 'app-text-secondary hover:app-text'}`}>
          <Plus className="w-4 h-4" /> Nouvelle Commande
        </button>
        <button onClick={() => setActiveTab('list')}
          className={`flex items-center gap-2 px-4 py-3 font-medium text-sm transition-colors ${activeTab === 'list' ? 'border-b-2 border-indigo-600 text-indigo-600' : 'app-text-secondary hover:app-text'}`}>
          <ClipboardList className="w-4 h-4" /> Liste ({orders.length})
        </button>
      </div>

      {activeTab === 'new' ? (
        <div className="flex flex-col lg:flex-row gap-4 h-[calc(100vh-200px)]">
          {editingOrderId && (
            <div className="fixed top-20 left-1/2 transform -translate-x-1/2 z-40 bg-amber-500 text-white px-6 py-3 rounded-lg shadow-lg flex items-center gap-3">
              <Edit className="w-5 h-5" />
              <span className="font-semibold">Mode Édition : Commande {orders.find(o => o.id === editingOrderId)?.order_number}</span>
              <button onClick={() => { setEditingOrderId(null); setCart([]); setOriginalItems([]); setSelectedServerId(''); setCustomerType('ORDINAIRE'); }} className="ml-2 hover:bg-amber-600 px-2 py-1 rounded">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* MENU */}
          <div className="flex-1 min-w-0 app-card flex flex-col overflow-hidden">
            <div className="p-4 border-b border-[var(--app-border)] space-y-3">
              <div>
                <label className="block text-sm font-medium app-text-secondary mb-2">Type de commande *</label>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  {(['DINE_IN','TAKEAWAY','DELIVERY','ROOM_SERVICE'] as OrderType[]).map(t => (
                    <button key={t} onClick={() => setOrderType(t)}
                      className={`py-2 px-3 rounded-lg font-medium text-sm transition-colors ${orderType === t ? 'bg-indigo-600 text-white' : 'bg-[var(--app-card-hover)] app-text-secondary hover:bg-[var(--app-border)]'}`}>
                      {t === 'DINE_IN' ? '🍽️ Sur place' : t === 'TAKEAWAY' ? '🥡 À emporter' : t === 'DELIVERY' ? '🚚 Livraison' : '🛎️ Chambre'}
                    </button>
                  ))}
                </div>
              </div>

              {/* ✅ NOUVEAU : Type de client */}
              <div>
                <label className="block text-sm font-medium app-text-secondary mb-2">Type de client</label>
                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(CUSTOMER_TYPE_CONFIG) as CustomerType[]).map(ct => {
                    const cfg = CUSTOMER_TYPE_CONFIG[ct];
                    const Icon = cfg.icon;
                    const isActive = customerType === ct;
                    return (
                      <button key={ct} onClick={() => setCustomerType(ct)} type="button"
                        className={`py-2.5 px-3 rounded-lg font-semibold text-sm transition-all flex items-center justify-center gap-1.5 border-2 ${
                          isActive
                            ? ct === 'ORDINAIRE'
                              ? 'bg-slate-700 text-white border-slate-700'
                              : ct === 'VIP'
                                ? 'bg-purple-600 text-white border-purple-600'
                                : 'bg-red-600 text-white border-red-600'
                            : 'bg-[var(--app-card-hover)] app-text-secondary border-transparent hover:border-[var(--app-border)]'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        {cfg.short}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs app-text-muted mt-1.5 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" />
                  {CUSTOMER_TYPE_CONFIG[customerType].description}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-1">
                    {orderType === 'DINE_IN' ? 'Table *' : orderType === 'ROOM_SERVICE' ? 'Chambre du client *' : 'Lieu'}
                  </label>
                  {orderType === 'DINE_IN' && (
                    <select value={selectedTableId} onChange={(e) => setSelectedTableId(e.target.value)} className="w-full app-input px-3 py-2 text-sm">
                      <option value="">-- Table --</option>
                      {tables.map(t => <option key={t.id} value={t.id}>Table {t.number}</option>)}
                    </select>
                  )}
                  {orderType === 'ROOM_SERVICE' && (
                    <select value={selectedRoomId} onChange={(e) => setSelectedRoomId(e.target.value)} className="w-full app-input px-3 py-2 text-sm">
                      <option value="">-- Chambre occupée --</option>
                      {occupiedRooms.map(r => <option key={r.id} value={r.id}>Ch. {r.number} — {r.guest_name}</option>)}
                    </select>
                  )}
                  {(orderType === 'TAKEAWAY' || orderType === 'DELIVERY') && (
                    <div className="w-full border border-[var(--app-border)] rounded-lg px-3 py-2 bg-[var(--app-card-hover)] app-text-muted text-sm">
                      {orderType === 'TAKEAWAY' ? '🥡 À emporter' : '🚚 Livraison'}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-1">Serveur *</label>
                  <select value={selectedServerId} onChange={(e) => setSelectedServerId(e.target.value)} className="w-full app-input px-3 py-2 text-sm">
                    <option value="">-- Serveur --</option>
                    {employees.map(emp => <option key={emp.id} value={emp.id}>{emp.first_name} {emp.last_name}</option>)}
                  </select>
                </div>
              </div>

              {orderType === 'ROOM_SERVICE' && selectedRoomId && (
                <div className="mt-3 p-3 bg-indigo-50 border border-indigo-200 rounded-lg">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs text-indigo-700 font-medium">Client de la chambre</div>
                      <div className="text-sm font-bold text-indigo-900">{occupiedRooms.find(r => r.id === selectedRoomId)?.guest_name}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-indigo-700 font-medium">Solde folio actuel</div>
                      <div className="text-sm font-bold text-indigo-900">{Number(occupiedRooms.find(r => r.id === selectedRoomId)?.folio_balance || 0).toLocaleString('fr-FR')} fcfa</div>
                    </div>
                  </div>
                </div>
              )}

              {customerType === 'BOSS' && (
                <div className="p-3 bg-red-50 border border-red-300 rounded-lg flex items-start gap-2">
                  <Crown className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-bold text-red-900">Mode Crédit Patron activé</div>
                    <p className="text-xs text-red-700 mt-0.5">
                      La commande ne sera pas bloquée en caisse. Le propriétaire pourra régler ultérieurement.
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 border-b border-[var(--app-border)] flex flex-col gap-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 app-text-muted" />
                <input type="text" placeholder="Rechercher un article..." value={itemSearch} onChange={(e) => setItemSearch(e.target.value)} className="w-full app-input pl-9 pr-4 py-2 text-sm" />
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
                {categories.map(cat => (
                  <button key={cat} onClick={() => setActiveCategory(cat)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${activeCategory === cat ? 'bg-indigo-600 text-white' : 'bg-[var(--app-card-hover)] app-text-secondary'}`}>
                    {cat === 'ALL' ? 'Tout' : cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2">
                {filteredItems.map(item => {
                  const isOutOfStock = item.stock <= 0;
                  return (
                    <button key={item.id} onClick={() => !isOutOfStock && addToCart(item)} disabled={isOutOfStock}
  className={`app-card p-2.5 text-left transition-all active:scale-95 relative border ${isOutOfStock ? 'border-red-300 opacity-70 cursor-not-allowed' : 'border-[var(--app-border)] hover:border-indigo-400 hover:shadow-md'}`}>
  {isOutOfStock && (
    <div className="absolute top-1.5 right-1.5 bg-red-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full">
      RUPTURE
    </div>
  )}
  <div className="font-semibold app-text text-sm mb-0.5 line-clamp-2 leading-tight">
    {item.name}
  </div>
  <div className="text-[10px] app-text-muted mb-1.5 truncate">{item.category}</div>
  <div className="text-base font-bold text-indigo-600">
    {Number(item.price).toLocaleString('fr-FR')} <span className="text-xs">fcfa</span>
  </div>
  {/* ✅ Gestion unlimited */}
  {item.sale_type === 'unlimited' ? (
    <div className="text-[10px] mt-1 font-medium flex items-center gap-1 text-indigo-600">
      ∞ Stock illimité
    </div>
  ) : isOutOfStock ? (
    <div className="text-[10px] mt-1 font-medium text-red-600">❌ Indisponible</div>
  ) : (
    <div className="text-[10px] mt-1 font-medium text-emerald-600">
      ✅ Stock: {item.stock}
    </div>
  )}
</button>
                  );
                })}
              </div>
              {filteredItems.length === 0 && (
                <div className="text-center py-8 app-text-muted">
                  <Search className="w-8 h-8 mx-auto mb-2 opacity-50" />
                  <p>Aucun article ne correspond à votre recherche.</p>
                </div>
              )}
            </div>
          </div>

          {/* PANIER */}
          <div className="w-full lg:w-[420px] app-card-solid flex flex-col overflow-hidden">
            <div className="p-4 border-b border-[var(--app-border)] bg-[var(--app-card-hover)]">
              <div className="flex items-center justify-between">
                <h3 className="font-bold app-text text-lg flex items-center gap-2">
                  <ShoppingCart className="w-5 h-5 text-indigo-600" /> Panier
                </h3>
                <span className="text-sm font-semibold app-text-secondary">
                  {cart.reduce((s, i) => s + i.quantity, 0)} article(s)
                </span>
              </div>
              {/* Bandeau type client dans le panier */}
              {customerType !== 'ORDINAIRE' && (
                <div className={`mt-3 px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-2 ${
                  customerType === 'VIP' ? 'bg-purple-100 text-purple-800' : 'bg-red-100 text-red-800'
                }`}>
                  {customerType === 'VIP' ? <Star className="w-4 h-4" /> : <Crown className="w-4 h-4" />}
                  {CUSTOMER_TYPE_CONFIG[customerType].label}
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {cart.length === 0 ? (
                <div className="text-center py-12 app-text-muted">
                  <ShoppingCart className="w-10 h-10 mx-auto mb-2 opacity-40" />
                  <p className="text-sm">Panier vide</p>
                </div>
              ) : (
                cart.map(item => {
                  const key = item.orderItemId || item.menuItemId || item.id;
                  return (
                    <div key={key} className="p-3 rounded-lg border border-[var(--app-border)] bg-[var(--app-card-hover)]">
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="flex-1 min-w-0">
                          <div className="font-semibold app-text text-sm truncate">{item.name}</div>
                          <div className="text-xs app-text-muted">{Number(item.price).toLocaleString('fr-FR')} fcfa / u</div>
                        </div>
                        <div className="font-bold text-indigo-600 text-sm whitespace-nowrap">
                          {Number(item.price * item.quantity).toLocaleString('fr-FR')} fcfa
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <button onClick={() => removeFromCart(key)}
                            className="w-8 h-8 rounded-lg bg-white border border-red-300 text-red-600 font-bold flex items-center justify-center hover:bg-red-50">
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="font-bold app-text min-w-[24px] text-center">{item.quantity}</span>
                          <button onClick={() => addToCart(item)}
                            className="w-8 h-8 rounded-lg bg-indigo-600 text-white font-bold flex items-center justify-center hover:bg-indigo-700">
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                        <button onClick={() => setCart(prev => prev.filter(i => (i.orderItemId || i.menuItemId || i.id) !== key))}
                          className="text-xs text-red-600 hover:text-red-700 font-medium">
                          Supprimer
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="p-4 border-t border-[var(--app-border)] bg-[var(--app-card-hover)] space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold app-text">Total</span>
                <span className="text-xl font-bold text-indigo-600">{Number(totalAmountWithRule).toLocaleString('fr-FR')} fcfa</span>
              </div>
              <div className="flex gap-2">
                <button onClick={handleCommander} disabled={isSubmittingOrder || cart.length === 0}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-indigo-600 text-white font-semibold text-sm hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2">
                  {isSubmittingOrder ? 'Envoi...' : <><Send className="w-4 h-4" /> Commander</>}
                </button>
                <button onClick={handleValiderPourCaisse} disabled={isSubmittingOrder || cart.length === 0}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-emerald-600 text-white font-semibold text-sm hover:bg-emerald-700 disabled:opacity-50 flex items-center justify-center gap-2">
                  <CreditCard className="w-4 h-4" /> Caisse
                </button>
              </div>
              {editingOrderId && (
                <button onClick={() => { setEditingOrderId(null); setCart([]); setOriginalItems([]); setCustomerType('ORDINAIRE'); }}
                  className="w-full py-2 px-4 rounded-lg bg-slate-200 text-slate-700 font-medium text-sm hover:bg-slate-300">
                  Annuler l'édition
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* LISTE */
        <div className="space-y-4">
          {/* Cartes de stats */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="app-card p-4"><div className="text-xs app-text-muted">Total</div><div className="text-2xl font-bold app-text">{stats.total}</div></div>
            <div className="app-card p-4"><div className="text-xs app-text-muted">Actives</div><div className="text-2xl font-bold text-blue-600">{stats.active}</div></div>
            <div className="app-card p-4"><div className="text-xs app-text-muted">Payées</div><div className="text-2xl font-bold text-emerald-600">{stats.paid}</div></div>
            <div className="app-card p-4"><div className="text-xs app-text-muted">CA</div><div className="text-2xl font-bold text-indigo-600">{Number(stats.revenue).toLocaleString('fr-FR')}</div></div>
            <div className="app-card p-4 border border-red-200 bg-red-50">
              <div className="text-xs text-red-700 font-medium flex items-center gap-1">
                <Crown className="w-3.5 h-3.5" /> Crédit BOSS
              </div>
              <div className="text-2xl font-bold text-red-900">{stats.bossCreditCount}</div>
              <div className="text-[10px] text-red-700">{Number(stats.bossCreditAmount).toLocaleString('fr-FR')} fcfa</div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 flex-wrap">
            <div className="flex gap-2">
              <button onClick={() => setMainTab('active')} className={`px-4 py-2 rounded-lg text-sm font-medium ${mainTab === 'active' ? 'bg-indigo-600 text-white' : 'bg-[var(--app-card-hover)] app-text-secondary'}`}>Actives</button>
              <button onClick={() => setMainTab('history')} className={`px-4 py-2 rounded-lg text-sm font-medium ${mainTab === 'history' ? 'bg-indigo-600 text-white' : 'bg-[var(--app-card-hover)] app-text-secondary'}`}>Historique</button>
            </div>
            <div className="relative flex-1 min-w-[180px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 app-text-muted" />
              <input type="text" placeholder="Rechercher..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full app-input pl-9 pr-4 py-2 text-sm" />
            </div>
            <select value={customerTypeFilter} onChange={(e) => setCustomerTypeFilter(e.target.value as any)} className="app-input px-3 py-2 text-sm">
              <option value="ALL">Tous les clients</option>
              <option value="ORDINAIRE">👤 Ordinaire</option>
              <option value="VIP">⭐ VIP</option>
              <option value="BOSS">👑 BOSS</option>
            </select>
            {mainTab === 'history' && (
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="app-input px-3 py-2 text-sm">
                <option value="ALL">Tous</option>
                <option value="PAID">Payées</option>
                <option value="CANCELLED">Annulées</option>
              </select>
            )}
          </div>

          {/* Cartes */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {sortedOrders.map(order => {
              const ct = (order.customer_type || 'ORDINAIRE') as CustomerType;
              const ctCfg = CUSTOMER_TYPE_CONFIG[ct];
              const CtIcon = ctCfg.icon;
              const config = getStatusConfig(order.status, order.order_type, ct);
              const Icon = config.icon;
              const isBossCredit = ct === 'BOSS' && order.status !== 'PAID' && order.status !== 'CANCELLED';

              return (
                <div key={order.id} className={`app-card-solid p-4 space-y-3 cursor-pointer hover:shadow-lg transition-all border-2 ${ct !== 'ORDINAIRE' ? ctCfg.cardBorder : 'border-transparent'}`}
                     onClick={() => { setSelectedOrder(order); setIsDetailOpen(true); }}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold app-text flex items-center gap-2 flex-wrap">
                        {order.order_number}
                        {ct !== 'ORDINAIRE' && (
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${ctCfg.badge}`}>
                            <CtIcon className="w-3 h-3" />{ctCfg.short}
                          </span>
                        )}
                      </div>
                      <div className="text-xs app-text-muted">{new Date(order.created_at).toLocaleString('fr-FR')}</div>
                    </div>
                    <span className={`px-2 py-1 rounded-full text-xs font-medium border whitespace-nowrap ${config.badgeColor}`}>
                      <Icon className="w-3 h-3 inline mr-1" />{config.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-sm app-text-secondary">
                    <span>{getOrderTypeIcon(order.order_type)}</span><span>{getLocationLabel(order)}</span>
                  </div>
                  <div className="text-lg font-bold text-indigo-600">{Number(order.total_amount).toLocaleString('fr-FR')} fcfa</div>

                  {isBossCredit && (
                    <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-semibold flex items-center gap-1.5">
                      <Crown className="w-3.5 h-3.5" />
                      À régler ultérieurement (crédit patron)
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--app-border)]">
                    {!['PAID', 'CANCELLED'].includes(order.status) && (
                      <>
                        <button onClick={(e) => { e.stopPropagation(); openEditOrder(order); }}
                          className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-700 text-xs font-medium hover:bg-amber-50 flex items-center gap-1">
                          <Edit className="w-3 h-3" /> Modifier
                        </button>
                        {config.nextStatus && (
                          <button onClick={(e) => { e.stopPropagation(); handleStatusChange(order.id, config.nextStatus!); }}
                            disabled={isUpdating}
                            className="px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-700 text-xs font-medium hover:bg-emerald-50 flex items-center gap-1 disabled:opacity-50">
                            <CheckCircle className="w-3 h-3" /> Avancer
                          </button>
                        )}
                        <button onClick={(e) => { e.stopPropagation(); openCancelModal(order); }}
                          className="px-3 py-1.5 rounded-lg bg-white border border-red-300 text-red-700 text-xs font-medium hover:bg-red-50 flex items-center gap-1">
                          <Ban className="w-3 h-3" /> Annuler
                        </button>
                      </>
                    )}
                    <button onClick={(e) => { e.stopPropagation(); handlePrintTicket(order); }}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-medium hover:bg-slate-50 flex items-center gap-1">
                      <Printer className="w-3 h-3" /> Ticket
                    </button>
                    <button onClick={(e) => { e.stopPropagation(); handleExportPDF(order); }}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-medium hover:bg-slate-50 flex items-center gap-1">
                      <FileDown className="w-3 h-3" /> PDF
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {sortedOrders.length === 0 && (
            <div className="text-center py-12 app-text-muted">
              <ClipboardList className="w-12 h-12 mx-auto mb-3 opacity-40" />
              <p>Aucune commande trouvée.</p>
            </div>
          )}
        </div>
      )}

      {/* MODALE DÉTAIL */}
      {isDetailOpen && selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay"
             onClick={() => setIsDetailOpen(false)}>
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl shadow-2xl app-card-solid"
               onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-[var(--app-border)] flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold app-text flex items-center gap-2">
                  {selectedOrder.order_number}
                  {(selectedOrder.customer_type || 'ORDINAIRE') !== 'ORDINAIRE' && (
                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border ${CUSTOMER_TYPE_CONFIG[(selectedOrder.customer_type || 'ORDINAIRE') as CustomerType].badge}`}>
                      {(() => { const C = CUSTOMER_TYPE_CONFIG[(selectedOrder.customer_type || 'ORDINAIRE') as CustomerType].icon; return <C className="w-3 h-3" />; })()}
                      {CUSTOMER_TYPE_CONFIG[(selectedOrder.customer_type || 'ORDINAIRE') as CustomerType].short}
                    </span>
                  )}
                </h2>
                <p className="text-sm app-text-muted">{new Date(selectedOrder.created_at).toLocaleString('fr-FR')}</p>
              </div>
              <button onClick={() => setIsDetailOpen(false)} className="p-2 rounded-lg hover:bg-[var(--app-card-hover)]">
                <X className="w-5 h-5 app-text" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><span className="app-text-muted">Type :</span> <span className="app-text font-medium">{getOrderTypeLabel(selectedOrder.order_type)}</span></div>
                <div><span className="app-text-muted">Lieu :</span> <span className="app-text font-medium">{getLocationLabel(selectedOrder)}</span></div>
                <div><span className="app-text-muted">Client :</span> <span className="app-text font-medium">{CUSTOMER_TYPE_CONFIG[(selectedOrder.customer_type || 'ORDINAIRE') as CustomerType].label}</span></div>
                <div><span className="app-text-muted">Statut :</span> <span className="app-text font-medium">{getStatusConfig(selectedOrder.status, selectedOrder.order_type, selectedOrder.customer_type).label}</span></div>
                <div className="col-span-2"><span className="app-text-muted">Total :</span> <span className="text-indigo-600 font-bold">{Number(selectedOrder.total_amount).toLocaleString('fr-FR')} fcfa</span></div>
              </div>
              {selectedOrder.customer_type === 'BOSS' && selectedOrder.status !== 'PAID' && selectedOrder.status !== 'CANCELLED' && (
                <div className="p-3 bg-red-50 border border-red-300 rounded-lg flex items-start gap-2">
                  <Crown className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-bold text-red-900">Crédit Patron actif</div>
                    <p className="text-xs text-red-700 mt-0.5">
                      Cette commande sera réglée ultérieurement par le propriétaire. Le passage en caisse n'est pas obligatoire.
                    </p>
                  </div>
                </div>
              )}
              <div className="border-t border-[var(--app-border)] pt-4">
                <h3 className="font-semibold app-text mb-3">Articles</h3>
                <div className="space-y-2">
                  {(selectedOrder.restaurant_order_items || []).map(item => (
                    <div key={item.id} className="flex items-center justify-between p-2 rounded-lg bg-[var(--app-card-hover)]">
                      <div>
                        <div className="font-medium app-text text-sm">{item.item_name}</div>
                        <div className="text-xs app-text-muted">{item.quantity} × {Number(item.unit_price).toLocaleString('fr-FR')} fcfa</div>
                      </div>
                      <div className="font-semibold app-text text-sm">{Number(item.total_price).toLocaleString('fr-FR')} fcfa</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODALE ANNULATION */}
      {isCancelModalOpen && selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay"
             onClick={() => setIsCancelModalOpen(false)}>
          <div className="w-full max-w-md rounded-2xl shadow-2xl app-card-solid" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-[var(--app-border)] flex items-center justify-between">
              <h2 className="text-lg font-bold app-text">Annuler la commande</h2>
              <button onClick={() => setIsCancelModalOpen(false)} className="p-2 rounded-lg hover:bg-[var(--app-card-hover)]">
                <X className="w-5 h-5 app-text" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm app-text-secondary">Commande <strong className="app-text">{selectedOrder.order_number}</strong></p>
              <div>
                <label className="block text-sm font-medium app-text-secondary mb-2">Motif d'annulation *</label>
                <textarea value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} rows={3}
                  placeholder="Ex: Client parti, erreur de saisie..."
                  className="w-full app-input px-3 py-2 text-sm" />
              </div>
              <div className="flex gap-2">
                <button onClick={() => setIsCancelModalOpen(false)} className="flex-1 py-2 px-4 rounded-lg bg-slate-200 text-slate-700 font-medium text-sm hover:bg-slate-300">Annuler</button>
                <button onClick={handleCancelOrder} disabled={isCancelling} className="flex-1 py-2 px-4 rounded-lg bg-red-600 text-white font-semibold text-sm hover:bg-red-700 disabled:opacity-50">
                  {isCancelling ? 'Annulation...' : 'Confirmer'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
