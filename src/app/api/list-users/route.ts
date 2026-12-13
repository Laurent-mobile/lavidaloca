import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  try {
    const { siteId } = await req.json();

    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    // 1. Récupérer tous les utilisateurs d'auth
    const { data: { users: authUsers }, error: authError } = await supabaseAdmin.auth.admin.listUsers();
    if (authError) throw authError;

    // 2. Récupérer tous les profils du site
    const { data: profiles, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('site_id', siteId);
    
    if (profileError) throw profileError;

    // 3. Fusionner les deux
    const mergedUsers = profiles.map(p => {
      const authUser = authUsers.find(u => u.id === p.id);
      return {
        ...p,
        email: authUser?.email || 'Non renseigné',
      };
    });

    return NextResponse.json({ users: mergedUsers });

  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
