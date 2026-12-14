//src/app/login/page.tsx
"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { Lock, Mail } from "lucide-react";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const supabase = createClient();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (authError) {
      setError(authError.message);
      setLoading(false);
      return;
    }

    if (authData.user) {
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role, site_id, sites(id)")
        .eq("id", authData.user.id)
        .single();

      if (profileError || !profile) {
        setError("Profil utilisateur introuvable. Contactez l'administrateur.");
        setLoading(false);
        return;
      }

      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.access_token && profile.site_id) {
          await supabase.rpc('log_activity', {
            p_site_id: profile.site_id,
            p_action_type: 'LOGIN',
            p_entity_type: 'AUTH',
            p_description: `Connexion réussie de ${email}`,
            p_metadata: {
              email: email,
              role: profile.role,
              user_agent: navigator.userAgent,
            }
          });
        }
      } catch (logErr) {
        console.warn('Impossible d\'enregistrer le log de connexion:', logErr);
      }

      const role = profile.role?.toUpperCase();

      if (
        role === "RESTAURANT_CASHIER" ||
        role === "SERVER" ||
        role === "CHEF" ||
        role === "RESTAURANT_MANAGER"
      ) {
        router.push("/restaurant");
      } else {
        router.push("/");
      }
      
      router.refresh();
    }
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center p-4 overflow-hidden">
      {/* ✅ FOND ANIMÉ AVEC BLOBS COLORÉS */}
      <div className="absolute inset-0 bg-gradient-to-br from-indigo-950 via-purple-950 to-slate-950" />
      
      {/* Blob 1 - violet */}
      <div className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] rounded-full bg-purple-600/40 blur-[120px] animate-pulse" />
      
      {/* Blob 2 - indigo */}
      <div className="absolute bottom-[-10%] right-[-10%] w-[600px] h-[600px] rounded-full bg-indigo-600/40 blur-[120px] animate-pulse" style={{ animationDelay: '1s' }} />
      
      {/* Blob 3 - cyan */}
      <div className="absolute top-[40%] right-[10%] w-[400px] h-[400px] rounded-full bg-cyan-500/20 blur-[120px] animate-pulse" style={{ animationDelay: '2s' }} />
      
      {/* Blob 4 - rose */}
      <div className="absolute bottom-[10%] left-[10%] w-[350px] h-[350px] rounded-full bg-pink-500/20 blur-[120px] animate-pulse" style={{ animationDelay: '1.5s' }} />

      {/* ✅ CARTE GLASSMORPHISM */}
      <div className="relative w-full max-w-md">
        {/* Halo lumineux derrière la carte */}
        <div className="absolute -inset-1 bg-gradient-to-r from-purple-600 via-pink-500 to-indigo-600 rounded-3xl opacity-30 blur-2xl" />
        
        <div className="relative bg-white/10 backdrop-blur-2xl border border-white/20 rounded-3xl shadow-2xl p-8">
          {/* Effet de reflet en haut de la carte */}
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent" />
          
          <div className="flex flex-col items-center mb-8">
            <div className="relative mb-4">
              {/* Halo autour du logo */}
              <div className="absolute -inset-2 bg-gradient-to-r from-yellow-400 to-pink-500 rounded-full opacity-50 blur-xl" />
              <img 
                src="/logo.png" 
                alt="Logo LA VIDA-LOCA" 
                className="relative w-20 h-20 object-contain rounded-full bg-white/10 p-2 backdrop-blur-sm border border-white/20" 
              />
            </div>
            <h1 className="text-3xl font-bold text-white tracking-tight">LA VIDA-LOCA</h1>
            <p className="text-sm text-white/70 text-center mt-2">
              Connexion à l'espace de gestion<br/>Hôtel & Restaurant
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-white/80 mb-2">
                Email
              </label>
              <div className="relative">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-white/50" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-12 pr-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-purple-400/50 focus:bg-white/15 transition-all backdrop-blur-sm"
                  placeholder="votre@email.com"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-white/80 mb-2">
                Mot de passe
              </label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-white/50" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-12 pr-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-purple-400/50 focus:bg-white/15 transition-all backdrop-blur-sm"
                  placeholder="••••••••"
                  required
                />
              </div>
            </div>

            {error && (
              <div className="bg-red-500/20 backdrop-blur-sm border border-red-400/30 text-red-200 text-sm p-3 rounded-xl flex items-start gap-2">
                <span className="mt-0.5">⚠️</span>
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="relative w-full bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-semibold py-3 rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-lg shadow-purple-500/30 overflow-hidden group"
            >
              {/* Effet de brillance qui traverse le bouton */}
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-1000" />
              
              {loading ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Connexion en cours...
                </>
              ) : (
                "Se connecter"
              )}
            </button>
          </form>

          {/* Pied de carte décoratif */}
          <div className="mt-8 pt-6 border-t border-white/10 text-center">
            <p className="text-xs text-white/50">
              © 2026 LA VIDA-LOCA · PMS
            </p>
          </div>
        </div>
      </div>

      {/* ✅ STYLES POUR LES ANIMATIONS (à ajouter dans globals.css si non défini) */}
      <style jsx>{`
        @keyframes pulse {
          0%, 100% { transform: scale(1); opacity: 0.4; }
          50% { transform: scale(1.1); opacity: 0.6; }
        }
        .animate-pulse {
          animation: pulse 4s ease-in-out infinite;
        }
      `}</style>
    </div>
  );
}
