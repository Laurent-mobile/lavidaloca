'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { usePermissions } from '@/hooks/usePermissions';
import { createClient } from '@/lib/supabase/client';
import RolesManager from '@/components/RolesManager'; // ✅ Réintégration
import { 
  Loader2, Shield, Plus, X, UserPlus, Mail, Lock, User, 
  ShieldAlert, Edit, Trash2, RefreshCw, AlertTriangle, Users, Settings
} from 'lucide-react';

export default function UtilisateursPage() {
  const supabase = createClient();
  const router = useRouter();
  const { has, loading: permsLoading } = usePermissions();

  const [activeTab, setActiveTab] = useState<'users' | 'roles'>('users');
  
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const hasLoadedRef = useRef(false);

  // Modales
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingUser, setEditingUser] = useState<any>(null);
  const [formData, setFormData] = useState({
    firstName: '', lastName: '', email: '', password: '', role: 'RECEPTIONIST',
  });

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [userToDelete, setUserToDelete] = useState<any>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // ✅ Redirection
  useEffect(() => {
    if (!permsLoading && !has('users')) {
      router.push('/');
    }
  }, [permsLoading, has, router]);

  // ✅ Chargement des utilisateurs
  const loadUsers = async () => {
    setLoading(true);
    setError('');
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setError('Utilisateur non connecté.');
        setLoading(false);
        return;
      }

      const { data: adminProfile } = await supabase
        .from('profiles')
        .select('site_id')
        .eq('id', user.id)
        .single();

      if (!adminProfile?.site_id) {
        setError('Profil administrateur introuvable.');
        setLoading(false);
        return;
      }

      const response = await fetch('/api/list-users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteId: adminProfile.site_id }),
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'Erreur inconnue');
      }

      const result = await response.json();
      setUsers(result.users || []);
    } catch (err: any) {
      console.error('Erreur loadUsers:', err);
      setError(err.message || 'Impossible de charger les utilisateurs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!permsLoading && !hasLoadedRef.current && has('users')) {
      hasLoadedRef.current = true;
      loadUsers();
    }
  }, [permsLoading, has]);

  // ✅ Écran de chargement global
  if (permsLoading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
      </div>
    );
  }

  if (!has('users')) {
    return null;
  }

  // Ouvre la modale pour création
  const openCreateModal = () => {
    setEditingUser(null);
    setFormData({ firstName: '', lastName: '', email: '', password: '', role: 'RECEPTIONIST' });
    setError('');
    setIsModalOpen(true);
  };

  // Ouvre la modale pour modification
  const openEditModal = (user: any) => {
    setEditingUser(user);
    setFormData({
      firstName: user.first_name || '',
      lastName: user.last_name || '',
      email: user.email || '',
      password: '', 
      role: user.role || 'RECEPTIONIST',
    });
    setError('');
    setIsModalOpen(true);
  };

  // Soumission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError('');

    try {
      const { data: { user } } = await supabase.auth.getUser();
      const { data: adminProfile } = await supabase
        .from('profiles').select('site_id').eq('id', user?.id).single();

      if (!adminProfile?.site_id) throw new Error('Site introuvable.');

      const endpoint = editingUser ? '/api/update-user' : '/api/create-user';
      
      const body: any = {
        firstName: formData.firstName,
        lastName: formData.lastName,
        role: formData.role,
        siteId: adminProfile.site_id,
      };

      if (editingUser) {
        body.userId = editingUser.id;
        if (formData.email) body.email = formData.email;
        if (formData.password) body.password = formData.password;
      } else {
        body.email = formData.email;
        body.password = formData.password;
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Erreur inconnue');

      alert(editingUser ? '✅ Utilisateur modifié !' : '✅ Utilisateur créé !');
      setIsModalOpen(false);
      hasLoadedRef.current = false;
      loadUsers();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Suppression
  const handleDeleteUser = async () => {
    if (!userToDelete) return;
    setIsDeleting(true);
    try {
      const response = await fetch('/api/delete-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: userToDelete.id }),
      });

      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Erreur inconnue');

      alert('✅ Utilisateur supprimé !');
      setIsDeleteModalOpen(false);
      setUserToDelete(null);
      hasLoadedRef.current = false;
      loadUsers();
    } catch (err: any) {
      alert('Erreur : ' + err.message);
    } finally {
      setIsDeleting(false);
    }
  };

  if (permsLoading) {
    return (
      <div className="flex items-center justify-center h-screen app-bg">
        <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
      </div>
    );
  }
  if (!has('users')) return null;

  return (
    <div className="p-4 lg:p-6 space-y-6 app-bg">
      {/* En-tête */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--app-border)]">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-purple-100 rounded-lg">
            <Shield className="w-6 h-6 text-purple-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold app-text">Gestion des Utilisateurs</h1>
            <p className="text-sm app-text-muted mt-0.5">Rôles, permissions et comptes utilisateurs</p>
          </div>
        </div>
        {activeTab === 'users' && (
          <div className="flex gap-2">
            <button onClick={() => { hasLoadedRef.current = false; loadUsers(); }}
              className="p-2 app-text-muted hover:bg-[var(--app-card-hover)] rounded-lg transition-colors" title="Rafraîchir">
              <RefreshCw className="w-5 h-5" />
            </button>
            <button onClick={openCreateModal}
              className="flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-lg font-medium transition-colors shadow-sm">
              <UserPlus className="w-5 h-5" /> Nouvel Utilisateur
            </button>
          </div>
        )}
      </div>

      {/* Onglets */}
      <div className="flex gap-2 border-b border-[var(--app-border)]">
        <button onClick={() => setActiveTab('users')}
          className={`flex items-center gap-2 px-4 py-3 font-medium text-sm transition-colors ${
            activeTab === 'users' ? 'border-b-2 border-indigo-600 text-indigo-600' : 'app-text-secondary hover:app-text'
          }`}>
          <Users className="w-4 h-4" /> Utilisateurs
        </button>
        <button onClick={() => setActiveTab('roles')}
          className={`flex items-center gap-2 px-4 py-3 font-medium text-sm transition-colors ${
            activeTab === 'roles' ? 'border-b-2 border-indigo-600 text-indigo-600' : 'app-text-secondary hover:app-text'
          }`}>
          <Settings className="w-4 h-4" /> Rôles & Permissions
        </button>
      </div>

      {/* Onglet Utilisateurs */}
      {activeTab === 'users' && (
        <>
          {error && !isModalOpen && (
            <div className="bg-red-50 text-red-700 p-3 rounded-lg text-sm border border-red-200 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="app-card-solid overflow-hidden">
            {loading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-[var(--app-card-hover)] border-b border-[var(--app-border)]">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold app-text-secondary">Utilisateur</th>
                    <th className="px-4 py-3 text-left font-semibold app-text-secondary">Rôle</th>
                    <th className="px-4 py-3 text-center font-semibold app-text-secondary">Statut</th>
                    <th className="px-4 py-3 text-right font-semibold app-text-secondary">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--app-border)]">
                  {users.map(user => (
                    <tr key={user.id} className="hover:bg-[var(--app-card-hover)] transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-medium app-text">{user.full_name || `${user.first_name} ${user.last_name}`}</div>
                        <div className="text-xs app-text-muted">{user.email || '—'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex px-2 py-1 rounded text-xs font-medium bg-indigo-100 text-indigo-700">{user.role}</span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className={`inline-flex px-2 py-1 rounded-full text-xs font-medium ${user.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
                          {user.is_active ? 'Actif' : 'Inactif'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button onClick={() => openEditModal(user)} className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg" title="Modifier"><Edit className="w-4 h-4" /></button>
                          <button onClick={() => { setUserToDelete(user); setIsDeleteModalOpen(true); }} className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg" title="Supprimer"><Trash2 className="w-4 h-4" /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {users.length === 0 && (
                    <tr><td colSpan={4} className="px-4 py-8 text-center app-text-muted">Aucun utilisateur trouvé.</td></tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {activeTab === 'roles' && <RolesManager />}

      {/* Modale Création/Modification */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay">
          <div className="app-card-solid w-full max-w-md rounded-xl overflow-hidden">
            <div className="bg-indigo-600 text-white px-6 py-4 flex items-center justify-between">
              <h3 className="text-lg font-bold flex items-center gap-2">
                {editingUser ? <Edit className="w-5 h-5" /> : <UserPlus className="w-5 h-5" />}
                {editingUser ? "Modifier l'utilisateur" : 'Nouvel Utilisateur'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="hover:bg-indigo-700 p-1 rounded"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {error && (
                <div className="bg-red-50 text-red-700 p-3 rounded-lg text-sm border border-red-200 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-1">Prénom</label>
                  <input type="text" required value={formData.firstName} onChange={(e) => setFormData({ ...formData, firstName: e.target.value })} className="w-full app-input px-3 py-2" />
                </div>
                <div>
                  <label className="block text-sm font-medium app-text-secondary mb-1">Nom</label>
                  <input type="text" required value={formData.lastName} onChange={(e) => setFormData({ ...formData, lastName: e.target.value })} className="w-full app-input px-3 py-2" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium app-text-secondary mb-1">
                  Email {editingUser && <span className="app-text-muted">(laisser vide pour ne pas modifier)</span>}
                </label>
                <input type="email" required={!editingUser} value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} className="w-full app-input px-3 py-2" />
              </div>
              <div>
                <label className="block text-sm font-medium app-text-secondary mb-1">
                  Mot de passe {editingUser && <span className="app-text-muted">(laisser vide pour ne pas modifier)</span>}
                </label>
                <input type="password" required={!editingUser} value={formData.password} onChange={(e) => setFormData({ ...formData, password: e.target.value })} className="w-full app-input px-3 py-2" placeholder="••••••••" />
              </div>
              <div>
                <label className="block text-sm font-medium app-text-secondary mb-1">Rôle</label>
                <select value={formData.role} onChange={(e) => setFormData({ ...formData, role: e.target.value })} className="w-full app-input px-3 py-2">
                  <option value="DIRECTOR">Directeur</option>
                  <option value="RECEPTIONIST">Réceptionniste</option>
                  <option value="RESTAURANT_MANAGER">Responsable Restaurant</option>
                  <option value="SERVER">Serveur</option>
                  <option value="CHEF">Cuisine / Chef</option>
                  <option value="BARTENDER">Barman</option>
                  <option value="CASHIER">Caissier</option>
                  <option value="HOUSEKEEPING">Entretien</option>
                </select>
              </div>
              <div className="flex gap-3 pt-4 border-t border-[var(--app-border)]">
                <button type="button" onClick={() => setIsModalOpen(false)}
                  className="flex-1 bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text border border-[var(--app-border)] font-semibold py-2.5 rounded-lg">
                  Annuler
                </button>
                <button type="submit" disabled={isSubmitting}
                  className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2.5 rounded-lg disabled:opacity-50 flex items-center justify-center gap-2">
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : (editingUser ? 'Enregistrer' : 'Créer')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modale Suppression */}
      {isDeleteModalOpen && userToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-overlay">
          <div className="app-card-solid w-full max-w-sm rounded-xl overflow-hidden">
            <div className="bg-red-600 text-white px-6 py-4 flex items-center justify-between">
              <h3 className="text-lg font-bold flex items-center gap-2"><AlertTriangle className="w-5 h-5" /> Supprimer</h3>
              <button onClick={() => setIsDeleteModalOpen(false)} className="hover:bg-red-700 p-1 rounded"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm app-text">
                Voulez-vous vraiment supprimer l'utilisateur <b>{userToDelete.full_name || `${userToDelete.first_name} ${userToDelete.last_name}`}</b> ?
              </p>
              <div className="bg-red-50 text-red-700 p-3 rounded-lg text-xs">
                Cette action est irréversible. L'utilisateur ne pourra plus se connecter et son profil sera supprimé.
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={() => setIsDeleteModalOpen(false)}
                  className="flex-1 bg-[var(--app-card-hover)] hover:bg-[var(--app-border)] app-text border border-[var(--app-border)] font-semibold py-2 rounded-lg">
                  Annuler
                </button>
                <button onClick={handleDeleteUser} disabled={isDeleting}
                  className="flex-1 bg-red-600 hover:bg-red-700 text-white font-semibold py-2 rounded-lg disabled:opacity-50 flex items-center justify-center gap-2">
                  {isDeleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Trash2 className="w-4 h-4" /> Supprimer</>}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}