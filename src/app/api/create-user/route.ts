//src/app/api/create-user/route.ts
import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  try {
    const { email, password, firstName, lastName, role, siteId } = await req.json();

    if (!email || !password || !siteId) {
      return NextResponse.json(
        { error: 'Email, mot de passe et siteId sont requis.' },
        { status: 400 }
      );
    }

    // ⚠️ Client Admin (utilise la clé SERVICE_ROLE, ne jamais exposer côté client)
    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    // 1. Créer l'utilisateur avec l'API Admin
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true, // ✅ Confirme l'email automatiquement
      user_metadata: {
        first_name: firstName,
        last_name: lastName,
      },
    });

    if (authError) throw authError;
    if (!authData.user) throw new Error("Erreur lors de la création de l'utilisateur.");

    // 2. Créer ou mettre à jour le profil
    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .upsert({ 
        id: authData.user.id,     
        first_name: firstName,
        last_name: lastName,
        full_name: `${firstName} ${lastName}`.trim(), 
        role: role,
        site_id: siteId,
        is_active: true,          
      }, { 
        onConflict: 'id'          
      });

    if (profileError) {
      console.error('Erreur création profil:', profileError);
      throw new Error(`Utilisateur créé mais profil échoué : ${profileError.message}`);
    }

    // ✅ Retourner une réponse de succès
    return NextResponse.json({ success: true, userId: authData.user.id });

  } catch (error: any) {
    console.error('Erreur API create-user:', error);
    return NextResponse.json(
      { error: error.message || 'Une erreur est survenue.' },
      { status: 500 }
    );
  }
}
