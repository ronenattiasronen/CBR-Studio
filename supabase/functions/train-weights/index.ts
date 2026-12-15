import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

/**
 * Train Weights Edge Function
 * 
 * ARCHITECTURE NOTE:
 * This function is currently deprecated/limited because the weight architecture
 * has been redesigned. Weights now belong to broad_questions, not parameters.
 * 
 * Future implementation will train question-level weights instead of 
 * parameter-level weights. The learned weights would be stored in 
 * broad_questions.weight (or a new learned_weight column).
 * 
 * For now, this function returns an informative error message explaining
 * that ML training is being redesigned.
 */

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { modelId } = await req.json();
    
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Get parameters
    const { data: parameters, error: paramsError } = await supabase
      .from('parameters')
      .select('id, name')
      .eq('model_id', modelId)
      .order('sort_order');

    if (paramsError || !parameters || parameters.length === 0) {
      return new Response(JSON.stringify({ error: "No parameters defined" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Get broad questions
    const { data: questions, error: questionsError } = await supabase
      .from('broad_questions')
      .select('id, question_text, weight')
      .eq('model_id', modelId)
      .order('sort_order');

    if (questionsError) {
      console.error("Questions fetch error:", questionsError);
    }

    // Get case count
    const { count: caseCount } = await supabase
      .from('cases')
      .select('id', { count: 'exact', head: true })
      .eq('model_id', modelId);

    console.log(`Train weights request for model ${modelId}: ${caseCount} cases, ${questions?.length || 0} questions`);

    // Return informative message about the architecture change
    return new Response(JSON.stringify({
      success: false,
      error: "ML weight training is being redesigned",
      message: `The weight architecture has been updated. Weights now belong to broad questions (${questions?.length || 0} questions), not individual parameters (${parameters.length} parameters). ` +
        `ML training at the question level is coming soon. For now, please use expert weights by adjusting question weights on the Weights page.`,
      info: {
        casesAvailable: caseCount || 0,
        questionsCount: questions?.length || 0,
        parametersCount: parameters.length,
        questions: questions?.map(q => ({
          id: q.id,
          text: q.question_text,
          currentWeight: q.weight,
        })),
      }
    }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Train weights error:", error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Training failed" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
