import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  try {
    const { userId } = await req.json();

    if (!userId) {
      return NextResponse.json({ error: 'L\'ID utilisateur est requis.' }, { status: 400 });
    }

    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    // La suppression de auth.users supprime en cascade le profil (si la FK est configurée ainsi)
    const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
    
    if (error) throw error;

    return NextResponse.json({ success: true });

  } catch (error: any) {
    console.error('Erreur API delete-user:', error);
    return NextResponse.json({ error: error.message || 'Une erreur est survenue.' }, { status: 500 });
  }
}
