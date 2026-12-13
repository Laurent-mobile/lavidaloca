import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  try {
    const { userId, email, password, firstName, lastName, role, siteId } = await req.json();

    if (!userId) {
      return NextResponse.json({ error: 'L\'ID utilisateur est requis.' }, { status: 400 });
    }

    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    // 1. Mettre à jour les infos d'authentification (Email / Mot de passe)
    const authUpdates: any = {};
    if (email) authUpdates.email = email;
    if (password) authUpdates.password = password;

    if (Object.keys(authUpdates).length > 0) {
      const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(userId, authUpdates);
      if (authError) throw authError;
    }

    // 2. Mettre à jour le profil
    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .update({
        first_name: firstName,
        last_name: lastName,
        full_name: `${firstName} ${lastName}`.trim(),
        role: role,
        site_id: siteId,
      })
      .eq('id', userId);

    if (profileError) throw profileError;

    return NextResponse.json({ success: true });

  } catch (error: any) {
    console.error('Erreur API update-user:', error);
    return NextResponse.json({ error: error.message || 'Une erreur est survenue.' }, { status: 500 });
  }
}
