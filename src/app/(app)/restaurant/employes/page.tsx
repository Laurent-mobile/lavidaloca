'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  Users, Clock, DollarSign, Calendar, Plus, Download,
  Search, Filter, Eye, Edit2, Trash2, CheckCircle, X,
  UserCheck, UserX, FileText, Printer, Calculator, Save,
  Phone, Mail, Briefcase, AlertCircle, TrendingUp
} from 'lucide-react';
import PayrollDetailModal from './components/PayrollDetailModal';
import PayslipPreviewModal from './components/PayslipPreviewModal';

interface Employee {
  id: string;
  first_name: string;
  last_name: string;
  phone?: string;
  email?: string;
  role: string;
  hire_date?: string;
  salary?: number;
  is_active?: boolean;
  notes?: string;
  created_at?: string;
}

interface Attendance {
  id: string;
  employee_id: string;
  date: string;
  check_in: string;
  check_out?: string;
  status: 'PRESENT' | 'ABSENT' | 'LATE';
  restaurant_employees?: { first_name: string; last_name: string };
}

interface Payroll {
  id: string;
  period_start: string;
  period_end: string;
  total_amount: number;
  employee_count: number;
  status: 'PAID' | 'PENDING';
  created_at: string;
}

const MONTHS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

export default function GestionEmployesPage() {
  const supabase = createClient();
  const [siteId, setSiteId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'list' | 'attendance' | 'payroll' | 'leave'>('list');

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [payrolls, setPayrolls] = useState<Payroll[]>([]);
  const [showPayPeriodModal, setShowPayPeriodModal] = useState(false);
  const [payingPayroll, setPayingPayroll] = useState<Payroll | null>(null);
  const [payMethod, setPayMethod] = useState('BANK_TRANSFER');
  const [payReference, setPayReference] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [stats, setStats] = useState({
    activeEmployees: 0,
    monthlySalary: 0,
    bonuses: 0,
    deductions: 0,
    advances: 0,
    presentToday: 0,
    absentToday: 0,
    lateThisMonth: 0
  });

  const [showNewEmployeeModal, setShowNewEmployeeModal] = useState(false);
  const [showAttendanceModal, setShowAttendanceModal] = useState(false);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [showPayrollModal, setShowPayrollModal] = useState(false);
  const [showPayrollDetailModal, setShowPayrollDetailModal] = useState(false);
  const [selectedPayroll, setSelectedPayroll] = useState<Payroll | null>(null);
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
  const [showEmployeeDetailModal, setShowEmployeeDetailModal] = useState(false);
  const [showPayslipModal, setShowPayslipModal] = useState(false);
  const [selectedEmployeeForPayslip, setSelectedEmployeeForPayslip] = useState<any>(null);
  const [selectedPeriodMonth, setSelectedPeriodMonth] = useState(new Date().getMonth() + 1);
  const [selectedPeriodYear, setSelectedPeriodYear] = useState(new Date().getFullYear());

  const [newEmployeeForm, setNewEmployeeForm] = useState({
    first_name: '',
    last_name: '',
    role: '',
    phone: '',
    email: '',
    hire_date: '',
    salary: 0,
    notes: '',
    is_active: true
  });

  const [newAttendanceForm, setNewAttendanceForm] = useState({
    employee_id: '',
    date: new Date().toISOString().split('T')[0],
    check_in: '',
    check_out: '',
    status: 'PRESENT' as const
  });

  const [newLeaveForm, setNewLeaveForm] = useState({
    employee_id: '',
    leave_type: 'CONGE_ANNUEL',
    start_date: '',
    end_date: '',
    reason: ''
  });

  const [payrollPeriod, setPayrollPeriod] = useState({
    start_date: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0],
    end_date: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).toISOString().split('T')[0]
  });
  const [showPayrollDetail, setShowPayrollDetail] = useState(false);
  const [selectedPayrollDetail, setSelectedPayrollDetail] = useState<any>(null);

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
      loadEmployees();
      loadAttendance();
      loadPayrolls();
    }
  }, [siteId, activeTab]);

  const handleViewPayrollDetails = async (payroll: any) => {
    try {
      const startDate = new Date(payroll.period_start);
      const periodMonth = startDate.getMonth() + 1;
      const periodYear = startDate.getFullYear();

      const { data: payslips, error } = await supabase
        .from('employee_payslips')
        .select('*')
        .eq('site_id', siteId)
        .eq('period_month', periodMonth)
        .eq('period_year', periodYear);

      if (error) throw error;

      const payslipMap = new Map<string, any>();
      payslips?.forEach(p => payslipMap.set(p.employee_id, p));

      let totalBrut = 0;
      let totalDeductions = 0;
      let totalNet = 0;

      const employeesData = employees
        .filter(emp => emp.is_active !== false)
        .map(emp => {
          const payslip = payslipMap.get(emp.id);
          const baseSalary = payslip ? payslip.base_salary : (emp.salary || 0);
          const bonuses = payslip?.bonuses || 0;
          const deductions = payslip?.deductions || 0;
          const advances = payslip?.advances || 0;
          const netSalary = payslip ? payslip.net_salary : (emp.salary || 0);

          totalBrut += baseSalary + bonuses;
          totalDeductions += deductions + advances;
          totalNet += netSalary;

          return {
            employee_id: emp.id,
            employee_name: `${emp.first_name} ${emp.last_name}`,
            employee_matricule: `EMP${emp.id.slice(0, 8)}`,
            base_salary: baseSalary,
            overtime_hours: 0,
            overtime_amount: 0,
            bonuses,
            advances,
            deductions,
            gross_salary: baseSalary + bonuses,
            net_salary: netSalary,
            has_payslip: !!payslip
          };
        });

      const realData = {
        id: payroll.id,
        period_start: payroll.period_start,
        period_end: payroll.period_end,
        status: payroll.status || 'PENDING',
        total_brut: totalBrut,
        total_deductions: totalDeductions,
        total_net: totalNet,
        employee_count: employeesData.length,
        employees: employeesData
      };

      setSelectedPayrollDetail(realData);
      setShowPayrollDetail(true);
    } catch (error: any) {
      alert(`Erreur: ${error.message || 'Impossible de charger les détails'}`);
    }
  };

  // ✅ CORRECTION : sélectionne automatiquement le mois de la période PENDING
  const handleOpenPayslip = (employee: any) => {
    const payslipEmployee = { ...employee, base_salary: employee.salary || 0 };
    setSelectedEmployeeForPayslip(payslipEmployee);

    const pendingPayroll = payrolls.find(p => p.status === 'PENDING');
    if (pendingPayroll) {
      const start = new Date(pendingPayroll.period_start);
      setSelectedPeriodMonth(start.getMonth() + 1);
      setSelectedPeriodYear(start.getFullYear());
    } else {
      setSelectedPeriodMonth(new Date().getMonth() + 1);
      setSelectedPeriodYear(new Date().getFullYear());
    }

    setShowPayslipModal(true);
  };

  const loadEmployees = async () => {
    try {
      const { data } = await supabase
        .from('restaurant_employees')
        .select('*')
        .eq('site_id', siteId)
        .order('last_name', { ascending: true });

      setEmployees(data || []);

      const active = data?.filter((e: any) => e.is_active !== false) || [];
      const monthlySalary = active.reduce((sum: number, e: any) => sum + (e.salary || 0), 0);

      setStats(prev => ({ ...prev, activeEmployees: active.length, monthlySalary }));
    } catch (error) {
      console.error('Erreur chargement employés:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadAttendance = async () => {
    try {
      const today = new Date().toISOString().split('T')[0];
      const { data } = await supabase
        .from('attendance')
        .select('*, restaurant_employees(first_name, last_name)')
        .eq('site_id', siteId)
        .order('date', { ascending: false })
        .limit(50);

      setAttendance(data || []);

      const todayAttendance = data?.filter((a: any) => a.date === today) || [];
      const presentToday = todayAttendance.filter((a: any) => a.status === 'PRESENT').length;
      const absentToday = todayAttendance.filter((a: any) => a.status === 'ABSENT').length;

      const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0];
      const lateThisMonth = data?.filter((a: any) => a.date >= startOfMonth && a.status === 'LATE').length || 0;

      setStats(prev => ({ ...prev, presentToday, absentToday, lateThisMonth }));
    } catch (error) {
      console.log('Table attendance non disponible ou vide');
    }
  };

  const loadPayrolls = async () => {
    try {
      const { data } = await supabase
        .from('payroll_periods')
        .select('*')
        .eq('site_id', siteId)
        .order('created_at', { ascending: false })
        .limit(20);

      setPayrolls(data || []);
    } catch (error) {
      console.log('Table payroll_periods non disponible ou vide');
    }
  };

  const handleSubmitEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmployeeForm.first_name || !newEmployeeForm.last_name || !newEmployeeForm.role) {
      alert('Veuillez remplir le prénom, le nom et le poste');
      return;
    }

    try {
      const employeeData: any = {
        site_id: siteId,
        first_name: newEmployeeForm.first_name,
        last_name: newEmployeeForm.last_name,
        role: newEmployeeForm.role,
        phone: newEmployeeForm.phone || null,
        email: newEmployeeForm.email || null,
        hire_date: newEmployeeForm.hire_date || null,
        salary: newEmployeeForm.salary || 0,
        notes: newEmployeeForm.notes || null,
        is_active: newEmployeeForm.is_active
      };

      let error;
      if (selectedEmployee) {
        const res = await supabase
          .from('restaurant_employees')
          .update(employeeData)
          .eq('id', selectedEmployee.id);
        error = res.error;
      } else {
        const res = await supabase
          .from('restaurant_employees')
          .insert(employeeData);
        error = res.error;
      }

      if (error) throw error;

      setNewEmployeeForm({
        first_name: '', last_name: '', role: '', phone: '', email: '',
        hire_date: '', salary: 0, notes: '', is_active: true
      });
      setSelectedEmployee(null);
      setShowNewEmployeeModal(false);
      loadEmployees();

      alert(selectedEmployee ? '✅ Employé modifié avec succès !' : '✅ Employé créé avec succès !');
    } catch (error: any) {
      console.error('Erreur employé:', error);
      const errorMsg = error?.message || error?.details || error?.hint || JSON.stringify(error);
      alert(`❌ Erreur :\n\n${errorMsg}`);
    }
  };

  const handleDeleteEmployee = async (employee: Employee) => {
    const isCurrentlyActive = employee.is_active !== false;
    const actionText = isCurrentlyActive ? 'désactiver' : 'supprimer définitivement';

    if (!confirm(`Voulez-vous vraiment ${actionText} ${employee.first_name} ${employee.last_name} ?\n\n💡 La désactivation conserve l'historique (présences, paie).`)) {
      return;
    }

    try {
      let error;
      if (isCurrentlyActive) {
        const res = await supabase
          .from('restaurant_employees')
          .update({ is_active: false })
          .eq('id', employee.id);
        error = res.error;
      } else {
        const res = await supabase
          .from('restaurant_employees')
          .delete()
          .eq('id', employee.id);
        error = res.error;
      }

      if (error) throw error;

      loadEmployees();
      alert(`✅ Employé ${isCurrentlyActive ? 'désactivé' : 'supprimé'} avec succès !`);
    } catch (error: any) {
      console.error('Erreur:', error);
      if (error.code === '23503') {
        alert('⚠️ Impossible de supprimer : cet employé est lié à des enregistrements (paie, présences).\n\n👉 Désactivez-le à la place.');
      } else {
        alert(`Erreur: ${error.message}`);
      }
    }
  };

  const handleCreateAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAttendanceForm.employee_id || !newAttendanceForm.check_in) {
      alert('Veuillez sélectionner un employé et saisir l\'heure d\'arrivée');
      return;
    }

    try {
      const { error } = await supabase.from('attendance').insert({
        site_id: siteId,
        employee_id: newAttendanceForm.employee_id,
        date: newAttendanceForm.date,
        check_in: newAttendanceForm.check_in,
        check_out: newAttendanceForm.check_out || null,
        status: newAttendanceForm.status
      });

      if (error) throw error;

      setNewAttendanceForm({
        employee_id: '',
        date: new Date().toISOString().split('T')[0],
        check_in: '',
        check_out: '',
        status: 'PRESENT'
      });

      setShowAttendanceModal(false);
      loadAttendance();
      alert('✅ Pointage enregistré avec succès !');
    } catch (error: any) {
      alert(`Erreur: ${error.message}`);
    }
  };

  const handleCreateLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLeaveForm.employee_id || !newLeaveForm.start_date || !newLeaveForm.end_date) {
      alert('Veuillez remplir tous les champs obligatoires');
      return;
    }

    try {
      const { error } = await supabase.from('leave_requests').insert({
        site_id: siteId,
        employee_id: newLeaveForm.employee_id,
        leave_type: newLeaveForm.leave_type,
        start_date: newLeaveForm.start_date,
        end_date: newLeaveForm.end_date,
        reason: newLeaveForm.reason,
        status: 'PENDING'
      });

      if (error) throw error;

      setNewLeaveForm({
        employee_id: '',
        leave_type: 'CONGE_ANNUEL',
        start_date: '',
        end_date: '',
        reason: ''
      });

      setShowLeaveModal(false);
      alert('✅ Demande de congé créée avec succès !');
    } catch (error: any) {
      alert(`Erreur: ${error.message}`);
    }
  };

  const handleCalculatePayroll = async () => {
    if (!payrollPeriod.start_date || !payrollPeriod.end_date) {
      alert('Veuillez sélectionner une période');
      return;
    }

    try {
      const { data: existingPayroll } = await supabase
        .from('payroll_periods')
        .select('id, status, total_amount')
        .eq('site_id', siteId)
        .eq('period_start', payrollPeriod.start_date)
        .eq('period_end', payrollPeriod.end_date)
        .maybeSingle();

      if (existingPayroll && (existingPayroll.status === 'PAID' || existingPayroll.status === 'VALIDATED')) {
        alert(`⛔ IMPOSSIBLE DE RECALCULER !\n\nLa paie pour cette période est déjà ${existingPayroll.status}.`);
        return;
      }

      if (!confirm(`Calculer/Recalculer la paie pour la période du ${new Date(payrollPeriod.start_date).toLocaleDateString('fr-FR')} au ${new Date(payrollPeriod.end_date).toLocaleDateString('fr-FR')} ?`)) {
        return;
      }

      const startDate = new Date(payrollPeriod.start_date);
      const periodMonth = startDate.getMonth() + 1;
      const periodYear = startDate.getFullYear();

      const activeEmployees = employees.filter(e => e.is_active !== false);

      const { data: payslips } = await supabase
        .from('employee_payslips')
        .select('employee_id, net_salary, status')
        .eq('site_id', siteId)
        .eq('period_month', periodMonth)
        .eq('period_year', periodYear);

      const payslipMap = new Map<string, number>();
      payslips?.forEach(p => payslipMap.set(p.employee_id, p.net_salary || 0));

      let totalAmount = 0;
      let employeesWithPayslip = 0;
      let employeesWithBaseSalary = 0;

      activeEmployees.forEach(emp => {
        if (payslipMap.has(emp.id)) {
          totalAmount += payslipMap.get(emp.id) || 0;
          employeesWithPayslip++;
        } else {
          totalAmount += emp.salary || 0;
          employeesWithBaseSalary++;
        }
      });

      const { data: { user } } = await supabase.auth.getUser();

      const payrollData = {
        site_id: siteId,
        period_start: payrollPeriod.start_date,
        period_end: payrollPeriod.end_date,
        total_amount: totalAmount,
        employee_count: activeEmployees.length,
        status: 'PENDING',
        created_by: user?.id
      };

      const { error } = await supabase
        .from('payroll_periods')
        .upsert(payrollData, {
          onConflict: 'site_id,period_start,period_end',
          ignoreDuplicates: false
        });

      if (error) throw error;

      loadPayrolls();

      alert(
        `✅ Paie ${existingPayroll ? 'recalculée' : 'calculée'} avec succès !\n\n` +
        `💰 Total: ${totalAmount.toLocaleString('fr-FR')} f CFA\n` +
        `👥 Employés: ${activeEmployees.length}\n` +
        `   • ${employeesWithPayslip} avec bulletin individuel\n` +
        `   • ${employeesWithBaseSalary} avec salaire de base`
      );
    } catch (error: any) {
      const errorMsg = error?.message || error?.details || "Erreur inconnue";
      alert(`❌ Erreur :\n\n${errorMsg}`);
    }
  };

  // ✅ CORRECTION : anti-double paiement + recalcul du montant restant
  const handleConfirmPayPeriod = async () => {
    if (!payingPayroll) return;

    // ✅ Validation : référence obligatoire pour Chèque, Virement et Mobile Money
    if ((payMethod === 'CHECK' || payMethod === 'BANK_TRANSFER' || payMethod === 'MOBILE_MONEY') && !payReference.trim()) {
      alert(`⚠️ Veuillez saisir la référence ${payMethod === 'CHECK' ? 'du chèque' : payMethod === 'BANK_TRANSFER' ? 'du virement' : 'de la transaction mobile'}.`);
      return;
    }

    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const startDate = new Date(payingPayroll.period_start);
      const periodMonth = startDate.getMonth() + 1;
      const periodYear = startDate.getFullYear();
      const methodLabel =
        payMethod === 'BANK_TRANSFER' ? 'Virement bancaire' :
        payMethod === 'CASH' ? 'Espèces' :
        payMethod === 'CHECK' ? 'Chèque' :
        payMethod === 'MOBILE_MONEY' ? 'Mobile Money' :
        'Paiements individuels';

      // ============================================================
      // 1. ANALYSER LES BULLETINS EXISTANTS
      // ============================================================
      const activeEmployees = employees.filter(e => e.is_active !== false);

      const { data: existingPayslips } = await supabase
        .from('employee_payslips')
        .select('id, employee_id, status, payment_method, net_salary')
        .eq('site_id', siteId)
        .eq('period_month', periodMonth)
        .eq('period_year', periodYear);

      const existingByEmployee = new Map<string, any>();
      existingPayslips?.forEach(p => existingByEmployee.set(p.employee_id, p));

      // ✅ Compter les employés déjà payés individuellement
      const alreadyPaidCount = activeEmployees.filter(
        e => existingByEmployee.get(e.id)?.status === 'PAID'
      ).length;
      const allPaidIndividually = alreadyPaidCount === activeEmployees.length && activeEmployees.length > 0;

      // ✅ Si TOUS les employés sont déjà payés individuellement → avertir
      if (allPaidIndividually && payMethod !== 'INDIVIDUAL') {
        const proceed = confirm(
          `⚠️ Tous les employés (${activeEmployees.length}) sont déjà marqués PAYÉS individuellement.\n\n` +
          `Voulez-vous vraiment créer une dépense globale supplémentaire ?\n` +
          `(Cela risque de créer un DOUBLE PAIEMENT dans la comptabilité.)`
        );
        if (!proceed) {
          setLoading(false);
          return;
        }
      }

      // ============================================================
      // 2. CRÉER / METTRE À JOUR LES BULLETINS INDIVIDUELS
      // ============================================================
      let createdCount = 0;
      let updatedCount = 0;

      for (const emp of activeEmployees) {
        const existing = existingByEmployee.get(emp.id);

        if (!existing) {
          const { error: insErr } = await supabase
            .from('employee_payslips')
            .insert({
              site_id: siteId,
              employee_id: emp.id,
              period_month: periodMonth,
              period_year: periodYear,
              base_salary: emp.salary || 0,
              bonuses: 0,
              deductions: 0,
              advances: 0,
              net_salary: emp.salary || 0,
              status: 'PAID',
              payment_method: payMethod === 'INDIVIDUAL' ? null : payMethod,
              payment_reference: payMethod === 'INDIVIDUAL' ? null : (payReference.trim() || null),
              payment_date: new Date().toISOString(),
              paid_by: user?.id,
              notes: `Paiement période ${payingPayroll.period_start} → ${payingPayroll.period_end}`
            });
          if (insErr) {
            console.warn(`⚠️ Bulletin non créé pour ${emp.first_name} ${emp.last_name}:`, insErr.message);
          } else {
            createdCount++;
          }
        } else if (existing.status !== 'PAID') {
          const { error: updErr } = await supabase
            .from('employee_payslips')
            .update({
              status: 'PAID',
              payment_method: payMethod === 'INDIVIDUAL' ? null : payMethod,
              payment_reference: payMethod === 'INDIVIDUAL' ? null : (payReference.trim() || null),
              payment_date: new Date().toISOString(),
              paid_by: user?.id
            })
            .eq('id', existing.id);
          if (updErr) {
            console.warn(`⚠️ Bulletin non mis à jour pour ${emp.first_name} ${emp.last_name}:`, updErr.message);
          } else {
            updatedCount++;
          }
        }
      }

      // ============================================================
      // 3. CALCULER LE MONTANT RÉELLEMENT À PAYER
      // ============================================================
      let totalNet = 0;
      let actuallyPaidEmployees: any[] = [];

      if (payMethod === 'INDIVIDUAL') {
        // Mode "paiements individuels" : aucune dépense globale
        totalNet = 0;
      } else if (alreadyPaidCount > 0) {
        // Certains employés sont déjà payés individuellement → payer uniquement les restants
        const remainingEmployees = activeEmployees.filter(
          e => existingByEmployee.get(e.id)?.status !== 'PAID'
        );
        totalNet = remainingEmployees.reduce((sum, e) => {
          const p = existingByEmployee.get(e.id);
          return sum + (p?.net_salary || e.salary || 0);
        }, 0);
        actuallyPaidEmployees = remainingEmployees;
        console.log(`💰 Montant global recalculé : ${totalNet} f CFA (${remainingEmployees.length} employés restants)`);
      } else {
        // Aucun employé payé individuellement → total de la période
        totalNet = Number(payingPayroll.total_amount);
        actuallyPaidEmployees = activeEmployees;
      }

      // ============================================================
      // 4. CRÉER LA DÉPENSE / TRANSACTION GLOBALE (si totalNet > 0)
      // ============================================================
      if (totalNet > 0) {
        const periodDescription = `Paie ${MONTHS[periodMonth - 1]} ${periodYear} — ${actuallyPaidEmployees.length} employés` +
          (payReference.trim() ? ` (${methodLabel} n° ${payReference.trim()})` : '');

        // --- A. ESPÈCES / MOBILE MONEY → MINI CAISSE ---
        if (payMethod === 'CASH' || payMethod === 'MOBILE_MONEY') {
          const { data: bal } = await supabase.rpc('get_mini_cash_balance', { p_site_id: siteId });
          const currentBalance = Number(bal) || 0;
          if (totalNet > currentBalance) {
            const proceed = confirm(
              `⚠️ Solde mini-caisse insuffisant !\n\n` +
              `💰 Solde actuel : ${currentBalance.toLocaleString('fr-FR')} f CFA\n` +
              `💸 Montant à payer : ${totalNet.toLocaleString('fr-FR')} f CFA\n` +
              `❌ Déficit : ${(totalNet - currentBalance).toLocaleString('fr-FR')} f CFA\n\n` +
              `Voulez-vous quand même valider ? (la caisse passera en négatif)`
            );
            if (!proceed) {
              setLoading(false);
              return;
            }
          }

          const { data: existingExp } = await supabase
            .from('mini_cash_expenses')
            .select('id')
            .eq('source_table', 'payroll_periods')
            .eq('source_id', payingPayroll.id)
            .maybeSingle();

          if (!existingExp) {
            const { error: expErr } = await supabase
              .from('mini_cash_expenses')
              .insert({
                site_id: siteId,
                amount: totalNet,
                category: 'Salaires',
                description: periodDescription,
                expense_date: new Date().toISOString().split('T')[0],
                payment_method: payMethod === 'CASH' ? 'Espèces' : 'Mobile Money',
                provider_name: `Paie globale ${MONTHS[periodMonth - 1]} ${periodYear}`,
                source_table: 'payroll_periods',
                source_id: payingPayroll.id,
                auto_generated: true,
                expense_category: 'SALAIRE',
                expense_payment_method: payMethod,
                expense_reference: payReference.trim() || null,
                notes: `Paiement période ${payingPayroll.period_start} → ${payingPayroll.period_end}`
              });
            if (expErr) throw new Error(`Dépense mini caisse : ${expErr.message}`);
          }
        }

        // --- B. CHÈQUE / VIREMENT → BANQUE ---
        if (payMethod === 'CHECK' || payMethod === 'BANK_TRANSFER') {
          const { data: bankAccount, error: bankErr } = await supabase
            .from('bank_accounts')
            .select('id, bank_name, current_balance')
            .eq('site_id', siteId)
            .eq('is_active', true)
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();

          if (bankErr) throw new Error(`Compte bancaire : ${bankErr.message}`);
          if (!bankAccount) {
            throw new Error('Aucun compte bancaire actif configuré pour ce site.');
          }

          const { data: existingTx } = await supabase
            .from('bank_transactions')
            .select('id')
            .eq('source_table', 'payroll_periods')
            .eq('source_id', payingPayroll.id)
            .maybeSingle();

          if (!existingTx) {
            const { error: txErr } = await supabase
              .from('bank_transactions')
              .insert({
                site_id: siteId,
                bank_account_id: bankAccount.id,
                reference: payReference.trim() || `PAIE-${payingPayroll.id.slice(0, 8)}`,
                transaction_type: payMethod === 'CHECK' ? 'CHECK' : 'TRANSFER',
                direction: 'EXPENSE',
                amount: totalNet,
                counterparty: `Paie globale ${MONTHS[periodMonth - 1]} ${periodYear}`,
                description: periodDescription,
                transaction_date: new Date().toISOString().split('T')[0],
                status: 'RECONCILED',
                reconciled_at: new Date().toISOString(),
                source_table: 'payroll_periods',
                source_id: payingPayroll.id,
                notes: `Paiement période ${payingPayroll.period_start} → ${payingPayroll.period_end}`
              });
            if (txErr) throw new Error(`Transaction bancaire : ${txErr.message}`);

            // ✅ Débiter le solde bancaire
            const newBalance = Number(bankAccount.current_balance) - totalNet;
            const { error: updErr } = await supabase
              .from('bank_accounts')
              .update({ current_balance: newBalance })
              .eq('id', bankAccount.id);
            if (updErr) {
              console.warn('⚠️ Solde bancaire non mis à jour:', updErr.message);
            }
          }
        }
      }

      // ============================================================
      // 5. METTRE À JOUR LA PÉRIODE
      // ============================================================
      const updateData: any = {
        status: 'PAID',
        payment_method: payMethod,
        payment_reference: payReference.trim() || null,
        paid_at: new Date().toISOString(),
        paid_by: user?.id
      };

      const { error } = await supabase
        .from('payroll_periods')
        .update(updateData)
        .eq('id', payingPayroll.id);
      if (error) throw error;

      const impactLabel =
        payMethod === 'CASH' || payMethod === 'MOBILE_MONEY' ? '💵 Déduit de la mini caisse' :
        payMethod === 'CHECK' || payMethod === 'BANK_TRANSFER' ? '💳 Déduit de la banque' :
        '🔄 Paiements individuels — aucune dépense globale';

      alert(
        `✅ Période de paie marquée comme PAYÉE !\n\n` +
        `💰 Total : ${totalNet.toLocaleString('fr-FR')} f CFA\n` +
        `💳 Mode : ${methodLabel}` +
        (payReference.trim() ? `\n📝 Référence : ${payReference.trim()}` : '') +
        (createdCount > 0 ? `\n📄 ${createdCount} bulletin(s) créé(s)` : '') +
        (updatedCount > 0 ? `\n✏️ ${updatedCount} bulletin(s) mis à jour` : '') +
        (alreadyPaidCount > 0 && payMethod !== 'INDIVIDUAL' ? `\n⚠️ ${alreadyPaidCount} employé(s) déjà payé(s) individuellement (exclus du total)` : '') +
        `\n\n${impactLabel}`
      );

      setShowPayPeriodModal(false);
      setPayingPayroll(null);
      setPayReference('');
      setPayMethod('BANK_TRANSFER');
      loadPayrolls();
      loadEmployees();
    } catch (error: any) {
      console.error('Erreur paiement période:', error);
      alert(`❌ Erreur :\n\n${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleViewEmployee = (employee: Employee) => {
    setSelectedEmployee(employee);
    setShowEmployeeDetailModal(true);
  };

  const handleEditEmployee = (employee: Employee) => {
    setNewEmployeeForm({
      first_name: employee.first_name,
      last_name: employee.last_name,
      role: employee.role || '',
      phone: employee.phone || '',
      email: employee.email || '',
      hire_date: employee.hire_date || '',
      salary: employee.salary || 0,
      notes: employee.notes || '',
      is_active: employee.is_active !== false
    });
    setSelectedEmployee(employee);
    setShowNewEmployeeModal(true);
  };

  const handleViewPayroll = (payroll: Payroll) => {
    setSelectedPayroll(payroll);
    setShowPayrollDetailModal(true);
  };

  const handlePrintPayroll = (payroll: Payroll) => {
    const printWindow = window.open('', '_blank', 'width=800,height=600');
    if (!printWindow) { alert('Veuillez autoriser les popups.'); return; }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Bulletin de Paie</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 20px; max-width: 800px; margin: 0 auto; }
          .header { text-align: center; border-bottom: 3px solid #1e40af; padding-bottom: 20px; margin-bottom: 30px; }
          .info-row { display: flex; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid #e5e7eb; }
          .total { font-size: 24px; font-weight: bold; color: #1e40af; text-align: right; margin-top: 20px; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>LA VIDA-LOCA</h1>
          <h2>Bulletin de Paie</h2>
        </div>
        <div class="info-row"><span>Période:</span><strong>${new Date(payroll.period_start).toLocaleDateString('fr-FR')} - ${new Date(payroll.period_end).toLocaleDateString('fr-FR')}</strong></div>
        <div class="info-row"><span>Nombre d'employés:</span><strong>${payroll.employee_count}</strong></div>
        <div class="info-row"><span>Statut:</span><strong>${payroll.status === 'PAID' ? 'Payé' : 'En attente'}</strong></div>
        <div class="total">Total: ${payroll.total_amount.toLocaleString('fr-FR')} f CFA</div>
      </body>
      </html>
    `);
    printWindow.document.close();
    setTimeout(() => { printWindow.print(); printWindow.close(); }, 250);
  };

  const filteredEmployees = employees.filter(emp => {
    const fullName = `${emp.first_name} ${emp.last_name}`.toLowerCase();
    const matchesSearch = fullName.includes(search.toLowerCase()) || (emp.role || '').toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'ALL' || (statusFilter === 'ACTIVE' ? emp.is_active !== false : emp.is_active === false);
    return matchesSearch && matchesStatus;
  });

  const handleExportCSV = () => {
    const headers = ['Prénom', 'Nom', 'Poste', 'Téléphone', 'Email', 'Salaire', 'Statut'];
    const rows = filteredEmployees.map(e => [
      e.first_name,
      e.last_name,
      e.role || '-',
      e.phone || '-',
      e.email || '-',
      (e.salary || 0).toString(),
      e.is_active !== false ? 'Actif' : 'Inactif'
    ]);

    const csvContent = [headers, ...rows].map(row => row.join(';')).join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `employes_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
  };

  const getStatusBadge = (isActive: boolean | undefined) => {
    if (isActive !== false) {
      return <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800">Actif</span>;
    }
    return <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-red-100 text-red-800">Inactif</span>;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 app-bg">
        <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  const formatMoney = (n: number) => Number(n || 0).toLocaleString('fr-FR');

  const handlePrintStaffReport = () => {
    const reportId = `STAFF-${siteId?.slice(0, 8).toUpperCase() || 'GLOBAL'}-${Date.now().toString().slice(-6)}`;
    const generatedAt = new Date().toISOString();
    const qrData = `VIDALOCA_STAFF_REPORT|${reportId}|${employees.length}|${stats.monthlySalary}|${generatedAt}`;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(qrData)}`;

    const activeEmployees = employees.filter(e => e.is_active !== false);
    const inactiveEmployees = employees.filter(e => e.is_active === false);

    const byRole: Record<string, { count: number; totalSalary: number }> = {};
    activeEmployees.forEach(emp => {
      const role = emp.role || 'Non défini';
      if (!byRole[role]) byRole[role] = { count: 0, totalSalary: 0 };
      byRole[role].count += 1;
      byRole[role].totalSalary += emp.salary || 0;
    });

    const roleRows = Object.entries(byRole)
      .sort((a, b) => b[1].totalSalary - a[1].totalSalary)
      .map(([role, data]) => `
        <tr>
          <td>${role}</td>
          <td style="text-align:center;">${data.count}</td>
          <td style="text-align:right; font-weight: bold;">${formatMoney(data.totalSalary)} fcfa</td>
          <td style="text-align:right;">${stats.monthlySalary > 0 ? ((data.totalSalary / stats.monthlySalary) * 100).toFixed(1) : 0}%</td>
        </tr>
      `).join('');

    const employeeRows = activeEmployees.map(emp => `
      <tr>
        <td>${emp.first_name} ${emp.last_name}</td>
        <td>${emp.role || '-'}</td>
        <td>${emp.phone || '-'}</td>
        <td>${emp.email || '-'}</td>
        <td>${emp.hire_date ? new Date(emp.hire_date).toLocaleDateString('fr-FR') : '-'}</td>
        <td style="text-align:right; font-weight: bold;">${formatMoney(emp.salary || 0)} fcfa</td>
      </tr>
    `).join('');

    const printWindow = window.open('', '_blank', 'width=1000,height=1400');
    if (!printWindow) { alert('Veuillez autoriser les popups.'); return; }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>État du Personnel - ${new Date().toLocaleDateString('fr-FR')}</title>
        <style>
          @page { size: A4 landscape; margin: 12mm; }
          body { font-family: Arial, sans-serif; font-size: 10px; color: #1f2937; margin: 0; padding: 15px; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #4f46e5; padding-bottom: 12px; margin-bottom: 15px; }
          .header-left h1 { color: #4f46e5; margin: 0; font-size: 22px; }
          .header-left .subtitle { color: #6b7280; font-size: 11px; margin-top: 3px; }
          .header-left .title { font-size: 16px; font-weight: bold; margin-top: 8px; color: #1f2937; }
          .qr-box { text-align: center; }
          .qr-box img { border: 2px solid #e2e8f0; padding: 4px; border-radius: 6px; }
          .qr-box small { display: block; margin-top: 3px; color: #6b7280; font-size: 9px; }
          .section { margin-bottom: 15px; }
          .section-title { font-size: 12px; font-weight: bold; color: #4f46e5; border-bottom: 2px solid #4f46e5; padding-bottom: 4px; margin-bottom: 8px; }
          .stats-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 12px 0; }
          .stat-card { background: #f9fafb; padding: 10px; border-radius: 6px; text-align: center; border: 1px solid #e5e7eb; }
          .stat-value { font-size: 18px; font-weight: bold; color: #4f46e5; }
          .stat-label { font-size: 9px; color: #6b7280; margin-top: 3px; }
          .stat-card.green { background: #ecfdf5; border-color: #10b981; }
          .stat-card.green .stat-value { color: #059669; }
          .stat-card.red { background: #fef2f2; border-color: #ef4444; }
          .stat-card.red .stat-value { color: #dc2626; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 9px; }
          th { background: #4f46e5; color: white; padding: 6px; text-align: left; font-size: 9px; }
          td { padding: 5px 6px; border-bottom: 1px solid #e5e7eb; }
          tr:nth-child(even) { background: #f9fafb; }
          .footer { margin-top: 30px; border-top: 2px solid #e5e7eb; padding-top: 12px; }
          .authenticity { background: #fef3c7; border: 1px solid #f59e0b; padding: 8px; border-radius: 5px; margin-bottom: 15px; font-size: 10px; color: #92400e; text-align: center; }
          .text-right { text-align: right; }
          .text-center { text-align: center; }
          @media print { body { padding: 0; } .no-print { display: none; } }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="header-left">
            <h1>🏨 LA VIDA-LOCA</h1>
            <div class="subtitle">Hôtel • Resto • Lounge</div>
            <div class="subtitle">📍 Rue 15.293, Ouaga 2000, Ouagadougou</div>
            <div class="subtitle">📞 +226 01 04 11 11</div>
            <div class="title">👥 ÉTAT DU PERSONNEL</div>
            <div class="subtitle">N° ${reportId}</div>
          </div>
          <div class="qr-box">
            <img src="${qrUrl}" alt="QR Code d'authenticité" />
            <small>Document unique<br/>ID: ${reportId}</small>
          </div>
        </div>

        <div class="section">
          <div class="section-title">📊 Synthèse</div>
          <div class="stats-grid">
            <div class="stat-card green">
              <div class="stat-value">${activeEmployees.length}</div>
              <div class="stat-label">Employés actifs</div>
            </div>
            <div class="stat-card red">
              <div class="stat-value">${inactiveEmployees.length}</div>
              <div class="stat-label">Employés inactifs</div>
            </div>
            <div class="stat-card">
              <div class="stat-value">${formatMoney(stats.monthlySalary)} fcfa</div>
              <div class="stat-label">Masse salariale</div>
            </div>
            <div class="stat-card">
              <div class="stat-value">${Object.keys(byRole).length}</div>
              <div class="stat-label">Postes différents</div>
            </div>
          </div>
        </div>

        <div class="section">
          <div class="section-title">📈 Répartition par poste</div>
          <table>
            <thead>
              <tr>
                <th>Poste</th>
                <th style="text-align:center;">Effectif</th>
                <th style="text-align:right;">Masse salariale</th>
                <th style="text-align:right;">% du total</th>
              </tr>
            </thead>
            <tbody>${roleRows}</tbody>
            <tfoot>
              <tr style="background:#eef2ff; font-weight:bold;">
                <td>TOTAL</td>
                <td style="text-align:center;">${activeEmployees.length}</td>
                <td style="text-align:right;">${formatMoney(stats.monthlySalary)} fcfa</td>
                <td style="text-align:right;">100%</td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div class="section">
          <div class="section-title">👥 Liste complète du personnel actif (${activeEmployees.length})</div>
          <table>
            <thead>
              <tr>
                <th>Nom complet</th>
                <th>Poste</th>
                <th>Téléphone</th>
                <th>Email</th>
                <th>Embauche</th>
                <th style="text-align:right;">Salaire</th>
              </tr>
            </thead>
            <tbody>${employeeRows}</tbody>
          </table>
        </div>

        <div class="footer">
          <div class="authenticity">
            🔐 <strong>Document certifié unique</strong> — Cet état est protégé par un QR code d'authenticité.
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 20px;">
            <div><div style="border-top: 1px solid #1f2937; padding-top: 5px; text-align: center; font-size: 10px;"><div style="height: 40px;"></div><b>Responsable RH</b><div style="font-size: 9px; color: #6b7280;">Nom et signature</div></div></div>
            <div><div style="border-top: 1px solid #1f2937; padding-top: 5px; text-align: center; font-size: 10px;"><div style="height: 40px;"></div><b>Directeur Général</b><div style="font-size: 9px; color: #6b7280;">Nom et signature</div></div></div>
          </div>
          <div class="text-center" style="margin-top: 15px; font-size: 9px; color: #6b7280;">
            Document généré le ${new Date().toLocaleString('fr-FR')} • LA VIDA-LOCA PMS
          </div>
        </div>

        <div class="no-print" style="text-align: center; margin-top: 20px;">
          <button onclick="window.print()" style="padding: 10px 25px; background: #4f46e5; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: bold;">🖨️ Imprimer l'état</button>
          <button onclick="window.close()" style="padding: 10px 25px; background: #6b7280; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 13px; margin-left: 10px;">Fermer</button>
        </div>
        <script>window.onload = function() { setTimeout(function() { window.print(); }, 500); };</script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const handlePrintAttendanceReport = () => {
    const reportId = `ATT-${Date.now().toString().slice(-8)}`;
    const generatedAt = new Date().toISOString();
    const qrData = `VIDALOCA_ATTENDANCE|${reportId}|${attendance.length}|${generatedAt}`;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(qrData)}`;

    const attendanceRows = attendance.map(a => `
      <tr>
        <td>${a.restaurant_employees ? `${a.restaurant_employees.first_name} ${a.restaurant_employees.last_name}` : 'Inconnu'}</td>
        <td>${new Date(a.date).toLocaleDateString('fr-FR')}</td>
        <td>${a.check_in || '-'}</td>
        <td>${a.check_out || '-'}</td>
        <td style="text-align:center;">
          ${a.status === 'PRESENT' ? '<span style="color:#059669;">✅ Présent</span>' :
            a.status === 'ABSENT' ? '<span style="color:#dc2626;">❌ Absent</span>' :
            '<span style="color:#d97706;">⚠️ Retard</span>'}
        </td>
      </tr>
    `).join('');

    const printWindow = window.open('', '_blank', 'width=900,height=1200');
    if (!printWindow) { alert('Veuillez autoriser les popups.'); return; }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>État des Présences - ${new Date().toLocaleDateString('fr-FR')}</title>
        <style>
          @page { size: A4; margin: 12mm; }
          body { font-family: Arial, sans-serif; font-size: 10px; color: #1f2937; margin: 0; padding: 15px; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #059669; padding-bottom: 12px; margin-bottom: 15px; }
          .header-left h1 { color: #059669; margin: 0; font-size: 22px; }
          .header-left .subtitle { color: #6b7280; font-size: 11px; margin-top: 3px; }
          .header-left .title { font-size: 16px; font-weight: bold; margin-top: 8px; color: #1f2937; }
          .qr-box { text-align: center; }
          .qr-box img { border: 2px solid #e2e8f0; padding: 4px; border-radius: 6px; }
          .qr-box small { display: block; margin-top: 3px; color: #6b7280; font-size: 9px; }
          .section { margin-bottom: 15px; }
          .section-title { font-size: 12px; font-weight: bold; color: #059669; border-bottom: 2px solid #059669; padding-bottom: 4px; margin-bottom: 8px; }
          .stats-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 12px 0; }
          .stat-card { background: #f9fafb; padding: 10px; border-radius: 6px; text-align: center; border: 1px solid #e5e7eb; }
          .stat-value { font-size: 18px; font-weight: bold; color: #059669; }
          .stat-label { font-size: 9px; color: #6b7280; margin-top: 3px; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 9px; }
          th { background: #059669; color: white; padding: 6px; text-align: left; font-size: 9px; }
          td { padding: 5px 6px; border-bottom: 1px solid #e5e7eb; }
          tr:nth-child(even) { background: #f9fafb; }
          .footer { margin-top: 30px; border-top: 2px solid #e5e7eb; padding-top: 12px; }
          .authenticity { background: #fef3c7; border: 1px solid #f59e0b; padding: 8px; border-radius: 5px; margin-bottom: 15px; font-size: 10px; color: #92400e; text-align: center; }
          @media print { body { padding: 0; } .no-print { display: none; } }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="header-left">
            <h1>🏨 LA VIDA-LOCA</h1>
            <div class="subtitle">Hôtel • Resto • Lounge</div>
            <div class="title">🕐 ÉTAT DES PRÉSENCES</div>
            <div class="subtitle">N° ${reportId}</div>
          </div>
          <div class="qr-box">
            <img src="${qrUrl}" alt="QR Code" />
            <small>ID: ${reportId}</small>
          </div>
        </div>

        <div class="section">
          <div class="section-title">📊 Statistiques</div>
          <div class="stats-grid">
            <div class="stat-card">
              <div class="stat-value">${stats.presentToday}</div>
              <div class="stat-label">Présents aujourd'hui</div>
            </div>
            <div class="stat-card">
              <div class="stat-value" style="color:#dc2626;">${stats.absentToday}</div>
              <div class="stat-label">Absents aujourd'hui</div>
            </div>
            <div class="stat-card">
              <div class="stat-value" style="color:#d97706;">${stats.lateThisMonth}</div>
              <div class="stat-label">Retards ce mois</div>
            </div>
          </div>
        </div>

        <div class="section">
          <div class="section-title">📋 Historique des pointages (${attendance.length})</div>
          <table>
            <thead>
              <tr>
                <th>Employé</th>
                <th>Date</th>
                <th>Arrivée</th>
                <th>Départ</th>
                <th style="text-align:center;">Statut</th>
              </tr>
            </thead>
            <tbody>${attendanceRows}</tbody>
          </table>
        </div>

        <div class="footer">
          <div class="authenticity">🔐 Document certifié unique avec QR code d'authenticité.</div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 20px;">
            <div><div style="border-top: 1px solid #1f2937; padding-top: 5px; text-align: center; font-size: 10px;"><div style="height: 40px;"></div><b>Responsable</b><div style="font-size: 9px; color: #6b7280;">Nom et signature</div></div></div>
            <div><div style="border-top: 1px solid #1f2937; padding-top: 5px; text-align: center; font-size: 10px;"><div style="height: 40px;"></div><b>Directeur</b><div style="font-size: 9px; color: #6b7280;">Nom et signature</div></div></div>
          </div>
        </div>

        <div class="no-print" style="text-align: center; margin-top: 20px;">
          <button onclick="window.print()" style="padding: 10px 25px; background: #059669; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: bold;">🖨️ Imprimer</button>
          <button onclick="window.close()" style="padding: 10px 25px; background: #6b7280; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 13px; margin-left: 10px;">Fermer</button>
        </div>
        <script>window.onload = function() { setTimeout(function() { window.print(); }, 500); };</script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const handlePrintPayrollReport = async (payroll: Payroll) => {
    const reportId = `PAY-${payroll.id.slice(0, 8).toUpperCase()}`;
    const generatedAt = new Date().toISOString();
    const qrData = `VIDALOCA_PAYROLL|${reportId}|${payroll.total_amount}|${payroll.employee_count}|${generatedAt}`;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(qrData)}`;

    const startDate = new Date(payroll.period_start);
    const periodMonth = startDate.getMonth() + 1;
    const periodYear = startDate.getFullYear();

    const { data: payslips } = await supabase
      .from('employee_payslips')
      .select('*, restaurant_employees(first_name, last_name, role)')
      .eq('site_id', siteId)
      .eq('period_month', periodMonth)
      .eq('period_year', periodYear);

    const payslipByEmp = new Map<string, any>();
    payslips?.forEach(p => payslipByEmp.set(p.employee_id, p));

    const activeEmployees = employees.filter(e => e.is_active !== false);
    const detailRows = activeEmployees.map(emp => {
      const p = payslipByEmp.get(emp.id);
      const base = p ? Number(p.base_salary) : Number(emp.salary || 0);
      const bonus = p ? Number(p.bonuses || 0) : 0;
      const ded = p ? Number(p.deductions || 0) : 0;
      const adv = p ? Number(p.advances || 0) : 0;
      const net = p ? Number(p.net_salary) : Number(emp.salary || 0);
      const brut = base + bonus;
      return `
        <tr>
          <td>
            <strong>${emp.first_name} ${emp.last_name}</strong><br/>
            <small style="color:#6b7280;">${emp.role || '—'} • EMP${emp.id.slice(0, 6).toUpperCase()}</small>
          </td>
          <td style="text-align:right;">${formatMoney(base)} f cfa</td>
          <td style="text-align:right; color:#059669;">${bonus > 0 ? `+${formatMoney(bonus)}` : '—'}</td>
          <td style="text-align:right; color:#ea580c;">${adv > 0 ? `-${formatMoney(adv)}` : '—'}</td>
          <td style="text-align:right; color:#dc2626;">${ded > 0 ? `-${formatMoney(ded)}` : '—'}</td>
          <td style="text-align:right; font-weight:bold;">${formatMoney(brut)} f cfa</td>
          <td style="text-align:right; font-weight:bold; color:#059669;">${formatMoney(net)} f cfa</td>
        </tr>
      `;
    }).join('');

    const methodMap: Record<string, { count: number; total: number }> = {};
    payslips?.forEach(p => {
      const m = p.payment_method || 'NON DÉFINI';
      if (!methodMap[m]) methodMap[m] = { count: 0, total: 0 };
      methodMap[m].count++;
      methodMap[m].total += Number(p.net_salary || 0);
    });
    const methodRows = Object.entries(methodMap).map(([m, d]) => `
      <tr>
        <td>${m === 'CASH' ? '💵 Espèces' : m === 'CHECK' ? '📝 Chèque' : m === 'BANK_TRANSFER' ? '🏦 Virement' : m === 'MOBILE_MONEY' ? '📱 Mobile Money' : m}</td>
        <td style="text-align:center;">${d.count}</td>
        <td style="text-align:right; font-weight:bold;">${formatMoney(d.total)} FCFA</td>
      </tr>
    `).join('');

    const printWindow = window.open('', '_blank', 'width=1000,height=1400');
    if (!printWindow) { alert('Veuillez autoriser les popups.'); return; }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>État de Paie - ${reportId}</title>
        <style>
          @page { size: A4; margin: 12mm; }
          body { font-family: Arial, sans-serif; font-size: 10px; color: #1f2937; margin: 0; padding: 15px; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #10b981; padding-bottom: 12px; margin-bottom: 15px; }
          .header-left h1 { color: #10b981; margin: 0; font-size: 22px; }
          .header-left .subtitle { color: #6b7280; font-size: 10px; margin-top: 3px; }
          .header-left .title { font-size: 16px; font-weight: bold; margin-top: 8px; color: #1f2937; }
          .qr-box { text-align: center; }
          .qr-box img { border: 2px solid #e2e8f0; padding: 4px; border-radius: 6px; }
          .qr-box small { display: block; margin-top: 3px; color: #6b7280; font-size: 9px; }
          .section { margin-bottom: 15px; }
          .section-title { font-size: 12px; font-weight: bold; color: #10b981; border-bottom: 2px solid #10b981; padding-bottom: 4px; margin-bottom: 8px; }
          .info-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 12px; }
          .info-box { background: #f9fafb; padding: 8px; border-radius: 5px; border-left: 3px solid #10b981; }
          .info-box label { font-size: 8px; color: #6b7280; display: block; text-transform: uppercase; font-weight: bold; }
          .info-box value { font-size: 11px; color: #1f2937; font-weight: bold; display: block; margin-top: 2px; }
          .stats-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 12px 0; }
          .stat-card { background: #f9fafb; padding: 10px; border-radius: 6px; text-align: center; border: 1px solid #e5e7eb; }
          .stat-value { font-size: 18px; font-weight: bold; color: #10b981; }
          .stat-label { font-size: 9px; color: #6b7280; margin-top: 3px; }
          .stat-card.green { background: #ecfdf5; border-color: #10b981; }
          .stat-card.green .stat-value { color: #059669; }
          .stat-card.blue { background: #eff6ff; border-color: #3b82f6; }
          .stat-card.blue .stat-value { color: #1d4ed8; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 9px; }
          th { background: #10b981; color: white; padding: 6px; text-align: left; font-size: 9px; }
          td { padding: 5px 6px; border-bottom: 1px solid #e5e7eb; }
          tr:nth-child(even) { background: #f9fafb; }
          tfoot td { background: #ecfdf5; font-weight: bold; }
          .footer { margin-top: 30px; border-top: 2px solid #e5e7eb; padding-top: 12px; }
          .authenticity { background: #fef3c7; border: 1px solid #f59e0b; padding: 8px; border-radius: 5px; margin-bottom: 15px; font-size: 10px; color: #92400e; text-align: center; }
          .text-center { text-align: center; }
          @media print { body { padding: 0; } .no-print { display: none; } }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="header-left">
            <h1>🏨 LA VIDA-LOCA</h1>
            <div class="subtitle">Hôtel • Resto • Lounge</div>
            <div class="subtitle">📍 Rue 15.293, Ouaga 2000, Ouagadougou</div>
            <div class="subtitle">📞 +226 01 04 11 11</div>
            <div class="title">💰 ÉTAT DE PAIE GLOBAL</div>
            <div class="subtitle">N° ${reportId}</div>
          </div>
          <div class="qr-box">
            <img src="${qrUrl}" alt="QR Code" />
            <small>Document unique<br/>ID: ${reportId}</small>
          </div>
        </div>

        <div class="section">
          <div class="section-title">📋 Informations de la période</div>
          <div class="info-grid">
            <div class="info-box"><label>Période</label><value>${new Date(payroll.period_start).toLocaleDateString('fr-FR')} au ${new Date(payroll.period_end).toLocaleDateString('fr-FR')}</value></div>
            <div class="info-box"><label>Statut</label><value>${payroll.status === 'PAID' ? '✅ Payé' : '⏳ En attente'}</value></div>
            <div class="info-box"><label>Employés</label><value>${payroll.employee_count}</value></div>
            <div class="info-box"><label>Généré le</label><value>${new Date().toLocaleString('fr-FR')}</value></div>
          </div>
        </div>

        <div class="section">
          <div class="section-title">💰 Synthèse financière</div>
          <div class="stats-grid">
            <div class="stat-card green">
              <div class="stat-value">${formatMoney(payroll.total_amount)} f cfa</div>
              <div class="stat-label">Montant total net</div>
            </div>
            <div class="stat-card blue">
              <div class="stat-value">${payroll.employee_count}</div>
              <div class="stat-label">Employés payés</div>
            </div>
            <div class="stat-card">
              <div class="stat-value">${formatMoney(payroll.total_amount / (payroll.employee_count || 1))} f cfa</div>
              <div class="stat-label">Salaire moyen</div>
            </div>
            <div class="stat-card">
              <div class="stat-value">${Object.keys(methodMap).length}</div>
              <div class="stat-label">Mode(s) de paiement</div>
            </div>
          </div>
        </div>

        <div class="section">
          <div class="section-title">👥 Détail nominatif des employés (${activeEmployees.length})</div>
          <table>
            <thead>
              <tr>
                <th>Employé / Poste</th>
                <th style="text-align:right;">Base</th>
                <th style="text-align:right;">Primes</th>
                <th style="text-align:right;">Avances</th>
                <th style="text-align:right;">Déduct.</th>
                <th style="text-align:right;">Brut</th>
                <th style="text-align:right;">Net</th>
              </tr>
            </thead>
            <tbody>
              ${detailRows}
            </tbody>
            <tfoot>
              <tr>
                <td>TOTAL GÉNÉRAL</td>
                <td colspan="5" style="text-align:right;">Net à payer :</td>
                <td style="text-align:right; color:#059669;">${formatMoney(payroll.total_amount)} FCFA</td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div class="section">
          <div class="section-title">💳 Répartition par mode de règlement</div>
          <table>
            <thead>
              <tr>
                <th>Mode de paiement</th>
                <th style="text-align:center;">Nombre</th>
                <th style="text-align:right;">Montant</th>
              </tr>
            </thead>
            <tbody>
              ${methodRows || '<tr><td colspan="3" class="text-center">Aucun détail disponible</td></tr>'}
            </tbody>
          </table>
        </div>

        <div class="footer">
          <div class="authenticity">
            🔐 <strong>Document certifié unique</strong> — Ce document est protégé par un QR code d'authenticité.
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 20px;">
            <div><div style="border-top: 1px solid #1f2937; padding-top: 5px; text-align: center; font-size: 10px;"><div style="height: 40px;"></div><b>Responsable Paie</b><div style="font-size: 9px; color: #6b7280;">Nom et signature</div></div></div>
            <div><div style="border-top: 1px solid #1f2937; padding-top: 5px; text-align: center; font-size: 10px;"><div style="height: 40px;"></div><b>Directeur Général</b><div style="font-size: 9px; color: #6b7280;">Nom et signature</div></div></div>
          </div>
          <div class="text-center" style="margin-top: 15px; font-size: 9px; color: #6b7280;">
            Document généré le ${new Date().toLocaleString('fr-FR')} • LA VIDA-LOCA PMS • Paie
          </div>
        </div>

        <div class="no-print" style="text-align: center; margin-top: 20px;">
          <button onclick="window.print()" style="padding: 10px 25px; background: #10b981; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: bold;">🖨️ Imprimer l'état</button>
          <button onclick="window.close()" style="padding: 10px 25px; background: #6b7280; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 13px; margin-left: 10px;">Fermer</button>
        </div>
        <script>window.onload = function() { setTimeout(function() { window.print(); }, 500); };</script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="p-4 lg:p-6 space-y-6 app-bg">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold app-text flex items-center gap-2">
            <Users className="w-7 h-7 text-indigo-600" /> Gestion des Employés
          </h1>
          <p className="text-sm app-text-muted mt-1">Gestion complète du personnel du restaurant</p>
        </div>
        <div className="flex gap-2">
          <button onClick={handlePrintStaffReport} className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
            <Printer className="w-4 h-4" /> État Personnel PDF
          </button>
          <button onClick={handleExportCSV} className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
            <Download className="w-4 h-4" /> Export CSV
          </button>
          <button onClick={() => {
              setSelectedEmployee(null);
              setNewEmployeeForm({ first_name: '', last_name: '', role: '', phone: '', email: '', hire_date: '', salary: 0, notes: '', is_active: true });
              setShowNewEmployeeModal(true);
            }}
            className="flex items-center gap-2 bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 rounded-lg text-sm font-medium">
            <Plus className="w-4 h-4" /> Nouvel Employé
          </button>
        </div>
      </div>

      {/* Onglets */}
      <div className="flex gap-2 border-b border-[var(--app-border)]">
        {(['list','attendance','payroll','leave'] as const).map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)}
            className={`flex items-center gap-2 px-4 py-3 font-medium text-sm transition-colors ${
              activeTab === tab ? 'border-b-2 border-indigo-600 text-indigo-600' : 'app-text-secondary hover:app-text'
            }`}>
            {tab === 'list' && <><Users className="w-4 h-4" /> Liste des Employés</>}
            {tab === 'attendance' && <><Clock className="w-4 h-4" /> Présences</>}
            {tab === 'payroll' && <><DollarSign className="w-4 h-4" /> Paie</>}
            {tab === 'leave' && <><Calendar className="w-4 h-4" /> Congés</>}
          </button>
        ))}
      </div>

      {/* Contenu liste */}
      {activeTab === 'list' && (
        <>
          <div className="app-card-solid p-4 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="text-sm app-text-secondary">
                {filteredEmployees.length} employé(s) trouvé(s) • {stats.activeEmployees} actif(s)
              </div>
              <div className="flex flex-wrap gap-3">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 app-text-muted" />
                  <input type="text" placeholder="Nom, prénom, poste..." value={search} onChange={(e) => setSearch(e.target.value)} className="app-input pl-9 pr-3 py-2 text-sm w-64" />
                </div>
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="app-input px-3 py-2 text-sm">
                  <option value="ALL">Tous les statuts</option>
                  <option value="ACTIVE">Actif</option>
                  <option value="INACTIVE">Inactif</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-emerald-50 rounded-lg p-3 border border-emerald-200">
                <div className="text-xs text-emerald-700 mb-1">Employés Actifs</div>
                <div className="text-2xl font-bold text-emerald-900">{stats.activeEmployees}</div>
              </div>
              <div className="bg-blue-50 rounded-lg p-3 border border-blue-200">
                <div className="text-xs text-blue-700 mb-1">Masse salariale</div>
                <div className="text-lg font-bold text-blue-900">{stats.monthlySalary.toLocaleString('fr-FR')} f CFA</div>
              </div>
              <div className="bg-purple-50 rounded-lg p-3 border border-purple-200">
                <div className="text-xs text-purple-700 mb-1">Primes ce mois</div>
                <div className="text-lg font-bold text-purple-900">{stats.bonuses.toLocaleString('fr-FR')} f CFA</div>
              </div>
              <div className="bg-amber-50 rounded-lg p-3 border border-amber-200">
                <div className="text-xs text-amber-700 mb-1">Avances en cours</div>
                <div className="text-lg font-bold text-amber-900">{stats.advances.toLocaleString('fr-FR')} f CFA</div>
              </div>
            </div>
          </div>

          <div className="app-card-solid overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[var(--app-card-hover)] border-b border-[var(--app-border)]">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold app-text-secondary">EMPLOYÉ</th>
                    <th className="px-4 py-3 text-left font-semibold app-text-secondary">POSTE</th>
                    <th className="px-4 py-3 text-left font-semibold app-text-secondary">CONTACT</th>
                    <th className="px-4 py-3 text-right font-semibold app-text-secondary">SALAIRE</th>
                    <th className="px-4 py-3 text-center font-semibold app-text-secondary">STATUT</th>
                    <th className="px-4 py-3 text-center font-semibold app-text-secondary">ACTIONS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--app-border)]">
                  {filteredEmployees.length === 0 ? (
                    <tr><td colSpan={6} className="px-4 py-8 text-center app-text-muted">Aucun employé trouvé</td></tr>
                  ) : filteredEmployees.map((employee) => (
                    <tr key={employee.id} className="hover:bg-[var(--app-card-hover)] transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 bg-indigo-100 rounded-full flex items-center justify-center">
                            <span className="text-xs font-bold text-indigo-700">{employee.first_name.charAt(0)}{employee.last_name.charAt(0)}</span>
                          </div>
                          <div>
                            <div className="font-medium app-text">{employee.first_name} {employee.last_name}</div>
                            {employee.email && <div className="text-xs app-text-muted">{employee.email}</div>}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 app-text-secondary">
                        <div className="flex items-center gap-1"><Briefcase className="w-3 h-3 app-text-muted" />{employee.role || '-'}</div>
                      </td>
                      <td className="px-4 py-3 app-text-secondary">
                        {employee.phone && <div className="flex items-center gap-1 text-xs"><Phone className="w-3 h-3 app-text-muted" />{employee.phone}</div>}
                      </td>
                      <td className="px-4 py-3 text-right font-medium app-text">{(employee.salary || 0).toLocaleString('fr-FR')} f CFA</td>
                      <td className="px-4 py-3 text-center">{getStatusBadge(employee.is_active)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1">
                          <button onClick={() => handleViewEmployee(employee)} className="p-1.5 text-blue-600 hover:bg-blue-50 rounded" title="Voir"><Eye className="w-4 h-4" /></button>
                          <button onClick={() => handleEditEmployee(employee)} className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded" title="Modifier"><Edit2 className="w-4 h-4" /></button>
                          <button onClick={() => handleOpenPayslip(employee)} className="p-1.5 text-purple-600 hover:bg-purple-50 rounded" title="Gérer la paie"><Calculator className="w-4 h-4" /></button>
                          <button onClick={() => handleDeleteEmployee(employee)} className="p-1.5 text-red-600 hover:bg-red-50 rounded" title={employee.is_active !== false ? 'Désactiver' : 'Supprimer'}><Trash2 className="w-4 h-4" /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Présences */}
      {activeTab === 'attendance' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold app-text">Gestion des Présences</h2>
            <div className="flex gap-2">
              <button onClick={handlePrintAttendanceReport} className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
                <Printer className="w-4 h-4" /> État Présences PDF
              </button>
              <button onClick={() => setShowAttendanceModal(true)} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
                <Plus className="w-4 h-4" /> Nouveau Pointage
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-emerald-50 rounded-xl border border-emerald-200 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm text-emerald-700 mb-1">Présents aujourd'hui</div>
                  <div className="text-2xl font-bold text-emerald-900">{stats.presentToday}</div>
                </div>
                <UserCheck className="w-8 h-8 text-emerald-600" />
              </div>
            </div>
            <div className="bg-red-50 rounded-xl border border-red-200 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm text-red-700 mb-1">Absents aujourd'hui</div>
                  <div className="text-2xl font-bold text-red-900">{stats.absentToday}</div>
                </div>
                <UserX className="w-8 h-8 text-red-600" />
              </div>
            </div>
            <div className="bg-amber-50 rounded-xl border border-amber-200 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm text-amber-700 mb-1">Retards ce mois</div>
                  <div className="text-2xl font-bold text-amber-900">{stats.lateThisMonth}</div>
                </div>
                <Clock className="w-8 h-8 text-amber-600" />
              </div>
            </div>
          </div>
          <div className="app-card-solid overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[var(--app-card-hover)] border-b border-[var(--app-border)]">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold app-text-secondary">EMPLOYÉ</th>
                    <th className="px-4 py-3 text-left font-semibold app-text-secondary">DATE</th>
                    <th className="px-4 py-3 text-left font-semibold app-text-secondary">ARRIVÉE</th>
                    <th className="px-4 py-3 text-left font-semibold app-text-secondary">DÉPART</th>
                    <th className="px-4 py-3 text-center font-semibold app-text-secondary">STATUT</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--app-border)]">
                  {attendance.length === 0 ? (
                    <tr><td colSpan={5} className="px-4 py-8 text-center app-text-muted">Aucune donnée de présence</td></tr>
                  ) : attendance.map((record) => (
                    <tr key={record.id} className="hover:bg-[var(--app-card-hover)] transition-colors">
                      <td className="px-4 py-3 font-medium app-text">
                        {record.restaurant_employees ? `${record.restaurant_employees.first_name} ${record.restaurant_employees.last_name}` : 'Employé inconnu'}
                      </td>
                      <td className="px-4 py-3 app-text-secondary">{new Date(record.date).toLocaleDateString('fr-FR')}</td>
                      <td className="px-4 py-3 app-text-secondary">{record.check_in}</td>
                      <td className="px-4 py-3 app-text-secondary">{record.check_out || '-'}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${
                          record.status === 'PRESENT' ? 'bg-emerald-100 text-emerald-800' :
                          record.status === 'ABSENT' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'
                        }`}>
                          {record.status === 'PRESENT' ? 'Présent' : record.status === 'ABSENT' ? 'Absent' : 'Retard'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Paie */}
      {activeTab === 'payroll' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold app-text">Gestion de la Paie</h2>
            <button onClick={() => setShowPayrollModal(true)} className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
              <Calculator className="w-4 h-4" /> Calculer la Paie
            </button>
          </div>
          <div className="app-card-solid p-4">
            <h3 className="font-semibold app-text mb-4">Période de Paie</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium app-text-secondary mb-2">Date de début</label>
                <input type="date" value={payrollPeriod.start_date} onChange={(e) => setPayrollPeriod({...payrollPeriod, start_date: e.target.value})} className="w-full app-input px-3 py-2" />
              </div>
              <div>
                <label className="block text-sm font-medium app-text-secondary mb-2">Date de fin</label>
                <input type="date" value={payrollPeriod.end_date} onChange={(e) => setPayrollPeriod({...payrollPeriod, end_date: e.target.value})} className="w-full app-input px-3 py-2" />
              </div>
              <div className="flex items-end">
                <button onClick={handleCalculatePayroll} className="w-full bg-slate-900 hover:bg-slate-800 text-white font-semibold py-2 rounded-lg">Calculer</button>
              </div>
            </div>
          </div>
          <div className="app-card-solid overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[var(--app-card-hover)] border-b border-[var(--app-border)]">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold app-text-secondary">PÉRIODE</th>
                    <th className="px-4 py-3 text-right font-semibold app-text-secondary">MONTANT</th>
                    <th className="px-4 py-3 text-center font-semibold app-text-secondary">EMPLOYÉS</th>
                    <th className="px-4 py-3 text-center font-semibold app-text-secondary">STATUT</th>
                    <th className="px-4 py-3 text-center font-semibold app-text-secondary">ACTIONS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--app-border)]">
                  {payrolls.length === 0 ? (
                    <tr><td colSpan={5} className="px-4 py-8 text-center app-text-muted">Aucune période de paie enregistrée</td></tr>
                  ) : payrolls.map((payroll) => (
                    <tr key={payroll.id} className="hover:bg-[var(--app-card-hover)] transition-colors">
                      <td className="px-4 py-3 app-text-secondary">{new Date(payroll.period_start).toLocaleDateString('fr-FR')} - {new Date(payroll.period_end).toLocaleDateString('fr-FR')}</td>
                      <td className="px-4 py-3 text-right font-medium app-text">{payroll.total_amount.toLocaleString('fr-FR')} f CFA</td>
                      <td className="px-4 py-3 text-center app-text-secondary">{payroll.employee_count}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${
                          payroll.status === 'PAID' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                        }`}>
                          {payroll.status === 'PAID' ? 'Payé' : 'En attente'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1">
                          <button onClick={() => handleViewPayrollDetails(payroll)} className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white text-xs rounded flex items-center gap-1">
                            <Eye className="w-3 h-3" /> Détails
                          </button>
                          {payroll.status === 'PENDING' && (
                            <button onClick={() => { setPayingPayroll(payroll); setShowPayPeriodModal(true); }} className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs rounded flex items-center gap-1">
                              <DollarSign className="w-3 h-3" /> Payer
                            </button>
                          )}
                          <button onClick={() => handlePrintPayrollReport(payroll)} className="px-3 py-1 bg-purple-600 hover:bg-purple-700 text-white text-xs rounded flex items-center gap-1">
                            <Printer className="w-3 h-3" /> Imprimer PDF
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Congés */}
      {activeTab === 'leave' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold app-text">Gestion des Congés</h2>
            <button onClick={() => setShowLeaveModal(true)} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
              <Plus className="w-4 h-4" /> Nouvelle Demande
            </button>
          </div>
          <div className="app-card-solid p-8 text-center">
            <Calendar className="w-12 h-12 app-text-muted mx-auto mb-3" />
            <h3 className="text-lg font-medium app-text mb-2">Aucune demande de congé</h3>
            <p className="text-sm app-text-muted mb-4">Commencez par créer votre première demande de congé</p>
            <button onClick={() => setShowLeaveModal(true)} className="bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 rounded-lg text-sm font-medium">Créer la première demande</button>
          </div>
        </div>
      )}

      {/* MODALES */}
      {showNewEmployeeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay">
          <div className="app-card-solid w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl">
            <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between sticky top-0 z-10">
              <h3 className="text-lg font-bold">{selectedEmployee ? "Modifier l'Employé" : 'Nouvel Employé'}</h3>
              <button onClick={() => { setShowNewEmployeeModal(false); setSelectedEmployee(null); }} className="hover:bg-white/20 p-2 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitEmployee} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-2">Prénom *</label>
                  <input type="text" value={newEmployeeForm.first_name} onChange={(e) => setNewEmployeeForm({...newEmployeeForm, first_name: e.target.value})} className="w-full app-input px-3 py-2" required />
                </div>
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-2">Nom *</label>
                  <input type="text" value={newEmployeeForm.last_name} onChange={(e) => setNewEmployeeForm({...newEmployeeForm, last_name: e.target.value})} className="w-full app-input px-3 py-2" required />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-2">Poste / Rôle *</label>
                  <input type="text" value={newEmployeeForm.role} onChange={(e) => setNewEmployeeForm({...newEmployeeForm, role: e.target.value})} className="w-full app-input px-3 py-2" placeholder="Ex: Serveur, Cuisinier..." required />
                </div>
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-2">Salaire (f CFA)</label>
                  <input type="number" min="0" value={newEmployeeForm.salary} onChange={(e) => setNewEmployeeForm({...newEmployeeForm, salary: Number(e.target.value)})} className="w-full app-input px-3 py-2" placeholder="0" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-2">Téléphone</label>
                  <input type="text" value={newEmployeeForm.phone} onChange={(e) => setNewEmployeeForm({...newEmployeeForm, phone: e.target.value})} className="w-full app-input px-3 py-2" placeholder="Ex: +226 70 00 00 00" />
                </div>
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-2">Email</label>
                  <input type="email" value={newEmployeeForm.email} onChange={(e) => setNewEmployeeForm({...newEmployeeForm, email: e.target.value})} className="w-full app-input px-3 py-2" placeholder="email@exemple.com" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-2">Date d'embauche</label>
                  <input type="date" value={newEmployeeForm.hire_date} onChange={(e) => setNewEmployeeForm({...newEmployeeForm, hire_date: e.target.value})} className="w-full app-input px-3 py-2" />
                </div>
                <div className="flex items-end">
                  <label className="flex items-center gap-2 cursor-pointer p-3 app-card-solid w-full rounded-lg">
                    <input type="checkbox" checked={newEmployeeForm.is_active} onChange={(e) => setNewEmployeeForm({...newEmployeeForm, is_active: e.target.checked})} className="w-4 h-4 text-blue-600 rounded" />
                    <span className="text-sm font-medium app-text-secondary">Employé actif</span>
                  </label>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium app-text-secondary mb-2">Notes</label>
                <textarea value={newEmployeeForm.notes} onChange={(e) => setNewEmployeeForm({...newEmployeeForm, notes: e.target.value})} className="w-full app-input px-3 py-2" rows={2} placeholder="Informations supplémentaires..." />
              </div>
              <div className="flex gap-3 pt-4 border-t border-[var(--app-border)]">
                <button type="button" onClick={() => { setShowNewEmployeeModal(false); setSelectedEmployee(null); }}
                  className="flex-1 bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text border border-[var(--app-border)] font-semibold py-3 rounded-lg">
                  Annuler
                </button>
                <button type="submit" className="flex-1 bg-slate-900 hover:bg-slate-800 text-white font-semibold py-3 rounded-lg flex items-center justify-center gap-2">
                  <Save className="w-4 h-4" /> {selectedEmployee ? 'Enregistrer' : 'Créer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showAttendanceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay">
          <div className="app-card-solid w-full max-w-lg rounded-xl overflow-hidden">
            <div className="bg-blue-600 text-white px-6 py-4 flex items-center justify-between">
              <h3 className="text-lg font-bold">Nouveau Pointage</h3>
              <button onClick={() => setShowAttendanceModal(false)} className="hover:bg-white/20 p-2 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateAttendance} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium app-text-secondary mb-2">Employé *</label>
                <select value={newAttendanceForm.employee_id} onChange={(e) => setNewAttendanceForm({...newAttendanceForm, employee_id: e.target.value})} className="w-full app-input px-3 py-2" required>
                  <option value="">Sélectionner un employé</option>
                  {employees.filter(e => e.is_active !== false).map(emp => (
                    <option key={emp.id} value={emp.id}>{emp.first_name} {emp.last_name} - {emp.role}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-2">Heure d'arrivée *</label>
                  <input type="time" value={newAttendanceForm.check_in} onChange={(e) => setNewAttendanceForm({...newAttendanceForm, check_in: e.target.value})} className="w-full app-input px-3 py-2" required />
                </div>
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-2">Heure de départ</label>
                  <input type="time" value={newAttendanceForm.check_out} onChange={(e) => setNewAttendanceForm({...newAttendanceForm, check_out: e.target.value})} className="w-full app-input px-3 py-2" />
                </div>
              </div>
              <div className="flex gap-3 pt-4 border-t border-[var(--app-border)]">
                <button type="button" onClick={() => setShowAttendanceModal(false)}
                  className="flex-1 bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text border border-[var(--app-border)] font-semibold py-3 rounded-lg">
                  Annuler
                </button>
                <button type="submit" className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 rounded-lg flex items-center justify-center gap-2">
                  <Save className="w-4 h-4" /> Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showLeaveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay">
          <div className="app-card-solid w-full max-w-lg rounded-xl overflow-hidden">
            <div className="bg-blue-600 text-white px-6 py-4 flex items-center justify-between">
              <h3 className="text-lg font-bold">Nouvelle Demande de Congé</h3>
              <button onClick={() => setShowLeaveModal(false)} className="hover:bg-white/20 p-2 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateLeave} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium app-text-secondary mb-2">Employé *</label>
                <select value={newLeaveForm.employee_id} onChange={(e) => setNewLeaveForm({...newLeaveForm, employee_id: e.target.value})} className="w-full app-input px-3 py-2" required>
                  <option value="">Sélectionner un employé</option>
                  {employees.filter(e => e.is_active !== false).map(emp => (
                    <option key={emp.id} value={emp.id}>{emp.first_name} {emp.last_name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-2">Date de début *</label>
                  <input type="date" value={newLeaveForm.start_date} onChange={(e) => setNewLeaveForm({...newLeaveForm, start_date: e.target.value})} className="w-full app-input px-3 py-2" required />
                </div>
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-2">Date de fin *</label>
                  <input type="date" value={newLeaveForm.end_date} onChange={(e) => setNewLeaveForm({...newLeaveForm, end_date: e.target.value})} className="w-full app-input px-3 py-2" required />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium app-text-secondary mb-2">Motif</label>
                <textarea value={newLeaveForm.reason} onChange={(e) => setNewLeaveForm({...newLeaveForm, reason: e.target.value})} className="w-full app-input px-3 py-2" rows={3} placeholder="Motif de la demande..." />
              </div>
              <div className="flex gap-3 pt-4 border-t border-[var(--app-border)]">
                <button type="button" onClick={() => setShowLeaveModal(false)}
                  className="flex-1 bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text border border-[var(--app-border)] font-semibold py-3 rounded-lg">
                  Annuler
                </button>
                <button type="submit" className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 rounded-lg flex items-center justify-center gap-2">
                  <Save className="w-4 h-4" /> Créer la demande
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showPayrollModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay">
          <div className="app-card-solid w-full max-w-lg rounded-xl overflow-hidden">
            <div className="bg-emerald-600 text-white px-6 py-4 flex items-center justify-between">
              <h3 className="text-lg font-bold">Calculer la Paie</h3>
              <button onClick={() => setShowPayrollModal(false)} className="hover:bg-white/20 p-2 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                <div className="text-sm text-blue-900">
                  <strong>Période sélectionnée :</strong>
                  <div className="mt-1">Du {new Date(payrollPeriod.start_date).toLocaleDateString('fr-FR')} au {new Date(payrollPeriod.end_date).toLocaleDateString('fr-FR')}</div>
                </div>
              </div>
              <div className="bg-[var(--app-card-hover)] p-4 rounded-lg border border-[var(--app-border)]">
                <div className="text-sm app-text-secondary mb-2">Résumé</div>
                <div className="space-y-1">
                  <div className="flex justify-between"><span className="app-text-secondary">Employés actifs :</span><span className="font-bold app-text">{stats.activeEmployees}</span></div>
                  <div className="flex justify-between"><span className="app-text-secondary">Masse salariale :</span><span className="font-bold app-text">{stats.monthlySalary.toLocaleString('fr-FR')} f CFA</span></div>
                </div>
              </div>
              <div className="flex gap-3 pt-4 border-t border-[var(--app-border)]">
                <button onClick={() => setShowPayrollModal(false)}
                  className="flex-1 bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text border border-[var(--app-border)] font-semibold py-3 rounded-lg">
                  Annuler
                </button>
                <button onClick={handleCalculatePayroll} className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-3 rounded-lg flex items-center justify-center gap-2">
                  <Calculator className="w-4 h-4" /> Calculer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ✅ MODAL DÉTAILS EMPLOYÉ — CORRIGÉ */}
      {showEmployeeDetailModal && selectedEmployee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay">
          <div className="app-card-solid w-full max-w-2xl rounded-xl overflow-hidden">
            <div className="bg-indigo-600 text-white px-6 py-4 flex items-center justify-between">
              <h3 className="text-lg font-bold">Détails de l'Employé</h3>
              <button onClick={() => setShowEmployeeDetailModal(false)} className="hover:bg-white/20 p-2 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {/* En-tête employé */}
              <div className="flex items-center gap-4 pb-4 border-b border-[var(--app-border)]">
                <div className="w-16 h-16 bg-indigo-100 rounded-full flex items-center justify-center">
                  <span className="text-xl font-bold text-indigo-700">
                    {selectedEmployee.first_name.charAt(0)}{selectedEmployee.last_name.charAt(0)}
                  </span>
                </div>
                <div>
                  <h4 className="text-xl font-bold app-text">{selectedEmployee.first_name} {selectedEmployee.last_name}</h4>
                  <p className="text-sm app-text-secondary">{selectedEmployee.role || 'Poste non défini'}</p>
                  <div className="mt-1">{getStatusBadge(selectedEmployee.is_active)}</div>
                </div>
              </div>

              {/* Informations personnelles */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="text-xs app-text-muted uppercase font-semibold mb-1">Téléphone</div>
                  <div className="flex items-center gap-2 app-text">
                    <Phone className="w-4 h-4 app-text-muted" />
                    {selectedEmployee.phone || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-xs app-text-muted uppercase font-semibold mb-1">Email</div>
                  <div className="flex items-center gap-2 app-text">
                    <Mail className="w-4 h-4 app-text-muted" />
                    {selectedEmployee.email || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-xs app-text-muted uppercase font-semibold mb-1">Date d'embauche</div>
                  <div className="app-text">
                    {selectedEmployee.hire_date ? new Date(selectedEmployee.hire_date).toLocaleDateString('fr-FR') : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-xs app-text-muted uppercase font-semibold mb-1">Salaire de base</div>
                  <div className="app-text font-bold text-indigo-600">
                    {(selectedEmployee.salary || 0).toLocaleString('fr-FR')} f CFA
                  </div>
                </div>
              </div>

              {/* Notes */}
              {selectedEmployee.notes && (
                <div>
                  <div className="text-xs app-text-muted uppercase font-semibold mb-1">Notes</div>
                  <div className="app-text bg-[var(--app-card-hover)] p-3 rounded-lg text-sm">
                    {selectedEmployee.notes}
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="flex gap-3 pt-4 border-t border-[var(--app-border)]">
                <button onClick={() => setShowEmployeeDetailModal(false)}
                  className="flex-1 bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text border border-[var(--app-border)] font-semibold py-3 rounded-lg">
                  Fermer
                </button>
                <button onClick={() => { setShowEmployeeDetailModal(false); handleEditEmployee(selectedEmployee); }}
                  className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-3 rounded-lg flex items-center justify-center gap-2">
                  <Edit2 className="w-4 h-4" /> Modifier
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ✅ MODAL DÉTAILS PAIE — CORRIGÉ */}
      {showPayrollDetailModal && selectedPayroll && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay">
          <div className="app-card-solid w-full max-w-2xl rounded-xl overflow-hidden">
            <div className="bg-purple-600 text-white px-6 py-4 flex items-center justify-between">
              <h3 className="text-lg font-bold">Détails de la Paie</h3>
              <button onClick={() => setShowPayrollDetailModal(false)} className="hover:bg-white/20 p-2 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="bg-purple-50 border border-purple-200 rounded-lg p-4">
                <div className="text-sm text-purple-900">
                  <strong>Période :</strong> {new Date(selectedPayroll.period_start).toLocaleDateString('fr-FR')} au {new Date(selectedPayroll.period_end).toLocaleDateString('fr-FR')}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                  <div className="text-xs text-blue-700">Montant total</div>
                  <div className="text-lg font-bold text-blue-900">{selectedPayroll.total_amount.toLocaleString('fr-FR')} f CFA</div>
                </div>
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                  <div className="text-xs text-emerald-700">Employés</div>
                  <div className="text-lg font-bold text-emerald-900">{selectedPayroll.employee_count}</div>
                </div>
                <div className={`rounded-lg p-3 border ${selectedPayroll.status === 'PAID' ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'}`}>
                  <div className="text-xs app-text-muted">Statut</div>
                  <div className="text-lg font-bold app-text">{selectedPayroll.status === 'PAID' ? '✅ Payé' : '⏳ En attente'}</div>
                </div>
              </div>

              <div className="flex gap-3 pt-4 border-t border-[var(--app-border)]">
                <button onClick={() => setShowPayrollDetailModal(false)}
                  className="flex-1 bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text border border-[var(--app-border)] font-semibold py-3 rounded-lg">
                  Fermer
                </button>
                <button onClick={() => handlePrintPayroll(selectedPayroll)}
                  className="flex-1 bg-purple-600 hover:bg-purple-700 text-white font-semibold py-3 rounded-lg flex items-center justify-center gap-2">
                  <Printer className="w-4 h-4" /> Imprimer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <PayrollDetailModal
        isOpen={showPayrollDetail}
        onClose={() => setShowPayrollDetail(false)}
        payrollData={selectedPayrollDetail || {
          id: '', period_start: '', period_end: '', status: 'PENDING',
          total_brut: 0, total_deductions: 0, total_net: 0,
          employee_count: 0, employees: []
        }}
      />

      <PayslipPreviewModal
        siteId={siteId}
        employee={selectedEmployeeForPayslip}
        periodMonth={selectedPeriodMonth}
        periodYear={selectedPeriodYear}
        isOpen={showPayslipModal}
        onClose={() => setShowPayslipModal(false)}
        onSuccess={() => { loadEmployees(); setShowPayslipModal(false); }}
      />

      {showPayPeriodModal && payingPayroll && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay">
          <div className="app-card-solid w-full max-w-md rounded-xl overflow-hidden">
            <div className="bg-emerald-600 text-white px-6 py-4 flex items-center justify-between">
              <h3 className="text-lg font-bold">Valider le paiement</h3>
              <button onClick={() => setShowPayPeriodModal(false)} className="hover:bg-white/20 p-2 rounded-lg"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm app-text-secondary">
                Vous êtes sur le point de marquer la paie de la période comme <strong>PAYÉE</strong> :<br/>
                <span className="font-medium app-text">{new Date(payingPayroll.period_start).toLocaleDateString('fr-FR')} au {new Date(payingPayroll.period_end).toLocaleDateString('fr-FR')}</span>
              </p>
              <div className="bg-[var(--app-card-hover)] p-4 rounded-lg border border-[var(--app-border)]">
                <div className="flex justify-between mb-2">
                  <span className="app-text-secondary">Montant total :</span>
                  <span className="font-bold app-text">{payingPayroll.total_amount.toLocaleString('fr-FR')} f CFA</span>
                </div>
                <div className="flex justify-between">
                  <span className="app-text-secondary">Employés concernés :</span>
                  <span className="font-bold app-text">{payingPayroll.employee_count}</span>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium app-text-secondary mb-2">Mode de règlement global *</label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { value: 'BANK_TRANSFER', label: '🏦 Virement', color: 'blue' },
                    { value: 'CASH', label: '💶 Espèces', color: 'emerald' },
                    { value: 'CHECK', label: '📝 Chèque', color: 'amber' },
                    { value: 'MOBILE_MONEY', label: '📱 Mobile Money', color: 'purple' },
                    { value: 'INDIVIDUAL', label: '🔄 Paiements individuels', color: 'slate' },
                  ].map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setPayMethod(opt.value)}
                      className={`px-3 py-2.5 rounded-lg border-2 text-xs font-semibold transition-all ${
                        payMethod === opt.value
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-[var(--app-card-hover)] app-text-secondary border-[var(--app-border)] hover:border-emerald-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="text-xs app-text-muted mt-2">
                  {payMethod === 'BANK_TRANSFER' && '💡 Un seul virement bancaire global pour tous les salaires.'}
                  {payMethod === 'CASH' && '💡 Paiement en espèces remis individuellement aux employés.'}
                  {payMethod === 'CHECK' && '📝 Un ou plusieurs chèques émis pour régler les salaires.'}
                  {payMethod === 'MOBILE_MONEY' && '📱 Paiement via Orange Money, MTN MoMo, etc.'}
                  {payMethod === 'INDIVIDUAL' && '🔄 Chaque employé a déjà été payé selon son propre mode.'}
                </p>
              </div>

              {(payMethod === 'CHECK' || payMethod === 'MOBILE_MONEY' || payMethod === 'BANK_TRANSFER') && (
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-2">
                    {payMethod === 'CHECK' ? 'N° du chèque' :
                     payMethod === 'MOBILE_MONEY' ? 'Référence transaction mobile' :
                     'Référence du virement'}
                  </label>
                  <input
                    type="text"
                    value={payReference}
                    onChange={(e) => setPayReference(e.target.value)}
                    placeholder={
                      payMethod === 'CHECK' ? 'Ex: CHQ-2026-001234' :
                      payMethod === 'MOBILE_MONEY' ? 'Ex: OM-2026-12-001' :
                      'Ex: VIR-2026-12-001'
                    }
                    className="w-full app-input px-3 py-2 text-sm"
                  />
                  <p className="text-[10px] app-text-muted mt-1">
                    💡 Cette référence sera enregistrée dans l'historique de paie.
                  </p>
                </div>
              )}

              <div className="flex gap-3 pt-4 border-t border-[var(--app-border)]">
                <button onClick={() => setShowPayPeriodModal(false)}
                  className="flex-1 bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text border border-[var(--app-border)] font-semibold py-3 rounded-lg">
                  Annuler
                </button>
                <button onClick={handleConfirmPayPeriod} className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-3 rounded-lg flex items-center justify-center gap-2">
                  <CheckCircle className="w-5 h-5" /> Confirmer le paiement
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
