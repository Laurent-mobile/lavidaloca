'use client';
import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { X, CheckCircle, Edit3, CreditCard, AlertCircle, Banknote, Smartphone, Building2, FileCheck, Info, Trash2 } from 'lucide-react';

interface Employee {
  id: string;
  first_name: string;
  last_name: string;
  matricule?: string;
  role?: string;
  department?: string;
  base_salary?: number;
}

interface Payslip {
  id?: string;
  employee_id: string;
  period_month: number;
  period_year: number;
  base_salary: number;
  bonuses: number;
  deductions: number;
  advances: number;
  net_salary: number;
  status: string;
  payment_method?: string;
  payment_reference?: string;
  payment_date?: string;
  paid_by?: string;
  notes?: string;
}

interface Props {
  siteId: string;
  employee: Employee | null;
  periodMonth: number;
  periodYear: number;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

const MONTHS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

const PAYMENT_METHODS = [
  { value: 'CASH', label: 'Espèces', icon: Banknote, color: 'emerald', placeholder: '', requiresRef: false },
  { value: 'MOBILE_MONEY', label: 'Mobile Money', icon: Smartphone, color: 'purple', placeholder: 'Ex: OM-2026-12-001', requiresRef: true },
  { value: 'BANK_TRANSFER', label: 'Virement bancaire', icon: Building2, color: 'blue', placeholder: 'Ex: VIR-2026-12-001', requiresRef: true },
  { value: 'CHECK', label: 'Chèque', icon: FileCheck, color: 'amber', placeholder: 'Ex: CHQ-2026-001234', requiresRef: true },
];

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: 'Espèces',
  MOBILE_MONEY: 'Mobile Money',
  BANK_TRANSFER: 'Virement bancaire',
  CHECK: 'Chèque',
};

export default function PayslipPreviewModal({ siteId, employee, periodMonth, periodYear, isOpen, onClose, onSuccess }: Props) {
  const supabase = createClient();
  const [loading, setLoading] = useState(false);
  const [payslip, setPayslip] = useState<Payslip | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [bonuses, setBonuses] = useState('0');
  const [deductions, setDeductions] = useState('0');
  const [advances, setAdvances] = useState('0');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [paymentReference, setPaymentReference] = useState('');
  const [error, setError] = useState('');
  const [miniCashBalance, setMiniCashBalance] = useState<number | null>(null);

  useEffect(() => {
    if (isOpen && employee) {
      loadExistingPayslip();
      setError('');
    }
  }, [isOpen, employee]);

  const loadExistingPayslip = async () => {
    if (!employee) return;
    try {
      const { data } = await supabase
        .from('employee_payslips')
        .select('*')
        .eq('employee_id', employee.id)
        .eq('period_month', periodMonth)
        .eq('period_year', periodYear)
        .maybeSingle();

      if (data) {
        setPayslip(data);
        setBonuses(data.bonuses.toString());
        setDeductions(data.deductions.toString());
        setAdvances(data.advances.toString());
        setNotes(data.notes || '');
        setPaymentMethod(data.payment_method || 'CASH');
        setPaymentReference(data.payment_reference || '');
        setIsEditing(data.status === 'DRAFT');
      } else {
        setPayslip({
          employee_id: employee.id,
          period_month: periodMonth,
          period_year: periodYear,
          base_salary: employee.base_salary || 0,
          bonuses: 0,
          deductions: 0,
          advances: 0,
          net_salary: employee.base_salary || 0,
          status: 'DRAFT'
        });
        setBonuses('0');
        setDeductions('0');
        setAdvances('0');
        setPaymentMethod('CASH');
        setPaymentReference('');
        setIsEditing(true);
      }

      // ✅ Charger le solde mini caisse pour validation espèces/mobile money
      const { data: bal } = await supabase.rpc('get_mini_cash_balance', { p_site_id: siteId });
      setMiniCashBalance(Number(bal) || 0);
    } catch (error) {
      console.error('Erreur chargement bulletin:', error);
    }
  };

  const calculateNetSalary = () => {
    const base = employee?.base_salary || 0;
    const bon = parseFloat(bonuses) || 0;
    const ded = parseFloat(deductions) || 0;
    const adv = parseFloat(advances) || 0;
    return base + bon - ded - adv;
  };

const handleSaveDraft = async () => {
  if (!employee || !payslip) return;
  setLoading(true);
  setError('');
  try {
    // ✅ Récupérer l'utilisateur connecté
    const { data: { user } } = await supabase.auth.getUser();

    const netSalary = calculateNetSalary();
    const payslipData: any = {
      site_id: siteId,
      employee_id: employee.id,
      period_month: periodMonth,
      period_year: periodYear,
      base_salary: employee.base_salary || 0,
      bonuses: parseFloat(bonuses) || 0,
      deductions: parseFloat(deductions) || 0,
      advances: parseFloat(advances) || 0,
      net_salary: netSalary,
      status: 'DRAFT',   // ✅ Brouillon, PAS 'PAID'
      payment_method: paymentMethod,
      payment_reference: paymentReference.trim() || null,
      paid_by: user?.id || null,   // ✅ 'user' est maintenant défini
      notes: notes
    };

    const { error: err } = payslip.id
      ? await supabase.from('employee_payslips').update(payslipData).eq('id', payslip.id)
      : await supabase.from('employee_payslips').insert(payslipData).select().single();

    if (err) throw err;

    alert('✅ Brouillon sauvegardé !');
    onSuccess();
    onClose();
  } catch (err: any) {
    console.error('Erreur sauvegarde:', err);
    setError(err.message);
  } finally {
    setLoading(false);
  }
};

const handleValidateAndPay = async () => {
  if (!employee || !payslip) return;
  setError('');

  const methodConfig = PAYMENT_METHODS.find(m => m.value === paymentMethod);
  if (!methodConfig) {
    setError('Mode de paiement invalide.');
    return;
  }

  if (methodConfig.requiresRef && !paymentReference.trim()) {
    setError(`⚠️ La référence est obligatoire pour le mode "${methodConfig.label}".`);
    return;
  }

  const netSalary = calculateNetSalary();

  // ✅ Vérification solde mini caisse
  if (paymentMethod === 'CASH' || paymentMethod === 'MOBILE_MONEY') {
    const { data: bal } = await supabase.rpc('get_mini_cash_balance', { p_site_id: siteId });
    const currentBalance = Number(bal) || 0;
    if (netSalary > currentBalance) {
      setError(
        `⚠️ Solde insuffisant dans la mini caisse.\n` +
        `Solde actuel : ${currentBalance.toLocaleString('fr-FR')} f CFA\n` +
        `Montant à payer : ${netSalary.toLocaleString('fr-FR')} f CFA\n` +
        `Déficit : ${(netSalary - currentBalance).toLocaleString('fr-FR')} f CFA\n\n` +
        `Veuillez d'abord doter la caisse ou changer le mode de paiement.`
      );
      return;
    }
  }

  setLoading(true);
  try {
    const { data: { user } } = await supabase.auth.getUser();
    const methodLabel = PAYMENT_METHOD_LABELS[paymentMethod] || paymentMethod;

    // ✅ P1 : Vérifier qu'un compte bancaire actif existe pour chèque/virement
    let bankAccountId: string | null = null;
    if (paymentMethod === 'CHECK' || paymentMethod === 'BANK_TRANSFER') {
      const { data: bankAccount, error: bankErr } = await supabase
        .from('bank_accounts')
        .select('id, bank_name, current_balance')   // ✅ Colonnes valides
        .eq('site_id', siteId)
        .eq('is_active', true)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (bankErr) {
        console.error('Erreur chargement compte bancaire:', bankErr);
        setError(`⚠️ Erreur lors du chargement du compte bancaire : ${bankErr.message}`);
        setLoading(false);
        return;
      }

      if (!bankAccount) {
        setError('⚠️ Aucun compte bancaire actif trouvé pour ce site. Configurez un compte bancaire avant de payer par chèque ou virement.');
        setLoading(false);
        return;
      }
      bankAccountId = bankAccount.id;
    }

    // 1. SAUVEGARDER LE BULLETIN
    const payslipData: any = {
      site_id: siteId,
      employee_id: employee.id,
      period_month: periodMonth,
      period_year: periodYear,
      base_salary: employee.base_salary || 0,
      bonuses: parseFloat(bonuses) || 0,
      deductions: parseFloat(deductions) || 0,
      advances: parseFloat(advances) || 0,
      net_salary: netSalary,
      status: 'PAID',
      payment_method: paymentMethod,
      payment_reference: paymentReference.trim() || null,
      payment_date: new Date().toISOString(),
      paid_by: user?.id,
      notes: notes
    };

    let payslipId: string = payslip.id || '';
    let savedPayslip: any;

    if (payslip.id) {
      const { error: err, data } = await supabase
        .from('employee_payslips')
        .update(payslipData)
        .eq('id', payslip.id)
        .select()
        .single();
      if (err) throw err;
      savedPayslip = data;
      payslipId = data.id;
    } else {
      const { error: err, data } = await supabase
        .from('employee_payslips')
        .insert(payslipData)
        .select()
        .single();
      if (err) throw err;
      savedPayslip = data;
      payslipId = data.id;
    }
// ✅ Garantir que payslipId est bien défini avant les insertions suivantes
    if (!payslipId) {
      throw new Error('Impossible de récupérer l\'ID du bulletin de paie après sauvegarde.');
    }
    // 2. CRÉER LA DÉPENSE ASSOCIÉE
    const description = `Salaire ${employee.first_name} ${employee.last_name} — ${MONTHS[periodMonth - 1]} ${periodYear}` +
      (paymentReference.trim() ? ` (${methodLabel} n° ${paymentReference.trim()})` : '');

    // --- A. CHÈQUE / VIREMENT → BANQUE ---
    if (paymentMethod === 'CHECK' || paymentMethod === 'BANK_TRANSFER') {
      const { data: existingTx } = await supabase
        .from('bank_transactions')
        .select('id')
        .eq('source_table', 'employee_payslips')
        .eq('source_id', payslipId)
        .maybeSingle();

      if (!existingTx) {
        const { error: txErr } = await supabase
          .from('bank_transactions')
          .insert({
            site_id: siteId,
            bank_account_id: bankAccountId,
            reference: paymentReference.trim() || `SAL-${payslipId.slice(0, 8)}`,
            transaction_type: paymentMethod === 'CHECK' ? 'CHECK' : 'TRANSFER',
            direction: 'EXPENSE',
            amount: netSalary,
            counterparty: `${employee.first_name} ${employee.last_name}`,
            description,
            transaction_date: new Date().toISOString().split('T')[0],
            status: 'RECONCILED',
            reconciled_at: new Date().toISOString(),
            source_table: 'employee_payslips',
            source_id: payslipId,
            notes: `Paiement salaire ${MONTHS[periodMonth - 1]} ${periodYear} - ${methodLabel}`,
          });

        if (txErr) {
          console.error('⚠️ Impossible de créer la transaction bancaire:', txErr.message);
          // ⚠️ On NE continue PAS : on remonte l'erreur pour ne pas laisser le bulletin PAID sans transaction
          throw new Error(`Transaction bancaire : ${txErr.message}`);
        }

        // ✅ DÉBITER LE SOLDE BANCAIRE
        const { data: account } = await supabase
          .from('bank_accounts')
          .select('current_balance')
          .eq('id', bankAccountId)
          .single();

        if (account) {
          const newBalance = Number(account.current_balance) - netSalary;
          const { error: updErr } = await supabase
            .from('bank_accounts')
            .update({ current_balance: newBalance })
            .eq('id', bankAccountId);
          if (updErr) {
            console.warn('⚠️ Solde bancaire non mis à jour:', updErr.message);
          }
        }
      }
    }

    // --- B. ESPÈCES / MOBILE MONEY → MINI CAISSE ---
    if (paymentMethod === 'CASH' || paymentMethod === 'MOBILE_MONEY') {
      const { data: existingExp } = await supabase
        .from('mini_cash_expenses')
        .select('id')
        .eq('source_table', 'employee_payslips')
        .eq('source_id', payslipId)
        .maybeSingle();

      if (!existingExp) {
        const { error: expErr } = await supabase
          .from('mini_cash_expenses')
          .insert({
            site_id: siteId,
            amount: netSalary,
            category: 'Salaires',
            description,
            expense_date: new Date().toISOString().split('T')[0],
            payment_method: paymentMethod === 'CASH' ? 'Espèces' : 'Mobile Money',
            provider_name: `${employee.first_name} ${employee.last_name}`,
            source_table: 'employee_payslips',
            source_id: payslipId,
            auto_generated: true,
            expense_category: 'SALAIRE',
            expense_payment_method: paymentMethod,
            expense_reference: paymentReference.trim() || null,
            notes: `Paiement salaire ${MONTHS[periodMonth - 1]} ${periodYear} - ${methodLabel}`,
          });

        if (expErr) {
          console.error('⚠️ Impossible de créer la dépense mini caisse:', expErr.message);
          throw new Error(`Dépense mini caisse : ${expErr.message}`);
        }
      }
    }

    // 3. ALERTE DE SUCCÈS
    const impactLabel =
      paymentMethod === 'CHECK' || paymentMethod === 'BANK_TRANSFER'
        ? '💳 Déduit de la banque'
        : '💵 Déduit de la mini caisse';

    alert(
      `✅ Paie validée et payée !\n\n` +
      `💰 Net: ${netSalary.toLocaleString('fr-FR')} f CFA\n` +
      `💳 Mode: ${methodLabel}` +
      (paymentReference.trim() ? `\n📝 Référence: ${paymentReference.trim()}` : '') +
      `\n\n${impactLabel}`
    );
    onSuccess();
    onClose();
  } catch (err: any) {
    console.error('Erreur paiement:', err);
    setError(err.message);
  } finally {
    setLoading(false);
  }
};

  // ✅ P1 : Annulation avec vérification des erreurs
  const handleCancelPayment = async (payslip: Payslip) => {
  if (!payslip.id) return;
  if (!confirm('Annuler ce paiement de salaire ? Les dépenses associées (banque ou mini caisse) seront supprimées.')) return;

  setLoading(true);
  setError('');
  try {
    // 0. Récupérer la transaction bancaire avant suppression (pour recréditer le solde)
    const { data: existingTx } = await supabase
      .from('bank_transactions')
      .select('id, bank_account_id, amount, transaction_type')
      .eq('source_table', 'employee_payslips')
      .eq('source_id', payslip.id)
      .maybeSingle();

    // 1. Annuler le bulletin
    const { error: e1 } = await supabase
      .from('employee_payslips')
      .update({ status: 'CANCELLED', payment_date: null, paid_by: null })
      .eq('id', payslip.id);
    if (e1) throw new Error(`Bulletin : ${e1.message}`);

    // 2. Supprimer la transaction bancaire
    const { error: e2 } = await supabase
      .from('bank_transactions')
      .delete()
      .eq('source_table', 'employee_payslips')
      .eq('source_id', payslip.id);
    if (e2) throw new Error(`Transaction bancaire : ${e2.message}`);

    // ✅ 2bis. Recréditer le solde bancaire si la transaction était un débit
    if (existingTx && existingTx.bank_account_id) {
      const { data: account } = await supabase
        .from('bank_accounts')
        .select('current_balance')
        .eq('id', existingTx.bank_account_id)
        .single();
      if (account) {
        const newBalance = Number(account.current_balance) + Number(existingTx.amount);
        await supabase
          .from('bank_accounts')
          .update({ current_balance: newBalance })
          .eq('id', existingTx.bank_account_id);
      }
    }

    // 3. Supprimer la dépense mini caisse
    const { error: e3 } = await supabase
      .from('mini_cash_expenses')
      .delete()
      .eq('source_table', 'employee_payslips')
      .eq('source_id', payslip.id);
    if (e3) throw new Error(`Dépense mini caisse : ${e3.message}`);

    alert('✅ Paiement annulé. Dépenses associées supprimées.');
    onSuccess();
    onClose();
  } catch (err: any) {
    console.error('Erreur annulation:', err);
    setError(`Erreur lors de l'annulation : ${err.message}`);
  } finally {
    setLoading(false);
  }
};

  if (!isOpen || !employee) return null;

  const netSalary = calculateNetSalary();
  const currentMethod = PAYMENT_METHODS.find(m => m.value === paymentMethod);
  const CurrentIcon = currentMethod?.icon || Banknote;
  const isPaid = payslip?.status === 'PAID';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay">
      <div className="app-card-solid w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-xl">

        <div className="bg-gradient-to-r from-indigo-600 to-purple-700 text-white px-6 py-4 flex items-center justify-between sticky top-0 z-10">
          <div>
            <h3 className="text-xl font-bold">Bulletin de Paie</h3>
            <p className="text-sm text-indigo-100">{employee.first_name} {employee.last_name} • {MONTHS[periodMonth - 1]} {periodYear}</p>
          </div>
          <button onClick={onClose} className="hover:bg-white/20 p-2 rounded-lg"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-6 space-y-6">
          {payslip?.status && (
            <div className={`p-3 rounded-lg flex items-center gap-2 ${
              payslip.status === 'PAID' ? 'bg-emerald-50 text-emerald-800' :
              payslip.status === 'VALIDATED' ? 'bg-blue-50 text-blue-800' :
              payslip.status === 'CANCELLED' ? 'bg-red-50 text-red-800' :
              'bg-amber-50 text-amber-800'
            }`}>
              <AlertCircle className="w-5 h-5" />
              <span className="font-medium">
                Statut: {payslip.status === 'DRAFT' ? 'Brouillon' :
                         payslip.status === 'VALIDATED' ? 'Validé' :
                         payslip.status === 'PAID' ? 'Payé' :
                         payslip.status === 'CANCELLED' ? 'Annulé' : payslip.status}
              </span>
              {payslip.status === 'PAID' && payslip.payment_method && (
                <span className="ml-auto text-xs bg-white px-2 py-1 rounded-full border border-emerald-200">
                  💳 {PAYMENT_METHOD_LABELS[payslip.payment_method] || payslip.payment_method}
                </span>
              )}
            </div>
          )}

          {/* ✅ Bandeau d'erreur */}
          {error && (
            <div className="bg-red-50 border border-red-300 text-red-900 p-3 rounded-lg text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span className="whitespace-pre-line">{error}</span>
              <button onClick={() => setError('')} className="ml-auto font-bold hover:text-red-700">✕</button>
            </div>
          )}

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-[var(--app-card-hover)] p-4 rounded-lg">
            <div>
              <div className="text-xs app-text-muted">Matricule</div>
              <div className="font-semibold app-text">{employee.matricule || 'N/A'}</div>
            </div>
            <div>
              <div className="text-xs app-text-muted">Poste</div>
              <div className="font-semibold app-text">{employee.role || 'N/A'}</div>
            </div>
            <div>
              <div className="text-xs app-text-muted">Département</div>
              <div className="font-semibold app-text">{employee.department || 'N/A'}</div>
            </div>
            <div>
              <div className="text-xs app-text-muted">Salaire de base</div>
              <div className="font-bold text-indigo-600">{(employee.base_salary || 0).toLocaleString('fr-FR')} f CFA</div>
            </div>
          </div>

          <div className="border border-[var(--app-border)] rounded-lg overflow-hidden">
            <table className="w-full">
              <thead className="bg-[var(--app-card-hover)]">
                <tr>
                  <th className="px-4 py-3 text-left app-text">Élément</th>
                  <th className="px-4 py-3 text-right app-text">Montant</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--app-border)]">
                <tr>
                  <td className="px-4 py-3 font-medium app-text">Salaire de base</td>
                  <td className="px-4 py-3 text-right font-bold app-text">{(employee.base_salary || 0).toLocaleString('fr-FR')} f CFA</td>
                </tr>
                <tr className="bg-emerald-50">
                  <td className="px-4 py-3">
                    <label className="text-emerald-700 font-medium">Primes</label>
                    {isEditing && <input type="number" value={bonuses} onChange={(e) => setBonuses(e.target.value)} className="ml-2 w-32 app-input px-2 py-1 text-sm" />}
                  </td>
                  <td className="px-4 py-3 text-right text-emerald-600 font-bold">+{(parseFloat(bonuses) || 0).toLocaleString('fr-FR')} f CFA</td>
                </tr>
                <tr className="bg-red-50">
                  <td className="px-4 py-3">
                    <label className="text-red-700 font-medium">Déductions</label>
                    {isEditing && <input type="number" value={deductions} onChange={(e) => setDeductions(e.target.value)} className="ml-2 w-32 app-input px-2 py-1 text-sm" />}
                  </td>
                  <td className="px-4 py-3 text-right text-red-600 font-bold">-{(parseFloat(deductions) || 0).toLocaleString('fr-FR')} f CFA</td>
                </tr>
                <tr className="bg-amber-50">
                  <td className="px-4 py-3">
                    <label className="text-amber-700 font-medium">Avances</label>
                    {isEditing && <input type="number" value={advances} onChange={(e) => setAdvances(e.target.value)} className="ml-2 w-32 app-input px-2 py-1 text-sm" />}
                  </td>
                  <td className="px-4 py-3 text-right text-amber-600 font-bold">-{(parseFloat(advances) || 0).toLocaleString('fr-FR')} f CFA</td>
                </tr>
                <tr className="bg-indigo-100">
                  <td className="px-4 py-3 text-lg font-bold text-indigo-900">NET À PAYER</td>
                  <td className="px-4 py-3 text-right text-2xl font-bold text-indigo-700">{netSalary.toLocaleString('fr-FR')} f CFA</td>
                </tr>
              </tbody>
            </table>
          </div>

          {isEditing && (
            <div className="space-y-4">
              <h4 className="font-bold app-text flex items-center gap-2">
                <CreditCard className="w-5 h-5" /> Mode de paiement
              </h4>

              <div>
                <label className="block text-sm font-medium app-text-secondary mb-2">Mode *</label>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  {PAYMENT_METHODS.map(m => {
                    const Icon = m.icon;
                    const isActive = paymentMethod === m.value;
                    return (
                      <button
                        key={m.value}
                        type="button"
                        onClick={() => { setPaymentMethod(m.value); setError(''); }}
                        className={`p-3 rounded-lg border-2 text-xs font-semibold flex flex-col items-center gap-1.5 transition-all ${
                          isActive
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                            : 'border-[var(--app-border)] app-text-secondary hover:bg-[var(--app-card-hover)]'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                        {m.label}
                        {m.requiresRef && (
                          <span className={`text-[9px] px-1.5 py-0.5 rounded-full ${isActive ? 'bg-indigo-600 text-white' : 'bg-[var(--app-border)] app-text-muted'}`}>
                            réf. requise
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {currentMethod?.requiresRef && (
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-2">
                    {paymentMethod === 'CHECK' ? 'N° du chèque *' :
                     paymentMethod === 'MOBILE_MONEY' ? 'Référence transaction mobile *' :
                     'Référence du virement *'}
                  </label>
                  <input
                    type="text"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    className="w-full app-input px-3 py-2"
                    placeholder={currentMethod.placeholder}
                    required
                  />
                  <p className="text-[10px] app-text-muted mt-1 flex items-center gap-1">
                    <Info className="w-3 h-3" />
                    {paymentMethod === 'CHECK' && 'Le numéro du chèque émis pour ce salaire.'}
                    {paymentMethod === 'MOBILE_MONEY' && 'L\'identifiant de la transaction (Orange Money, MTN MoMo, etc.).'}
                    {paymentMethod === 'BANK_TRANSFER' && 'La référence du virement bancaire.'}
                  </p>
                </div>
              )}

              {!currentMethod?.requiresRef && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs text-emerald-800 flex items-start gap-2">
                  <Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                  <span>Le paiement en <b>espèces</b> ne nécessite pas de référence. Le paiement sera enregistré avec la date et le caissier.</span>
                </div>
              )}

              {/* ✅ P2 : Info solde mini caisse si espèces/mobile money */}
              {(paymentMethod === 'CASH' || paymentMethod === 'MOBILE_MONEY') && miniCashBalance !== null && (
                <div className={`border rounded-lg p-3 text-xs flex items-start gap-2 ${
                  netSalary > miniCashBalance
                    ? 'bg-red-50 border-red-300 text-red-800'
                    : 'bg-blue-50 border-blue-200 text-blue-800'
                }`}>
                  <Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                  <div>
                    <div><b>Solde mini caisse actuel :</b> {miniCashBalance.toLocaleString('fr-FR')} f CFA</div>
                    <div><b>Net à payer :</b> {netSalary.toLocaleString('fr-FR')} f CFA</div>
                    {netSalary > miniCashBalance ? (
                      <div className="font-bold mt-1">⚠️ Solde insuffisant — déficit de {(netSalary - miniCashBalance).toLocaleString('fr-FR')} f CFA</div>
                    ) : (
                      <div className="mt-1">✅ Solde suffisant — restera {(miniCashBalance - netSalary).toLocaleString('fr-FR')} f CFA après paiement</div>
                    )}
                  </div>
                </div>
              )}

              {/* ✅ Info compte bancaire si chèque/virement */}
              {(paymentMethod === 'CHECK' || paymentMethod === 'BANK_TRANSFER') && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-800 flex items-start gap-2">
                  <Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                  <span>Le paiement sera <b>déduit du compte bancaire actif</b> du site. La transaction bancaire sera créée automatiquement avec le statut <b>RAPPROCHÉ</b>.</span>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium app-text-secondary mb-2">Notes</label>
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full app-input px-3 py-2" rows={2} placeholder="Notes supplémentaires..." />
              </div>
            </div>
          )}

          <div className="flex gap-3 pt-4 border-t border-[var(--app-border)]">
            <button onClick={onClose} disabled={loading}
              className="flex-1 bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text border border-[var(--app-border)] font-semibold py-3 rounded-lg transition-colors">
              Fermer
            </button>
            {isEditing && payslip?.status !== 'PAID' && (
              <>
                <button onClick={handleSaveDraft} disabled={loading}
                  className="flex-1 bg-amber-500 hover:bg-amber-600 text-white font-semibold py-3 rounded-lg flex items-center justify-center gap-2">
                  <Edit3 className="w-5 h-5" /> Sauvegarder brouillon
                </button>
                <button onClick={handleValidateAndPay} disabled={loading}
                  className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-3 rounded-lg flex items-center justify-center gap-2">
                  <CheckCircle className="w-5 h-5" /> Valider et payer
                </button>
              </>
            )}
            {/* ✅ P1 : Bouton annuler paiement */}
            {isPaid && (
              <button onClick={() => handleCancelPayment(payslip!)} disabled={loading}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white font-semibold py-3 rounded-lg flex items-center justify-center gap-2">
                <Trash2 className="w-5 h-5" /> Annuler le paiement
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
