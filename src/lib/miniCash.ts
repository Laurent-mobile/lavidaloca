// src/lib/miniCash.ts
import { SupabaseClient } from '@supabase/supabase-js';

export interface DebitResult {
  ok: boolean;
  error?: string;
  newBalance?: number;
  expenseId?: string;
}

/**
 * Débite la mini caisse de manière atomique.
 * Utilisé par TOUS les modules (fournisseurs, maintenance, salaires, etc.)
 */
export async function debitMiniCaisse(
  supabase: SupabaseClient,
  params: {
    siteId: string;
    amount: number;
    category: string;
    description: string;
    paymentMethod: string;
    providerName?: string;
    referenceNumber?: string;
    notes?: string;
    sourceTable?: string;
    sourceId?: string;
    userId?: string;
    impactStock?: boolean;
    stockItemId?: string;
    stockQuantity?: number;
  }
): Promise<DebitResult> {
  try {
    // 1. Vérifier le solde actuel
    const { data: balanceData } = await supabase.rpc('get_mini_cash_balance', {
      p_site_id: params.siteId,
    });
    const currentBalance = Number(balanceData) || 0;

    if (currentBalance < params.amount) {
      return {
        ok: false,
        error: `Solde insuffisant ! Solde actuel : ${currentBalance.toLocaleString('fr-FR')} fcfa — Montant demandé : ${params.amount.toLocaleString('fr-FR')} fcfa. Veuillez d'abord doter la mini caisse.`,
      };
    }

    // 2. Insérer la dépense
    const { data: expense, error: expErr } = await supabase
      .from('mini_cash_expenses')
      .insert({
        site_id: params.siteId,
        expense_date: new Date().toISOString().split('T')[0],
        category: params.category,
        description: params.description,
        amount: params.amount,
        payment_method: params.paymentMethod,
        provider_name: params.providerName || null,
        receipt_number: params.referenceNumber || null,
        impact_stock: params.impactStock || false,
        stock_item_id: params.impactStock ? params.stockItemId : null,
        stock_quantity: params.impactStock ? params.stockQuantity : null,
        notes: params.notes || null,
        created_by: params.userId,
      })
      .select('id')
      .single();

    if (expErr) throw expErr;

    // 3. Gestion stock si demandé
    if (params.impactStock && params.stockItemId && params.stockQuantity) {
      const { data: item } = await supabase
        .from('stock_items')
        .select('id, name, current_stock, unit')
        .eq('id', params.stockItemId)
        .single();

      if (item) {
        const newStock = Number(item.current_stock || 0) + Number(params.stockQuantity);
        await supabase
          .from('stock_items')
          .update({ current_stock: newStock })
          .eq('id', item.id);

        await supabase.from('stock_movements').insert({
          site_id: params.siteId,
          stock_item_id: item.id,
          movement_type: 'IN',
          quantity: Number(params.stockQuantity),
          reason: `Achat via mini caisse: ${params.description}`,
          performed_by: params.userId,
        });
      }
    }

    // 4. Calculer le nouveau solde
    const newBalance = currentBalance - params.amount;

    return {
      ok: true,
      newBalance,
      expenseId: expense.id,
    };
  } catch (e: any) {
    return { ok: false, error: e.message || 'Erreur inconnue' };
  }
}

/**
 * Vérifie si la mini caisse a assez de fonds pour une opération.
 */
export async function checkMiniCashBalance(
  supabase: SupabaseClient,
  siteId: string,
  amount: number
): Promise<{ ok: boolean; balance: number; deficit: number }> {
  const { data: balanceData } = await supabase.rpc('get_mini_cash_balance', {
    p_site_id: siteId,
  });
  const balance = Number(balanceData) || 0;
  return {
    ok: balance >= amount,
    balance,
    deficit: Math.max(0, amount - balance),
  };
}
