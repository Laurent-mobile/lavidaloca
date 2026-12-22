'use client';
import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { registerBankTransaction } from '@/lib/bank';
import { X, CreditCard, CheckCircle } from 'lucide-react';
import { checkMiniCashBalance, debitMiniCaisse } from '@/lib/miniCash';

interface SupplierOrder {
  id: string;
  order_number: string;
  supplier_id: string;
  suppliers?: { name: string };
  total_amount: number;
  payment_status?: string;
}

interface Props {
  siteId: string;
  order: SupplierOrder | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export default function SimplePaymentModal({ siteId, order, isOpen, onClose, onSuccess }: Props) {
  const supabase = createClient();
  const [loading, setLoading] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (isOpen && order) {
      setPaymentAmount(order.total_amount.toString());
      setReferenceNumber(`PAY-${Date.now().toString().slice(-13)}`);
    }
  }, [isOpen, order]);

  const handlePayment = async () => {
    if (!order) return;
    
    const amount = parseFloat(paymentAmount);
    if (!paymentAmount || amount <= 0) {
      alert('Veuillez saisir un montant valide');
      return;
    }

    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();

      // ✅ 1. VÉRIFICATION DU SOLDE DE LA MINI CAISSE
      const balanceCheck = await checkMiniCashBalance(supabase, siteId, amount);
      if (!balanceCheck.ok) {
        alert(`⚠️ SOLDE INSUFFISANT DANS LA MINI CAISSE !\n\n` +
              `Solde actuel : ${balanceCheck.balance.toLocaleString('fr-FR')} f CFA\n` +
              `Montant à payer : ${amount.toLocaleString('fr-FR')} f CFA\n` +
              `Déficit : ${balanceCheck.deficit.toLocaleString('fr-FR')} f CFA\n\n` +
              `Veuillez d'abord doter la mini caisse avant de régler ce fournisseur.`);
        setLoading(false);
        return; // ⛔ On bloque le paiement
      }

      // ✅ 2. DÉBIT DE LA MINI CAISSE
      const debitResult = await debitMiniCaisse(supabase, {
        siteId,
        amount,
        category: 'PAIEMENT_FOURNISSEUR',
        description: `Paiement commande ${order.order_number} - ${order.suppliers?.name}`,
        paymentMethod: paymentMethod === 'CASH' ? 'CASH' : paymentMethod,
        providerName: order.suppliers?.name,
        referenceNumber: referenceNumber,
        notes: notes,
        sourceTable: 'supplier_payments',
        userId: user?.id,
      });

      if (!debitResult.ok) {
        alert(`❌ Erreur lors du débit de la mini caisse : ${debitResult.error}`);
        setLoading(false);
        return;
      }

      // ✅ 3. LOGIQUE EXISTANTE (Mise à jour du statut et enregistrement du paiement)
      const newPaymentStatus = amount >= order.total_amount ? 'PAYÉ' : 'PARTIEL';
      
      const { error: updateError } = await supabase
        .from('supplier_orders')
        .update({ payment_status: newPaymentStatus })
        .eq('id', order.id);

      if (updateError) throw updateError;

      let newPaymentId = null;
      try {
        const { data, error } = await supabase.from('supplier_payments').insert({
          site_id: siteId,
          supplier_id: order.supplier_id,
          reference_number: referenceNumber,
          amount: amount,
          payment_method: paymentMethod,
          notes: notes,
          paid_by: user?.id,
          paid_at: new Date().toISOString(),
          order_ids: [order.id] // ✅ Ajouté pour lier la commande
        }).select('id').single();
        
        if (!error && data) {
          newPaymentId = data.id;
        }
      } catch (paymentTableError) {
        console.warn('Table supplier_payments non configurée, mais le statut a été mis à jour.');
      }

      // Gestion bancaire si nécessaire (virement/chèque)
      if (paymentMethod !== 'CASH') {
        const methodLabel = paymentMethod === 'BANK_TRANSFER' ? 'Virement' :
                            paymentMethod === 'CHECK' ? 'Chèque' :
                            paymentMethod === 'MOBILE_MONEY' ? 'Mobile Money' : 'Espèces';

        const bankResult = await registerBankTransaction({
          supabase,
          siteId,
          amount: amount,
          reference: referenceNumber || `PAY-${Date.now()}`,
          direction: 'EXPENSE',
          paymentMethod: methodLabel,
          counterparty: order.suppliers?.name || 'Fournisseur',
          description: `Paiement commande ${order.order_number} - ${order.suppliers?.name}`,
          transactionDate: new Date().toISOString().split('T')[0],
          sourceTable: 'supplier_payments',
          sourceId: newPaymentId || order.id,
          autoReconcile: false,
        });

        if (!bankResult.ok) {
          console.warn('⚠️ Le paiement est enregistré, mais la banque n\'a pas pu être mise à jour:', bankResult.error);
        }
      }

      alert(`✅ Paiement de ${amount.toLocaleString('fr-FR')} f CFA enregistré et débité de la mini caisse !\nNouveau solde mini caisse : ${debitResult.newBalance?.toLocaleString('fr-FR')} f CFA`);
      
      setPaymentAmount('');
      setNotes('');
      onSuccess();
      onClose();
    } catch (error: any) {
      console.error('Erreur paiement:', error);
      alert(`Erreur: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || !order) return null;

  const isFullyPaid = order.payment_status === 'PAYÉ' || order.payment_status === 'PAID';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay">
      <div className="app-card-solid w-full max-w-lg rounded-xl overflow-hidden">
        <div className="bg-gradient-to-r from-blue-600 to-blue-800 text-white px-6 py-4 flex items-center justify-between">
          <div>
            <h3 className="text-xl font-bold flex items-center gap-2">
              <CreditCard className="w-5 h-5" />
              Payer la commande
            </h3>
            <p className="text-sm text-blue-100">
              {order.order_number} • {order.suppliers?.name}
            </p>
          </div>
          <button onClick={onClose} className="hover:bg-white/20 p-2 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="bg-[var(--app-card-hover)] p-4 rounded-lg border border-[var(--app-border)]">
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm app-text-secondary">Montant total</span>
              <span className="text-xl font-bold app-text">{order.total_amount.toLocaleString('fr-FR')} f CFA</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm app-text-secondary">Statut actuel</span>
              <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                isFullyPaid ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
              }`}>
                {order.payment_status || 'Non payé'}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium app-text-secondary mb-2">Montant à payer (f CFA) *</label>
            <input
              type="number"
              value={paymentAmount}
              onChange={(e) => setPaymentAmount(e.target.value)}
              className="w-full app-input px-3 py-2"
              placeholder="0"
              max={order.total_amount}
            />
          </div>

          <div>
            <label className="block text-sm font-medium app-text-secondary mb-2">Mode de paiement *</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full app-input px-3 py-2"
            >
              <option value="CASH">💶 Espèces</option>
              <option value="BANK_TRANSFER">🏦 Virement bancaire</option>
              <option value="CHECK">📄 Chèque</option>
              <option value="MOBILE_MONEY">📱 Mobile Money</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium app-text-secondary mb-2">Numéro de référence *</label>
            <input
              type="text"
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              className="w-full app-input px-3 py-2"
              placeholder="Ex: CHQ-12345 ou VIR-9876"
              required
            />
            <p className="text-xs app-text-muted mt-1">
              ℹ️ Obligatoire pour le rapprochement bancaire.
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium app-text-secondary mb-2">Notes (optionnel)</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full app-input px-3 py-2"
              rows={2}
              placeholder="Notes sur ce paiement..."
            />
          </div>

          <div className="flex gap-3 pt-4 border-t border-[var(--app-border)]">
            <button
              onClick={onClose}
              disabled={loading}
              className="flex-1 bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text border border-[var(--app-border)] font-semibold py-3 rounded-lg disabled:opacity-50"
            >
              Annuler
            </button>
            <button
              onClick={handlePayment}
              disabled={loading}
              className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white font-semibold py-3 rounded-lg flex items-center justify-center gap-2 transition-colors"
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <CheckCircle className="w-5 h-5" />
                  Valider le paiement
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
