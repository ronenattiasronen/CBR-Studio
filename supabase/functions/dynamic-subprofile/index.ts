import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { normalizeValueSimple, type ParameterDef } from "../_shared/normalize.ts";
import { calculateDerivedWeights, weightsToArray } from "../_shared/weights.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

/**
 * Cosine Similarity between two vectors with optional weights
 */
function cosineSimilarity(vecA: number[], vecB: number[], weights?: number[]): number {
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  
  for (let i = 0; i < vecA.length; i++) {
    const w = weights?.[i] ?? 1;
    dotProduct += w * vecA[i] * vecB[i];
    normA += w * vecA[i] * vecA[i];
    normB += w * vecB[i] * vecB[i];
  }
  
  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  if (denominator === 0) return 0;
  
  return dotProduct / denominator;
}

/**
 * Generate dynamic sub-profile name from top matching profiles
 */
function generateDynamicName(topProfiles: Array<{ label: string; similarity: number }>): string {
  if (topProfiles.length === 0) return "Dynamic Profile";
  if (topProfiles.length === 1) return topProfiles[0].label;
  
  const names = topProfiles.slice(0, 3).map(p => {
    const label = p.label || "Profile";
    const words = label.split(/[\s_-]+/);
    return words[0];
  });
  
  return names.join(" + ");
}

/**
 * Generate short code from name
 */
function generateCode(name: string): string {
  const words = name.split(/[\s+]+/);
  const code = words
    .map(w => w.charAt(0).toUpperCase())
    .join('');
  return `DYN_${code}_${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { 
      modelId, 
      inputValues, 
      customName,
      customBlendWeights, // Optional: { caseId: weight } for manual override
      blendTopN = 3,
      saveToDatabase = true,
    } = await req.json();
    
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    console.log(`Dynamic Sub-Profile: modelId=${modelId}, blendTopN=${blendTopN}, save=${saveToDatabase}`);

    // Get model
    const { data: model, error: modelError } = await supabase
      .from('cbr_models')
      .select('*')
      .eq('id', modelId)
      .single();

    if (modelError || !model) {
      return new Response(JSON.stringify({ error: "Model not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Get parameters
    const { data: parameters, error: paramsError } = await supabase
      .from('parameters')
      .select('*')
      .eq('model_id', modelId)
      .order('sort_order');

    if (paramsError || !parameters || parameters.length === 0) {
      return new Response(JSON.stringify({ error: "No parameters defined" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Get broad questions with weights
    const { data: questions, error: questionsError } = await supabase
      .from('broad_questions')
      .select('id, weight')
      .eq('model_id', modelId);

    if (questionsError) {
      console.error("Questions fetch error:", questionsError);
    }

    // Get question-parameter mappings
    const { data: allMappings, error: mappingsError } = await supabase
      .from('question_parameter_mappings')
      .select('question_id, parameter_id');

    if (mappingsError) {
      console.error("Mappings fetch error:", mappingsError);
    }

    // Filter mappings to this model's parameters
    const paramIds = new Set(parameters.map(p => p.id));
    const relevantMappings = (allMappings || []).filter(m => paramIds.has(m.parameter_id));

    // Get base cases
    const { data: cases, error: casesError } = await supabase
      .from('cases')
      .select(`
        id,
        label,
        outcome,
        case_values (
          parameter_id,
          normalized_value
        )
      `)
      .eq('model_id', modelId);

    if (casesError || !cases || cases.length === 0) {
      return new Response(JSON.stringify({ error: "No cases available" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Create parameter ID to index mapping
    const paramIndex: Record<string, number> = {};
    parameters.forEach((p, i) => { paramIndex[p.id] = i; });

    // Create V_user vector from input
    const vUser: number[] = new Array(parameters.length).fill(0);
    for (const param of parameters) {
      const rawValue = inputValues[param.id];
      if (rawValue === undefined || rawValue === null) {
        return new Response(JSON.stringify({ error: `Missing value for parameter: ${param.name}` }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      
      const paramDef: ParameterDef = {
        data_type: param.data_type,
        min_value: param.min_value,
        max_value: param.max_value,
        possible_values: param.possible_values,
      };
      vUser[paramIndex[param.id]] = normalizeValueSimple(rawValue, paramDef);
    }

    // Calculate weights from questions (derived, not stored on parameters)
    const derivedWeights = calculateDerivedWeights(
      parameters,
      questions || [],
      relevantMappings
    );
    
    // Convert to array in parameter order
    const weights = weightsToArray(parameters, derivedWeights);

    // Calculate similarity to all base cases
    const caseMatches: Array<{
      caseId: string;
      label: string;
      similarity: number;
      vector: number[];
    }> = [];

    for (const caseData of cases) {
      const caseVector: number[] = new Array(parameters.length).fill(0);
      for (const cv of caseData.case_values) {
        const idx = paramIndex[cv.parameter_id];
        if (idx !== undefined) {
          caseVector[idx] = cv.normalized_value;
        }
      }

      const similarity = cosineSimilarity(vUser, caseVector, weights);
      caseMatches.push({
        caseId: caseData.id,
        label: caseData.label || `Case ${caseData.id.slice(0, 8)}`,
        similarity,
        vector: caseVector,
      });
    }

    caseMatches.sort((a, b) => b.similarity - a.similarity);

    // Determine blend weights
    let blendWeights: Record<string, number>;
    let selectedCases: typeof caseMatches;

    if (customBlendWeights && Object.keys(customBlendWeights).length > 0) {
      // Use custom weights (user override)
      blendWeights = customBlendWeights;
      selectedCases = caseMatches.filter(c => c.caseId in customBlendWeights);
      console.log("Using custom blend weights");
    } else {
      // Use similarity-based weights from top N
      selectedCases = caseMatches.slice(0, blendTopN);
      const totalSim = selectedCases.reduce((sum, c) => sum + c.similarity, 0);
      blendWeights = {};
      for (const c of selectedCases) {
        blendWeights[c.caseId] = totalSim > 0 ? c.similarity / totalSim : 1 / selectedCases.length;
      }
      console.log(`Using similarity-based weights from top ${blendTopN} profiles`);
    }

    // Calculate blended vector (V_logic)
    const vLogic: number[] = new Array(parameters.length).fill(0);
    for (const c of selectedCases) {
      const weight = blendWeights[c.caseId] || 0;
      for (let i = 0; i < c.vector.length; i++) {
        vLogic[i] += c.vector[i] * weight;
      }
    }

    // Generate profile name
    const profileName = customName || generateDynamicName(
      selectedCases.map(c => ({ label: c.label, similarity: c.similarity }))
    );
    const profileCode = generateCode(profileName);

    console.log(`Generated dynamic profile: "${profileName}" (${profileCode})`);

    let subProfileId: string | null = null;

    if (saveToDatabase) {
      // Insert sub-profile
      const { data: subProfileData, error: insertError } = await supabase
        .from('sub_profiles')
        .insert({
          model_id: modelId,
          code: profileCode,
          label: profileName,
          is_dynamic: true,
          blend_weights: blendWeights,
          source_user_input: inputValues,
        })
        .select()
        .single();

      if (insertError) {
        console.error("Insert sub-profile error:", insertError);
        return new Response(JSON.stringify({ error: "Failed to save sub-profile" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      subProfileId = subProfileData.id;

      // Insert sub-profile values
      const subProfileValues = parameters.map((param, idx) => ({
        sub_profile_id: subProfileId,
        parameter_id: param.id,
        normalized_value: vLogic[idx],
      }));

      const { error: valuesError } = await supabase
        .from('sub_profile_values')
        .insert(subProfileValues);

      if (valuesError) {
        console.error("Insert values error:", valuesError);
        // Clean up the sub-profile
        await supabase.from('sub_profiles').delete().eq('id', subProfileId);
        return new Response(JSON.stringify({ error: "Failed to save sub-profile values" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Insert members
      const members = Object.keys(blendWeights).map(caseId => ({
        sub_profile_id: subProfileId,
        case_id: caseId,
      }));

      const { error: membersError } = await supabase
        .from('sub_profile_members')
        .insert(members);

      if (membersError) {
        console.error("Insert members error:", membersError);
      }

      console.log(`Saved dynamic sub-profile: ${subProfileId}`);
    }

    return new Response(JSON.stringify({
      success: true,
      subProfileId,
      profile: {
        code: profileCode,
        label: profileName,
        isDynamic: true,
        blendWeights,
        sourceProfiles: selectedCases.map(c => ({
          caseId: c.caseId,
          label: c.label,
          similarity: c.similarity,
          weight: blendWeights[c.caseId],
        })),
      },
      vectors: {
        vUser,
        vLogic,
        parameterValues: parameters.map((p, idx) => ({
          parameterId: p.id,
          name: p.name,
          value: vLogic[idx],
        })),
      },
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Dynamic sub-profile error:", error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Failed to create dynamic sub-profile" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
