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
 * Returns value between -1 and 1 (typically 0-1 for normalized positive vectors)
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
 * Blend multiple profile vectors using similarity-weighted average
 */
function blendVectors(
  profiles: Array<{ vector: number[]; similarity: number }>,
  vectorLength: number
): number[] {
  const blended = new Array(vectorLength).fill(0);
  const totalWeight = profiles.reduce((sum, p) => sum + p.similarity, 0);
  
  if (totalWeight === 0) return blended;
  
  for (const profile of profiles) {
    const ratio = profile.similarity / totalWeight;
    for (let i = 0; i < profile.vector.length; i++) {
      blended[i] += profile.vector[i] * ratio;
    }
  }
  
  return blended;
}

/**
 * Generate dynamic sub-profile name from top matching profiles
 */
function generateDynamicName(topProfiles: Array<{ label: string; similarity: number }>): string {
  if (topProfiles.length === 0) return "Dynamic Profile";
  if (topProfiles.length === 1) return topProfiles[0].label;
  
  // Take top 3 and concatenate
  const names = topProfiles.slice(0, 3).map(p => {
    const label = p.label || "Profile";
    // Extract first meaningful word or abbreviation
    const words = label.split(/[\s_-]+/);
    return words[0];
  });
  
  return names.join(" + ");
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { modelId, inputValues, includeAssets = false, blendTopN = 3 } = await req.json();
    
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    console.log(`CBR Predict: modelId=${modelId}, includeAssets=${includeAssets}, blendTopN=${blendTopN}`);

    // Get model and its weight method
    const { data: model, error: modelError } = await supabase
      .from('cbr_models')
      .select('*')
      .eq('id', modelId)
      .single();

    if (modelError || !model) {
      console.error("Model fetch error:", modelError);
      return new Response(JSON.stringify({ error: "Model not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Get parameters (ordered for consistent vector indexing)
    const { data: parameters, error: paramsError } = await supabase
      .from('parameters')
      .select('*')
      .eq('model_id', modelId)
      .order('sort_order');

    if (paramsError || !parameters || parameters.length === 0) {
      console.error("Parameters fetch error:", paramsError);
      return new Response(JSON.stringify({ error: "No parameters defined for this model" }), {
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

    // Get all base cases (profiles) with their values
    const { data: cases, error: casesError } = await supabase
      .from('cases')
      .select(`
        id,
        label,
        outcome,
        outcome_label,
        case_values (
          parameter_id,
          normalized_value
        )
      `)
      .eq('model_id', modelId);

    if (casesError || !cases || cases.length === 0) {
      console.error("Cases fetch error:", casesError);
      return new Response(JSON.stringify({ error: "No cases in the case bank" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Get all sub-profiles with their calculated values
    const { data: subProfiles, error: subProfilesError } = await supabase
      .from('sub_profiles')
      .select(`
        id,
        code,
        label,
        is_dynamic,
        blend_weights,
        sub_profile_values (
          parameter_id,
          normalized_value
        )
      `)
      .eq('model_id', modelId);

    if (subProfilesError) {
      console.error("Sub-profiles fetch error:", subProfilesError);
    }

    // Get assets if requested
    let assets: any[] = [];
    if (includeAssets) {
      const { data: assetsData, error: assetsError } = await supabase
        .from('solutions')
        .select(`
          id,
          name,
          description,
          external_id,
          metadata,
          solution_values (
            parameter_id,
            normalized_value
          )
        `)
        .eq('model_id', modelId);

      if (assetsError) {
        console.error("Assets fetch error:", assetsError);
      } else {
        assets = assetsData || [];
      }
    }

    // Create parameter ID to index mapping for consistent vectorization
    const paramIndex: Record<string, number> = {};
    parameters.forEach((p, i) => { paramIndex[p.id] = i; });

    // Normalize input values and create V_user vector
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
      const idx = paramIndex[param.id];
      vUser[idx] = normalizeValueSimple(rawValue, paramDef);
    }

    // Calculate weights from questions (derived, not stored on parameters)
    const derivedWeights = calculateDerivedWeights(
      parameters,
      questions || [],
      relevantMappings
    );
    
    // Convert to array in parameter order
    const weights = weightsToArray(parameters, derivedWeights);
    
    console.log(`Using question-derived weights for ${parameters.length} parameters`);

    // Calculate Cosine Similarity to all BASE cases (profiles)
    const baseProfileMatches: Array<{
      caseId: string;
      label: string | null;
      outcome: boolean;
      outcomeLabel: string | null;
      similarity: number;
      vector: number[];
      type: 'base';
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
      
      baseProfileMatches.push({
        caseId: caseData.id,
        label: caseData.label,
        outcome: caseData.outcome,
        outcomeLabel: caseData.outcome_label,
        similarity,
        vector: caseVector,
        type: 'base',
      });
    }

    // Sort by similarity (highest first)
    baseProfileMatches.sort((a, b) => b.similarity - a.similarity);

    // Calculate Cosine Similarity to all SUB-PROFILES
    const subProfileMatches: Array<{
      subProfileId: string;
      code: string;
      label: string;
      similarity: number;
      isDynamic: boolean;
      blendWeights: Record<string, number> | null;
      type: 'sub';
    }> = [];

    if (subProfiles && subProfiles.length > 0) {
      for (const subProfile of subProfiles) {
        const subVector: number[] = new Array(parameters.length).fill(0);
        let validParams = 0;
        
        for (const spv of subProfile.sub_profile_values || []) {
          const idx = paramIndex[spv.parameter_id];
          if (idx !== undefined) {
            subVector[idx] = spv.normalized_value;
            validParams++;
          }
        }

        if (validParams > 0) {
          const similarity = cosineSimilarity(vUser, subVector, weights);
          subProfileMatches.push({
            subProfileId: subProfile.id,
            code: subProfile.code,
            label: subProfile.label,
            similarity,
            isDynamic: subProfile.is_dynamic || false,
            blendWeights: subProfile.blend_weights as Record<string, number> | null,
            type: 'sub',
          });
        }
      }
    }

    subProfileMatches.sort((a, b) => b.similarity - a.similarity);

    // Generate V_logic: Similarity-weighted blend of top N base profiles
    const topProfiles = baseProfileMatches.slice(0, blendTopN).map(p => ({
      vector: p.vector,
      similarity: p.similarity,
      label: p.label || "Profile",
    }));

    const vLogic = blendVectors(topProfiles, parameters.length);
    const dynamicProfileName = generateDynamicName(topProfiles);
    
    // Calculate blend weights for the dynamic profile
    const blendWeightsMap: Record<string, number> = {};
    const totalSim = topProfiles.reduce((sum, p) => sum + p.similarity, 0);
    baseProfileMatches.slice(0, blendTopN).forEach(p => {
      blendWeightsMap[p.caseId] = totalSim > 0 ? p.similarity / totalSim : 0;
    });

    // Match assets against V_logic if requested
    const assetMatches: Array<{
      assetId: string;
      name: string;
      description: string | null;
      externalId: string | null;
      metadata: Record<string, any>;
      similarity: number;
    }> = [];

    if (includeAssets && assets.length > 0) {
      for (const asset of assets) {
        const assetVector: number[] = new Array(parameters.length).fill(0);
        let validParams = 0;
        
        for (const av of asset.solution_values || []) {
          const idx = paramIndex[av.parameter_id];
          if (idx !== undefined) {
            assetVector[idx] = av.normalized_value;
            validParams++;
          }
        }

        if (validParams > 0) {
          // Match asset against V_logic (the ideal profile blend)
          const similarity = cosineSimilarity(vLogic, assetVector, weights);
          assetMatches.push({
            assetId: asset.id,
            name: asset.name,
            description: asset.description,
            externalId: asset.external_id,
            metadata: asset.metadata,
            similarity,
          });
        }
      }

      assetMatches.sort((a, b) => b.similarity - a.similarity);
    }

    // Get top matches
    const topBaseMatches = baseProfileMatches.slice(0, 5);
    const topSubMatches = subProfileMatches.slice(0, 5);
    const topAssetMatches = assetMatches.slice(0, 10);

    // Predict outcome based on nearest neighbor(s)
    const prediction = topBaseMatches[0]?.outcome ?? true;
    const confidence = topBaseMatches[0]?.similarity ?? 0;

    // Calculate weighted vote from top 3 BASE profiles
    const top3 = baseProfileMatches.slice(0, 3);
    let positiveWeight = 0;
    let negativeWeight = 0;
    for (const match of top3) {
      if (match.outcome) {
        positiveWeight += match.similarity;
      } else {
        negativeWeight += match.similarity;
      }
    }
    const votedPrediction = positiveWeight > negativeWeight;
    const voteConfidence = Math.max(positiveWeight, negativeWeight) / (positiveWeight + negativeWeight || 1);

    console.log(`Prediction: ${prediction}, Confidence: ${(confidence * 100).toFixed(1)}%`);
    console.log(`V_logic generated from ${topProfiles.length} profiles: "${dynamicProfileName}"`);
    console.log(`Base matches: ${baseProfileMatches.length}, Sub-profiles: ${subProfileMatches.length}, Assets: ${assetMatches.length}`);

    return new Response(JSON.stringify({
      // Prediction results
      prediction,
      confidence,
      votedPrediction,
      voteConfidence,
      
      // 3-Vector System
      vectors: {
        vUser,
        vLogic,
        parameterOrder: parameters.map(p => ({ id: p.id, name: p.name })),
        weights,
      },
      
      // Dynamic profile info
      dynamicProfile: {
        name: dynamicProfileName,
        blendWeights: blendWeightsMap,
        sourceProfiles: topProfiles.map(p => p.label),
      },
      
      // Matches
      topMatches: topBaseMatches.map(m => ({
        caseId: m.caseId,
        label: m.label,
        outcome: m.outcome,
        outcomeLabel: m.outcomeLabel,
        similarity: m.similarity,
      })),
      baseProfileMatches: topBaseMatches.map(m => ({
        caseId: m.caseId,
        label: m.label,
        outcome: m.outcome,
        outcomeLabel: m.outcomeLabel,
        similarity: m.similarity,
      })),
      subProfileMatches: topSubMatches,
      assetMatches: topAssetMatches,
      
      // Stats
      totalCases: cases.length,
      totalSubProfiles: subProfiles?.length || 0,
      totalAssets: assets.length,
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("CBR predict error:", error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Prediction failed" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
