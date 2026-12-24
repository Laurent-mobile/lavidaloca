// src/app/(app)/restaurant/caisse/components/NewCashExpenseModal.tsx
'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { X, Banknote, Smartphone, AlertCircle, Save, Wallet } from 'lucide-react';

interface Category {
  id: string;
  name: string;
  category_type: string;
}

interface SessionInfo {
  opening_float: number;
  cash_sales: number;
  already_spent: number;
  available: number;
}

interface NewCashExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  siteId: string;
  sessionId?: string;       // ✅ passé depuis la page Caisse
  onSuccess: () => void;
}

export default function NewCashExpenseModal({
  isOpen, onClose, siteId, sessionId, onSuccess
}: NewCashExpenseModalProps) {
  const supabase = createClient();
  const [loading, setLoading] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [sessionInfo, setSessionInfo] = useState<SessionInfo | null>(null);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    category: '',
    description: '',
    amount: '',
    notes: '',
    payment_method: 'Espèces'
  });

  useEffect(() => {
    if (isOpen) {
      loadCategories();
      if (sessionId) loadSessionInfo();
    }
  }, [isOpen, sessionId]);

  const loadCategories = async () => {
    try {
      const { data } = await supabase
        .from('expense_categories')
        .select('id, name, category_type')
        .eq('is_active', true)
        .order('name');
      setCategories(data || []);
    } catch (error) {
      console.error('Erreur chargement catégories:', error);
    }
  };

  // ✅ Charge le disponible en caisse pour l'afficher à l'utilisateur
  const loadSessionInfo = async () => {
    if (!sessionId) return;
    try {
      const { data: session } = await supabase
        .from('cash_sessions')
        .select('opening_float')
        .eq('id', sessionId)
        .maybeSingle();

      if (!session) return;

      const { data: payments } = await supabase
        .from('restaurant_payments')
        .select('amount')
        .eq('session_id', sessionId)
        .eq('method', 'CASH');

      const cashSales = (payments || []).reduce((s, p) => s + Number(p.amount), 0);

      const { data: expenses } = await supabase
        .from('expenses')
        .select('amount')
        .eq('site_id', siteId)
        .eq('subtype', 'Caisse')
        .eq('session_id', sessionId);

      const alreadySpent = (expenses || []).reduce((s, e) => s + Number(e.amount), 0);

      const available = Number(session.opening_float || 0) + cashSales - alreadySpent;

      setSessionInfo({
        opening_float: Number(session.opening_float || 0),
        cash_sales: cashSales,
        already_spent: alreadySpent,
        available,
      });
    } catch (err) {
      console.error('Erreur chargement session:', err);
    }
  };

  // ✅ handleSubmit corrigé — utilise l'appel RPC create_cash_expense
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!form.category || !form.description || !form.amount) {
      setError('Veuillez remplir tous les champs obligatoires.');
      return;
    }

    const amount = parseFloat(form.amount);
    if (!amount || amount <= 0) {
      setError('Le montant doit être supérieur à 0.');
      return;
    }

    if (!sessionId) {
      setError('⚠️ Aucune session de caisse ouverte. Ouvrez une session avant d\'enregistrer une dépense.');
      return;
    }

    setLoading(true);
    try {
      // ✅ APPEL RPC : contrôle serveur du disponible + insertion atomique
      const { data: expenseId, error: rpcError } = await supabase.rpc(
        'create_cash_expense',
        {
          p_site_id: siteId,
          p_session_id: sessionId,
          p_amount: amount,
          p_description: form.description.trim(),
          p_category: form.category,
          p_payment_method: form.payment_method,
          p_notes: form.notes || null,
        }
      );

      if (rpcError) {
        // Le message d'erreur vient directement du contrôle SQL
        // Ex: "Montant insuffisant en caisse. Disponible : 50000 FCFA, Demandé : 80000 FCFA, Manquant : 30000 FCFA"
        setError(rpcError.message);
        // 🔄 Recharger le disponible pour que l'utilisateur voie la valeur à jour
        await loadSessionInfo();
        return;
      }

      // ✅ Succès
      setForm({
        category: '',
        description: '',
        amount: '',
        notes: '',
        payment_method: 'Espèces'
      });

      onSuccess();
      onClose();
      alert('✅ Dépense de caisse enregistrée avec succès !');
    } catch (error: any) {
      console.error('Erreur création dépense:', error);
      setError(error.message || 'Erreur inconnue');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  // ✅ Désactiver le bouton si le montant dépasse le disponible
  const amountNum = parseFloat(form.amount || '0');
  const exceedsAvailable = sessionInfo !== null && amountNum > sessionInfo.available;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay">
      <div className="app-card-solid w-full max-w-md rounded-xl overflow-hidden max-h-[92vh] flex flex-col">

        {/* Header */}
        <div className="border-b border-[var(--app-border)] px-6 py-4 flex items-center justify-between flex-shrink-0">
          <h3 className="text-lg font-bold app-text flex items-center gap-2">
            <Wallet className="w-5 h-5 text-purple-600" />
            Nouvelle Dépense de Caisse
          </h3>
          <button
            onClick={onClose}
            className="hover:bg-[var(--app-card-hover)] p-2 rounded-lg transition-colors"
          >
            <X className="w-5 h-5 app-text-muted" />
          </button>
        </div>

        {/* Formulaire */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">

          {/* ✅ Bandeau disponible en caisse */}
          {sessionInfo && (
            <div className={`p-3 rounded-lg border-2 ${
              sessionInfo.available <= 0
                ? 'bg-red-50 border-red-300 text-red-900'
                : sessionInfo.available < 10000
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-emerald-50 border-emerald-300 text-emerald-900'
            }`}>
              <div className="text-xs font-medium mb-1 flex items-center gap-1">
                <Wallet className="w-3.5 h-3.5" />
                Disponible en caisse
              </div>
              <div className="text-2xl font-bold">
                {sessionInfo.available.toLocaleString('fr-FR')} FCFA
              </div>
              <div className="text-[10px] mt-1.5 opacity-80 flex flex-wrap gap-x-2">
                <span>Fond : {sessionInfo.opening_float.toLocaleString('fr-FR')} F</span>
                <span>· Ventes : +{sessionInfo.cash_sales.toLocaleString('fr-FR')} F</span>
                <span>· Dépenses : -{sessionInfo.already_spent.toLocaleString('fr-FR')} F</span>
              </div>
              {sessionInfo.available <= 0 && (
                <div className="text-xs font-semibold mt-2 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Aucun disponible — encaissez des ventes avant de dépenser.
                </div>
              )}
            </div>
          )}

          {/* Bandeau d'erreur */}
          {error && (
            <div className="bg-red-50 border border-red-300 text-red-900 p-3 rounded-lg text-xs whitespace-pre-line flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Catégorie */}
          <div>
            <label className="block text-sm font-medium app-text-secondary mb-2">
              Catégorie <span className="text-red-500">*</span>
            </label>
            <select
              value={form.category}
              onChange={(e) => setForm({...form, category: e.target.value})}
              className="w-full app-input px-3 py-2.5"
              required
            >
              <option value="">Sélectionner une catégorie</option>
              {categories.map(cat => (
                <option key={cat.id} value={cat.name}>{cat.name}</option>
              ))}
            </select>
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-medium app-text-secondary mb-2">
              Description <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={form.description}
              onChange={(e) => setForm({...form, description: e.target.value})}
              className="w-full app-input px-3 py-2.5"
              placeholder="Ex: Achat de fournitures, Retrait espèces, etc."
              required
            />
          </div>

          {/* Montant */}
          <div>
            <label className="block text-sm font-medium app-text-secondary mb-2">
              Montant (f CFA) <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              min="0"
              step="100"
              value={form.amount}
              onChange={(e) => setForm({...form, amount: e.target.value})}
              className={`w-full app-input px-3 py-2.5 text-lg font-bold ${
                exceedsAvailable ? 'border-red-400 bg-red-50' : ''
              }`}
              placeholder="0"
              required
            />
            {exceedsAvailable && (
              <p className="text-xs text-red-600 mt-1 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5" />
                Montant supérieur au disponible ({sessionInfo!.available.toLocaleString('fr-FR')} FCFA)
              </p>
            )}
          </div>

          {/* Notes */}
          <div>
            <label className="block text-sm font-medium app-text-secondary mb-2">
              Notes (optionnel)
            </label>
            <textarea
              value={form.notes}
              onChange={(e) => setForm({...form, notes: e.target.value})}
              className="w-full app-input px-3 py-2.5 resize-y"
              rows={2}
              placeholder="Détails supplémentaires..."
            />
          </div>

          {/* Mode de paiement */}
          <div>
            <label className="block text-sm font-medium app-text-secondary mb-2">
              Mode de paiement
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setForm({...form, payment_method: 'Espèces'})}
                className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border-2 font-medium text-sm transition-all ${
                  form.payment_method === 'Espèces'
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                    : 'border-[var(--app-border)] app-text-secondary hover:bg-[var(--app-card-hover)]'
                }`}
              >
                <Banknote className="w-4 h-4" />
                Espèces
              </button>
              <button
                type="button"
                onClick={() => setForm({...form, payment_method: 'Mobile Money'})}
                className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border-2 font-medium text-sm transition-all ${
                  form.payment_method === 'Mobile Money'
                    ? 'border-purple-500 bg-purple-50 text-purple-700'
                    : 'border-[var(--app-border)] app-text-secondary hover:bg-[var(--app-card-hover)]'
                }`}
              >
                <Smartphone className="w-4 h-4" />
                Mobile Money
              </button>
            </div>
            <div className="mt-2 flex items-start gap-1.5 text-xs text-amber-700 bg-amber-50 p-2 rounded-lg">
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
              <span>Pour les dépenses de caisse, utilisez "Espèces" pour déduire du solde de caisse</span>
            </div>
          </div>

          {/* Boutons d'action */}
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="flex-1 bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text border border-[var(--app-border)] font-semibold py-3 rounded-lg transition-colors"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={loading || exceedsAvailable || (sessionInfo !== null && sessionInfo.available <= 0)}
              className="flex-1 bg-purple-600 hover:bg-purple-700 disabled:bg-purple-400 disabled:cursor-not-allowed text-white font-semibold py-3 rounded-lg transition-colors flex items-center justify-center gap-2"
              title={
                exceedsAvailable
                  ? 'Montant supérieur au disponible en caisse'
                  : sessionInfo && sessionInfo.available <= 0
                    ? 'Aucun disponible en caisse'
                    : 'Enregistrer la dépense'
              }
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  Enregistrer la Dépense
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
