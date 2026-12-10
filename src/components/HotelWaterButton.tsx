'use client';
import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Droplets, CheckCircle2, Loader2, AlertCircle, Ban } from 'lucide-react';

interface Props {
  siteId: string;
  stayId: string;
  customerId: string;
  onSuccess?: () => void;
}

export default function HotelWaterButton({ siteId, stayId, customerId, onSuccess }: Props) {
  const supabase = createClient();
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [done, setDone] = useState(false);
  const [alreadyGivenToday, setAlreadyGivenToday] = useState(false);
  const [error, setError] = useState('');

  // ✅ Vérifier au chargement si une eau a déjà été donnée aujourd'hui pour ce séjour
  useEffect(() => {
    const checkTodayAllowance = async () => {
      if (!stayId) {
        setChecking(false);
        return;
      }

      try {
        const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
        const { data, error } = await supabase
          .from('hotel_water_allowance')
          .select('id, given_at')
          .eq('stay_id', stayId)
          .gte('given_at', `${today}T00:00:00`)
          .lt('given_at', `${today}T23:59:59`)
          .order('given_at', { ascending: false })
          .limit(1);

        if (error) throw error;

        if (data && data.length > 0) {
          setAlreadyGivenToday(true);
          setDone(true);
        }
      } catch (e: any) {
        console.error('Erreur vérification eau:', e);
      }
      setChecking(false);
    };

    checkTodayAllowance();
  }, [stayId]);

  const handleGiveWater = async () => {
    if (alreadyGivenToday) return; // Sécurité supplémentaire

    setLoading(true);
    setError('');
    setDone(false);

    try {
      const { data: { user } } = await supabase.auth.getUser();

      // ✅ ÉTAPE 1 : Vérification finale (race condition)
      const today = new Date().toISOString().split('T')[0];
      const { data: existingToday } = await supabase
        .from('hotel_water_allowance')
        .select('id')
        .eq('stay_id', stayId)
        .gte('given_at', `${today}T00:00:00`)
        .lt('given_at', `${today}T23:59:59`)
        .limit(1);

      if (existingToday && existingToday.length > 0) {
        setAlreadyGivenToday(true);
        setDone(true);
        setError('Une eau a déjà été donnée aujourd\'hui pour ce séjour.');
        setLoading(false);
        return;
      }

      // ✅ ÉTAPE 2 : Trouver l'article "Eau (petit format)"
      const { data: waterItem, error: findErr } = await supabase
        .from('stock_items')
        .select('id, name, current_stock')
        .eq('site_id', siteId)
        .eq('name', 'Eau (petit format)')
        .single();

      if (findErr || !waterItem) {
        throw new Error('Article "Eau (petit format)" introuvable dans le stock.');
      }

      if (waterItem.current_stock <= 0) {
        throw new Error('Stock d\'eau épuisé. Veuillez réapprovisionner.');
      }

      // ✅ ÉTAPE 3 : Enregistrer l'eau donnée
      const { error: allowanceErr } = await supabase
        .from('hotel_water_allowance')
        .insert({
          site_id: siteId,
          stay_id: stayId,
          customer_id: customerId,
          quantity: 1,
          given_by: user?.id,
          notes: 'Eau offerte - Avantage client hôtel (1/jour/chambre)',
        });

      if (allowanceErr) throw allowanceErr;

      // ✅ ÉTAPE 4 : Décrémenter le stock
      const newStock = Math.max(0, Number(waterItem.current_stock || 0) - 1);
      const { error: updateErr } = await supabase
        .from('stock_items')
        .update({ current_stock: newStock })
        .eq('id', waterItem.id);

      if (updateErr) throw updateErr;

      // ✅ ÉTAPE 5 : Créer le mouvement de stock
      await supabase
        .from('stock_movements')
        .insert({
          site_id: siteId,
          stock_item_id: waterItem.id,
          movement_type: 'OUT',
          quantity: 1,
          reason: `Eau offerte - Séjour ${stayId} (limite 1/jour)`,
          performed_by: user?.id,
        })
        .catch(e => console.warn('Mouvement non créé:', e.message));

      setDone(true);
      setAlreadyGivenToday(true);
      onSuccess?.();
    } catch (e: any) {
      console.error('Erreur eau offerte:', e);
      setError(e.message || 'Erreur inconnue');
    }
    setLoading(false);
  };

  // ✅ Pendant la vérification initiale
  if (checking) {
    return (
      <button disabled className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-400 border border-slate-200">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        Vérification...
      </button>
    );
  }

  // ✅ Limite journalière atteinte
  if (alreadyGivenToday) {
    return (
      <div className="space-y-1">
        <button disabled className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-100 text-emerald-700 border border-emerald-300 cursor-not-allowed">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Eau donnée aujourd'hui ✓
        </button>
        <div className="text-[10px] text-emerald-600 text-center px-1">
          Limite : 1 bouteille/chambre/jour
        </div>
      </div>
    );
  }

  // ✅ Bouton normal
  return (
    <div className="space-y-1">
      <button
        onClick={handleGiveWater}
        disabled={loading}
        className={`w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
          error
            ? 'bg-red-100 text-red-700 border border-red-300'
            : 'bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200'
        }`}
        title="Donner 1 bouteille d'eau gratuite au client (max 1/jour)"
      >
        {loading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : error ? (
          <AlertCircle className="w-3.5 h-3.5" />
        ) : (
          <Droplets className="w-3.5 h-3.5" />
        )}
        {loading ? 'En cours...' : error ? 'Erreur' : '💧 Eau offerte'}
      </button>
      {error && (
        <div className="text-[10px] text-red-600 text-center px-1">{error}</div>
      )}
    </div>
  );
}
