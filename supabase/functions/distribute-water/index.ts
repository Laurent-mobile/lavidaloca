// supabase/functions/distribute-water/index.ts
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const today = new Date().toISOString().split('T')[0]
    const todayStart = `${today}T00:00:00`
    const todayEnd = `${today}T23:59:59`

    // 1. Récupérer tous les séjours en cours (IN_HOUSE)
    const { data: stays, error: staysError } = await supabase
      .from('stays')
      .select(`
        id, room_id, customer_id,
        rooms (id, number, site_id)
      `)
      .eq('status', 'IN_HOUSE')

    if (staysError) throw staysError

    const results = {
      total_stays: stays?.length || 0,
      distributed: 0,
      skipped: 0,
      errors: [] as string[],
      stock_out: false,
    }

    // 2. Récupérer l'article "Eau (petit format)"
    const { data: waterItem, error: waterError } = await supabase
      .from('stock_items')
      .select('id, name, current_stock, site_id')
      .eq('name', 'Eau (petit format)')
      .single()

    if (waterError || !waterItem) {
      throw new Error('Article "Eau (petit format)" introuvable')
    }

    let currentStock = Number(waterItem.current_stock || 0)

    // 3. Pour chaque séjour, vérifier si une eau a déjà été donnée aujourd'hui
    for (const stay of stays || []) {
      const room = Array.isArray(stay.rooms) ? stay.rooms[0] : stay.rooms
      if (!room) {
        results.skipped++
        continue
      }

      // Vérifier si une eau a déjà été donnée aujourd'hui (AUTO ou MANUAL)
      const { data: existing, error: checkError } = await supabase
        .from('hotel_water_allowance')
        .select('id')
        .eq('stay_id', stay.id)
        .gte('given_at', todayStart)
        .lt('given_at', todayEnd)
        .limit(1)

      if (checkError) {
        results.errors.push(`Erreur vérification séjour ${stay.id}: ${checkError.message}`)
        continue
      }

      // Si déjà donnée aujourd'hui, on skip
      if (existing && existing.length > 0) {
        results.skipped++
        continue
      }

      // Vérifier le stock
      if (currentStock <= 0) {
        results.stock_out = true
        results.errors.push(`Stock épuisé après ${results.distributed} distributions`)
        break
      }

      // 4. Enregistrer la distribution automatique
      const { error: insertError } = await supabase
        .from('hotel_water_allowance')
        .insert({
          site_id: room.site_id,
          stay_id: stay.id,
          customer_id: stay.customer_id,
          quantity: 1,
          given_at: new Date().toISOString(),
          given_by: null, // système
          notes: 'Distribution automatique quotidienne (10h GMT)',
          distribution_type: 'AUTO',
          processed_by: 'cron:distribute-water',
        })

      if (insertError) {
        results.errors.push(`Erreur insertion séjour ${stay.id}: ${insertError.message}`)
        continue
      }

      results.distributed++
      currentStock--
    }

    // 5. Mettre à jour le stock final
    if (results.distributed > 0) {
      const { error: updateError } = await supabase
        .from('stock_items')
        .update({ current_stock: currentStock })
        .eq('id', waterItem.id)

      if (updateError) {
        results.errors.push(`Erreur mise à jour stock: ${updateError.message}`)
      }

      // 6. Créer un mouvement de stock groupé
      const { error: moveError } = await supabase
        .from('stock_movements')
        .insert({
          site_id: waterItem.site_id,
          stock_item_id: waterItem.id,
          movement_type: 'OUT',
          quantity: results.distributed,
          reason: `Distribution automatique quotidienne (${results.distributed} eaux offertes)`,
          performed_by: null,
          created_at: new Date().toISOString(),
        })

      if (moveError) {
        results.errors.push(`Erreur mouvement stock: ${moveError.message}`)
      }
    }

    return new Response(
      JSON.stringify({ success: true, results }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error: any) {
    return new Response(
      JSON.stringify({ success: false, error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
