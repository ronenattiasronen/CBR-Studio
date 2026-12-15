import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

/**
 * Calculate and store the parameter values for a sub-profile
 * by averaging the values from its member base profiles
 */
serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { subProfileId } = await req.json();
    
    if (!subProfileId) {
      return new Response(JSON.stringify({ error: "subProfileId is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Get the sub-profile to find its model_id
    const { data: subProfile, error: subProfileError } = await supabase
      .from('sub_profiles')
      .select('id, model_id')
      .eq('id', subProfileId)
      .single();

    if (subProfileError || !subProfile) {
      console.error("Sub-profile fetch error:", subProfileError);
      return new Response(JSON.stringify({ error: "Sub-profile not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Get all member cases (base profiles) for this sub-profile
    const { data: members, error: membersError } = await supabase
      .from('sub_profile_members')
      .select('case_id')
      .eq('sub_profile_id', subProfileId);

    if (membersError) {
      console.error("Members fetch error:", membersError);
      return new Response(JSON.stringify({ error: "Failed to fetch sub-profile members" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!members || members.length === 0) {
      console.log("No members found for sub-profile:", subProfileId);
      return new Response(JSON.stringify({ 
        success: true, 
        message: "No members to calculate values from",
        valuesUpdated: 0 
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const caseIds = members.map(m => m.case_id);
    console.log(`Calculating values for sub-profile ${subProfileId} from ${caseIds.length} member cases`);

    // Get all case values for the member cases
    const { data: caseValues, error: caseValuesError } = await supabase
      .from('case_values')
      .select('parameter_id, normalized_value')
      .in('case_id', caseIds);

    if (caseValuesError) {
      console.error("Case values fetch error:", caseValuesError);
      return new Response(JSON.stringify({ error: "Failed to fetch case values" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Calculate average normalized value for each parameter
    const parameterSums: Record<string, { sum: number; count: number }> = {};
    
    for (const cv of caseValues || []) {
      if (!parameterSums[cv.parameter_id]) {
        parameterSums[cv.parameter_id] = { sum: 0, count: 0 };
      }
      parameterSums[cv.parameter_id].sum += cv.normalized_value;
      parameterSums[cv.parameter_id].count += 1;
    }

    // Prepare the new sub-profile values
    const newValues = Object.entries(parameterSums).map(([parameterId, { sum, count }]) => ({
      sub_profile_id: subProfileId,
      parameter_id: parameterId,
      normalized_value: sum / count, // Simple average
    }));

    console.log(`Calculated ${newValues.length} parameter values for sub-profile`);

    // Delete existing values for this sub-profile
    const { error: deleteError } = await supabase
      .from('sub_profile_values')
      .delete()
      .eq('sub_profile_id', subProfileId);

    if (deleteError) {
      console.error("Delete existing values error:", deleteError);
      return new Response(JSON.stringify({ error: "Failed to clear existing values" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Insert new calculated values
    if (newValues.length > 0) {
      const { error: insertError } = await supabase
        .from('sub_profile_values')
        .insert(newValues);

      if (insertError) {
        console.error("Insert values error:", insertError);
        return new Response(JSON.stringify({ error: "Failed to save calculated values" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    return new Response(JSON.stringify({
      success: true,
      message: "Sub-profile values calculated successfully",
      valuesUpdated: newValues.length,
      memberCount: caseIds.length,
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Calculate sub-profile values error:", error);
    return new Response(JSON.stringify({ 
      error: error instanceof Error ? error.message : "Calculation failed" 
    }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});