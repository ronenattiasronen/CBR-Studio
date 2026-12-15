import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { normalizeValueSimple, type ParameterDef } from "../_shared/normalize.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Sanitize API key
function sanitizeApiKey(key: string): string {
  return key.trim().replace(/[\r\n\t]/g, '');
}

// Search with Perplexity for domain research
async function searchWithPerplexity(query: string, apiKey: string): Promise<string> {
  const sanitizedKey = sanitizeApiKey(apiKey);
  
  console.log("Researching with Perplexity:", query.slice(0, 100));
  
  const response = await fetch('https://api.perplexity.ai/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${sanitizedKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'sonar',
      messages: [
        { 
          role: 'system', 
          content: 'You are a domain research expert. Provide detailed, factual information with specific, measurable values. Focus on realistic data ranges and typical scenarios.' 
        },
        { role: 'user', content: query }
      ],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error("Perplexity API error:", response.status, errorText);
    throw new Error(`Perplexity API error: ${response.status}`);
  }

  const data = await response.json();
  return data.choices[0].message.content;
}

// Tool for proposing question weights via structured output
const proposeWeightsTool = {
  type: "function",
  function: {
    name: "propose_question_weights",
    description: "Propose weights for all broad questions based on domain research",
    parameters: {
      type: "object",
      properties: {
        weights: {
          type: "array",
          description: "Weights for ALL questions (existing + new), must sum to 1.0",
          items: {
            type: "object",
            properties: {
              question_text: { type: "string", description: "The exact question text" },
              weight: { type: "number", description: "Weight between 0.0 and 1.0" },
              reasoning: { type: "string", description: "Brief explanation for this weight" }
            },
            required: ["question_text", "weight"]
          }
        }
      },
      required: ["weights"]
    }
  }
};

// Compute research-based weights for all questions when adding new ones
async function computeResearchBasedQuestionWeights(
  modelContext: any,
  newQuestionTexts: string[],
  perplexityApiKey: string | null,
  gatewayApiKey: string
): Promise<Map<string, number> | null> {
  const { model, questions, parameters, questionMappings } = modelContext;
  const modelDomain = model?.domain || 'general';
  const modelName = model?.name || 'this model';
  const outcomeDescription = model?.outcome_description || '';
  
  // Build list of all questions (existing + new)
  const existingQuestions = (questions || []).map((q: any) => q.question_text);
  const allQuestions = [...existingQuestions, ...newQuestionTexts];
  
  if (allQuestions.length === 0) {
    return null;
  }
  
  // Build question-to-parameter mappings for context
  const questionToParams = new Map<string, string[]>();
  for (const mapping of (questionMappings || [])) {
    const params = questionToParams.get(mapping.question_id) || [];
    const param = parameters.find((p: any) => p.id === mapping.parameter_id);
    if (param) params.push(param.name);
    questionToParams.set(mapping.question_id, params);
  }
  
  const existingQuestionsWithMappings = (questions || []).map((q: any) => {
    const mappedParams = questionToParams.get(q.id) || [];
    return `- "${q.question_text}" → parameters: [${mappedParams.join(', ') || 'none yet'}]`;
  }).join('\n');
  
  const newQuestionsFormatted = newQuestionTexts.map(qt => `- "${qt}" (NEW)`).join('\n');
  
  // Step 1: Research domain weighting if Perplexity is available
  let domainResearch = "";
  if (perplexityApiKey) {
    try {
      const researchQuery = `For ${modelDomain} decision models predicting "${outcomeDescription}":

What is the relative importance of these decision factors/questions when evaluating cases?

EXISTING QUESTIONS:
${existingQuestionsWithMappings}

NEW QUESTIONS BEING ADDED:
${newQuestionsFormatted}

Please analyze:
1. How important is each question/factor relative to the others for predicting the outcome?
2. What should be the weight distribution (0-1, summing to 1.0) across ALL these questions?
3. Consider both the semantic meaning of each question and how many underlying parameters it covers.

Provide specific weight recommendations with justification.`;

      domainResearch = await searchWithPerplexity(researchQuery, perplexityApiKey);
      console.log("Weight research completed for", allQuestions.length, "questions");
    } catch (error) {
      console.error("Perplexity research failed for weight calculation:", error);
      // If research fails, we cannot compute research-based weights - return null to block the operation
      return null;
    }
  } else {
    console.error("PERPLEXITY_API_KEY not available - cannot compute research-based weights");
    return null;
  }
  
  // Step 2: Ask AI to propose weights using tool calling for structured output
  const weightPrompt = `You are computing weights for broad questions in a CBR model.

MODEL: "${modelName}" in ${modelDomain} domain
OUTCOME: ${outcomeDescription}

ALL QUESTIONS TO WEIGHT (existing + new):
${allQuestions.map((q, i) => `${i + 1}. "${q}"`).join('\n')}

DOMAIN RESEARCH:
${domainResearch}

CRITICAL REQUIREMENTS:
1. You MUST propose weights for ALL ${allQuestions.length} questions listed above
2. Weights MUST sum to exactly 1.0
3. Each weight must be > 0 (no zero weights)
4. Base weights on domain importance for predicting the outcome
5. Consider how many parameters each question covers (questions covering more parameters may deserve more weight)

Call the propose_question_weights tool with weights for all questions.`;

  try {
    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${gatewayApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: "You are an expert at weighting decision factors in Case-Based Reasoning models. Use the domain research to assign realistic, research-based importance weights." },
          { role: "user", content: weightPrompt }
        ],
        tools: [proposeWeightsTool],
        tool_choice: { type: "function", function: { name: "propose_question_weights" } }
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("AI gateway error during weight calculation:", response.status, errorText);
      return null;
    }

    const data = await response.json();
    const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];
    
    if (toolCall?.function?.name === "propose_question_weights") {
      const result = JSON.parse(toolCall.function.arguments);
      const proposedWeights = result.weights as Array<{ question_text: string; weight: number; reasoning?: string }>;
      
      // Validate: check all questions are present
      const proposedTexts = new Set(proposedWeights.map(w => w.question_text));
      const missingQuestions = allQuestions.filter(q => !proposedTexts.has(q));
      
      if (missingQuestions.length > 0) {
        console.error("AI omitted questions from weight proposal:", missingQuestions);
        return null;
      }
      
      // Always normalize weights to sum to exactly 1.0
      const totalWeight = proposedWeights.reduce((sum, w) => sum + w.weight, 0);
      if (totalWeight <= 0) {
        console.error("Total weight is zero or negative, cannot normalize");
        return null;
      }
      
      // Step 1: Normalize all weights
      for (const w of proposedWeights) {
        w.weight = w.weight / totalWeight;
      }
      
      // Step 2: Fix any remaining floating-point rounding error
      const normalizedSum = proposedWeights.reduce((sum, w) => sum + w.weight, 0);
      const error = 1.0 - normalizedSum;
      if (error !== 0) {
        // Add tiny error to largest weight (smallest relative impact)
        const largestIdx = proposedWeights.reduce(
          (maxIdx, w, idx, arr) => (w.weight > arr[maxIdx].weight ? idx : maxIdx), 0
        );
        proposedWeights[largestIdx].weight += error;
        console.log(`Fixed floating-point error of ${error} by adjusting largest weight`);
      }
      
      // Build result map
      const weightMap = new Map<string, number>();
      for (const w of proposedWeights) {
        weightMap.set(w.question_text, w.weight);
        console.log(`Weight for "${w.question_text.slice(0, 50)}...": ${w.weight.toFixed(3)}`);
      }
      
      return weightMap;
    }
    
    console.error("Unexpected response format from weight calculation AI");
    return null;
  } catch (error) {
    console.error("Error during weight calculation AI call:", error);
    return null;
  }
}

// Tool definitions for model editing with value requirements
const tools = [
  {
    type: "function",
    function: {
      name: "add_items",
      description: "Add new parameters, cases, sub-profiles, broad questions, or assets to the model. IMPORTANT: When adding parameters, you MUST include case_values for ALL existing cases. When adding cases, you MUST include parameter_values for ALL existing parameters. When adding assets, you MUST include solution_values for ALL existing parameters.",
      parameters: {
        type: "object",
        properties: {
          item_type: { 
            type: "string", 
            enum: ["parameter", "case", "sub_profile", "broad_question", "asset"] 
          },
          items: {
            type: "array",
            items: { 
              type: "object",
              properties: {
                // Common fields
                name: { type: "string" },
                label: { type: "string" },
                description: { type: "string" },
                
                // Parameter-specific
                data_type: { type: "string", enum: ["numeric", "categorical", "boolean"] },
                min_value: { type: "number" },
                max_value: { type: "number" },
                possible_values: { type: "array", items: { type: "string" } },
                // Question mapping - parameter weights come from questions
                broad_question_id: { type: "string", description: "ID of existing question to map to, or 'NEW' for new question" },
                new_question: { 
                  type: "object", 
                  description: "Required when broad_question_id is 'NEW'",
                  properties: {
                    question_text: { type: "string" },
                  }
                },
                
                // For parameters: values for each existing case
                case_values: {
                  type: "array",
                  description: "REQUIRED for parameters: values for all existing cases",
                  items: {
                    type: "object",
                    properties: {
                      case_id: { type: "string" },
                      raw_value: { type: "string" },
                      normalized_value: { type: "number" }
                    },
                    required: ["case_id", "raw_value", "normalized_value"]
                  }
                },
                
                // Case-specific
                outcome: { type: "boolean" },
                
                // For cases: values for each existing parameter
                parameter_values: {
                  type: "array",
                  description: "REQUIRED for cases: values for all existing parameters",
                  items: {
                    type: "object",
                    properties: {
                      parameter_id: { type: "string" },
                      raw_value: { type: "string" },
                      normalized_value: { type: "number" }
                    },
                    required: ["parameter_id", "raw_value", "normalized_value"]
                  }
                },
                
                // Sub-profile specific
                code: { type: "string" },
                
                // Broad question specific
                question_text: { type: "string" },
                
                // Asset specific
                external_id: { type: "string" },
                metadata: { type: "object" },
                
                // For assets: values for each parameter
                solution_values: {
                  type: "array",
                  description: "REQUIRED for assets: values for all existing parameters",
                  items: {
                    type: "object",
                    properties: {
                      parameter_id: { type: "string" },
                      raw_value: { type: "string" },
                      normalized_value: { type: "number" }
                    },
                    required: ["parameter_id", "raw_value", "normalized_value"]
                  }
                }
              }
            },
            description: "Array of items to add with their properties and related values"
          }
        },
        required: ["item_type", "items"],
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "update_items",
      description: "Modify existing items in the model by their ID",
      parameters: {
        type: "object",
        properties: {
          item_type: { 
            type: "string", 
            enum: ["parameter", "case", "sub_profile", "broad_question", "asset", "weight"] 
          },
          updates: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string", description: "ID of the item to update" },
                changes: { type: "object", description: "Fields to update" }
              },
              required: ["id", "changes"]
            }
          }
        },
        required: ["item_type", "updates"],
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "delete_items",
      description: "Remove items from the model by their IDs",
      parameters: {
        type: "object",
        properties: {
          item_type: { 
            type: "string", 
            enum: ["parameter", "case", "sub_profile", "broad_question", "asset"] 
          },
          ids: { 
            type: "array", 
            items: { type: "string" },
            description: "IDs of items to delete"
          }
        },
        required: ["item_type", "ids"],
        additionalProperties: false
      }
    }
  }
];

// Fetch model context with full case and parameter details for value generation
async function fetchModelContext(supabase: any, modelId: string) {
  const [modelRes, paramsRes, casesRes, subProfilesRes, questionsRes, assetsRes, mappingsRes] = await Promise.all([
    supabase.from('cbr_models').select('*').eq('id', modelId).single(),
    supabase.from('parameters').select('*').eq('model_id', modelId).order('sort_order'),
    supabase.from('cases').select('*').eq('model_id', modelId),
    supabase.from('sub_profiles').select('*').eq('model_id', modelId),
    supabase.from('broad_questions').select('*').eq('model_id', modelId).order('sort_order'),
    supabase.from('solutions').select('*').eq('model_id', modelId),
    supabase.from('question_parameter_mappings').select('*'),
  ]);

  // Filter mappings to this model's parameters
  const paramIds = new Set((paramsRes.data || []).map((p: any) => p.id));
  const relevantMappings = (mappingsRes.data || []).filter((m: any) => paramIds.has(m.parameter_id));

  return {
    model: modelRes.data,
    parameters: paramsRes.data || [],
    cases: casesRes.data || [],
    subProfiles: subProfilesRes.data || [],
    questions: questionsRes.data || [],
    assets: assetsRes.data || [],
    questionMappings: relevantMappings,
  };
}

// Build context-specific system prompt with IDs for value generation
function buildSystemPrompt(context: string, modelContext: any, domainResearch: string = ""): string {
  const { model, parameters, cases, subProfiles, questions, assets, questionMappings } = modelContext;
  const modelName = model?.name || 'this model';
  const modelDomain = model?.domain || 'general';

  const baseInfo = `You are an AI assistant helping edit a CBR (Case-Based Reasoning) model called "${modelName}" in the ${modelDomain} domain.
${model?.description ? `Model description: ${model.description}` : ''}
${model?.outcome_description ? `Outcome: ${model.outcome_description}` : ''}`;

  // Build question-to-parameter mapping for context
  const questionToParams = new Map<string, string[]>();
  for (const mapping of (questionMappings || [])) {
    const params = questionToParams.get(mapping.question_id) || [];
    const param = parameters.find((p: any) => p.id === mapping.parameter_id);
    if (param) params.push(param.name);
    questionToParams.set(mapping.question_id, params);
  }

  // Include parameter details with IDs for value generation
  const parametersInfo = parameters.length > 0 
    ? `\n\nExisting parameters (you MUST provide values for all when adding cases or assets):\n${parameters.map((p: any) => 
        `- ID: ${p.id} | Name: "${p.name}" | Type: ${p.data_type}${p.data_type === 'numeric' ? ` (range: ${p.min_value}-${p.max_value})` : ''}${p.data_type === 'categorical' && p.possible_values ? ` (values: ${p.possible_values.join(', ')})` : ''}`
      ).join('\n')}`
    : '\n\nNo parameters defined yet (no parameter_values needed when adding cases).';

  // Include case details with IDs for value generation
  const casesInfo = cases.length > 0
    ? `\n\nExisting cases (you MUST provide values for all when adding parameters):\n${cases.map((c: any) => 
        `- ID: ${c.id} | Label: "${c.label}" | Outcome: ${c.outcome ? 'Positive' : 'Negative'}`
      ).join('\n')}`
    : '\n\nNo cases defined yet (no case_values needed when adding parameters).';

  // Include broad questions with their parameter mappings
  const questionsInfo = questions.length > 0
    ? `\n\nExisting broad questions (weights belong here, not on parameters):\n${questions.map((q: any) => {
        const mappedParams = questionToParams.get(q.id) || [];
        return `- ID: ${q.id} | Weight: ${q.weight?.toFixed(2)} | "${q.question_text}" → maps to: [${mappedParams.join(', ') || 'none'}]`;
      }).join('\n')}`
    : '\n\nNo broad questions defined yet.';

  const subProfileCount = `\nSub-profiles: ${subProfiles.length} combinations`;
  const questionCount = `\nBroad questions: ${questions.length} questions (weights are on questions, derived to parameters)`;
  const assetCount = `\nAssets: ${assets.length} products/solutions`;

  const contextInstructions: Record<string, string> = {
    parameter_setup: `You are in PARAMETER SETUP mode. You can:
- Add new parameters (with name, data_type, description, min_value, max_value for numeric, possible_values for categorical)
- Update existing parameters (by ID)
- Delete parameters (by ID)

CRITICAL - PARAMETER-TO-QUESTION MAPPING:
When adding parameters, you MUST specify which broad question the parameter belongs to:
1. Use broad_question_id with an existing question ID if the parameter fits under an existing question
2. Use broad_question_id: "NEW" with new_question: { question_text: "..." } to create a new question

CRITICAL: When adding parameters, you MUST also include case_values array with values for ALL existing cases listed above.
For each case, provide: case_id, raw_value (human-readable), normalized_value (0-1 range).

Normalization rules:
- Boolean: true→1.0, false→0.0
- Categorical: position/(length-1), e.g., ["Low","Med","High"] → Low=0.0, Med=0.5, High=1.0
- Numeric: (value-min)/(max-min)`,

    case_import: `You are in CASE MANAGEMENT mode. You can:
- Add new cases (with label, outcome boolean, and parameter_values)
- Update existing cases
- Delete cases

CRITICAL: When adding cases, you MUST include parameter_values array with values for ALL existing parameters listed above.
For each parameter, provide: parameter_id, raw_value (human-readable), normalized_value (0-1 range).`,

    sub_profiles: `You are in SUB-PROFILE mode. You can:
- Create new sub-profiles (combining existing cases)
- Update sub-profile labels and codes
- Delete sub-profiles`,

    broad_questions: `You are in BROAD QUESTIONS mode. You can:
- Add new questions (customer-facing questions that map to parameters)
- Update existing questions
- Delete questions`,

    assets: `You are in ASSETS mode. You can:
- Add new assets/products with their solution_values
- Update existing assets
- Delete assets

CRITICAL: When adding assets, you MUST include solution_values array with values for ALL existing parameters listed above.
For each parameter, provide: parameter_id, raw_value (human-readable), normalized_value (0-1 range).`,

    weight_config: `You are in WEIGHT CONFIGURATION mode. You can:
- Update QUESTION weights (0.0-1.0 scale, should sum to ~1.0)
- Parameter weights are DERIVED from question weights (question_weight / number_of_params)
- Explain weight impact on predictions`,

    prediction: `You are in PREDICTION mode. This is READ-ONLY. You can:
- Explain prediction results
- Interpret match scores
- Suggest improvements`
  };

  const instructions = contextInstructions[context] || contextInstructions['parameter_setup'];

  const researchSection = domainResearch 
    ? `\n\nDOMAIN RESEARCH (use this to generate realistic, research-based values):\n${domainResearch}`
    : '';

  return `${baseInfo}
${parametersInfo}
${casesInfo}
${questionsInfo}
${subProfileCount}${questionCount}${assetCount}
${researchSection}

${instructions}

CRITICAL BEHAVIOR - YOU MUST FOLLOW:
1. When the user asks to add/create items, IMMEDIATELY call the add_items tool - DO NOT describe what you will do
2. DO NOT ask for confirmation - execute the action right away by calling the tool
3. DO NOT say "I will now add..." and wait - just call add_items with complete data
4. ALWAYS include values for related entities (case_values for parameters, parameter_values for cases, solution_values for assets)
5. Use the domain research to generate realistic values - DO NOT invent random data
6. All normalized_value must be between 0 and 1
7. If the user says "proceed", "yes", "go ahead" - execute the pending action NOW
8. WEIGHTS belong to QUESTIONS, not parameters - when adding parameters, map them to existing questions or create new ones`;
}

// Recalculate sub-profile values after parameter/case changes
async function recalculateSubProfileValues(supabase: any, modelId: string) {
  const { data: subProfiles } = await supabase
    .from('sub_profiles')
    .select('id')
    .eq('model_id', modelId);
  
  const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
  
  for (const sp of subProfiles || []) {
    try {
      await fetch(`${SUPABASE_URL}/functions/v1/calculate-sub-profile-values`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${Deno.env.get("SUPABASE_ANON_KEY")}`,
        },
        body: JSON.stringify({ subProfileId: sp.id }),
      });
      console.log(`Recalculated sub-profile: ${sp.id}`);
    } catch (err) {
      console.warn(`Failed to recalculate sub-profile ${sp.id}:`, err);
    }
  }
}

// Build parameter lookup for normalization validation
function buildParameterLookup(parameters: any[]): Map<string, ParameterDef> {
  const lookup = new Map<string, ParameterDef>();
  for (const p of parameters) {
    lookup.set(p.id, {
      data_type: p.data_type,
      min_value: p.min_value ?? null,
      max_value: p.max_value ?? null,
      possible_values: p.possible_values ?? null,
    });
  }
  return lookup;
}

// Execute tool calls with cascading value inserts
async function executeTool(
  supabase: any, 
  modelId: string, 
  toolName: string, 
  args: any, 
  modelContext: any,
  perplexityApiKey: string | null,
  gatewayApiKey: string
) {
  const results: any[] = [];
  const paramLookup = buildParameterLookup(modelContext.parameters);
  
  try {
    switch (toolName) {
      case 'add_items': {
        const { item_type, items } = args;
      
        // ============= HANDLE broad_question ITEMS SEPARATELY (BEFORE LOOP) =============
        // This ensures weights are computed ONCE for all new questions, not per-item
        if (item_type === 'broad_question') {
          // Collect ALL new question texts upfront
          const newQuestionTexts = items
            .filter((i: any) => i.question_text)
            .map((i: any) => i.question_text as string);
          
          if (newQuestionTexts.length === 0) {
            results.push({ success: false, error: 'No valid question texts provided' });
            break;
          }
          
          // Compute research-based weights ONCE for all questions (existing + new)
          const weightMap = await computeResearchBasedQuestionWeights(
            modelContext,
            newQuestionTexts,
            perplexityApiKey,
            gatewayApiKey
          );
          
          if (!weightMap) {
            console.error('Failed to compute research-based weights - blocking all question creation');
            results.push({ 
              success: false, 
              error: 'Could not compute research-based weights for new questions. Please try again later.',
            });
            break;
          }
          
          // Update ALL existing question weights in one batch
          const existingQuestions = modelContext.questions || [];
          for (const q of existingQuestions) {
            const newWeight = weightMap.get(q.question_text);
            if (newWeight !== undefined) {
              await supabase
                .from('broad_questions')
                .update({ weight: newWeight })
                .eq('id', q.id);
              console.log(`Updated existing question weight: "${q.question_text.slice(0, 40)}..." → ${newWeight.toFixed(3)}`);
            }
          }
          
          // Insert ALL new questions with their computed weights
          for (let i = 0; i < items.length; i++) {
            const item = items[i];
            if (!item.question_text) continue;
            
            const questionWeight = weightMap.get(item.question_text) ?? 0.1;
            
            const { data, error } = await supabase
              .from('broad_questions')
              .insert({
                model_id: modelId,
                question_text: item.question_text,
                weight: questionWeight,
                sort_order: existingQuestions.length + i,
              })
              .select()
              .single();
            
            if (error) {
              results.push({ success: false, error: error.message, item });
            } else {
              results.push({ success: true, id: data.id, name: item.question_text, item_type });
              console.log(`Inserted new question with research-based weight: ${questionWeight.toFixed(3)}`);
            }
          }
          
          // Final verification: ensure weights sum to exactly 1.0
          const { data: allQuestions } = await supabase
            .from('broad_questions')
            .select('id, weight')
            .eq('model_id', modelId);
          
          if (allQuestions && allQuestions.length > 0) {
            const actualSum = allQuestions.reduce((sum: number, q: any) => sum + (q.weight || 0), 0);
            if (Math.abs(actualSum - 1.0) > 0.0001) {
              console.warn(`Weight sum verification: ${actualSum}, applying final correction`);
              // Find largest weight question and adjust
              const sorted = [...allQuestions].sort((a, b) => (b.weight || 0) - (a.weight || 0));
              const largest = sorted[0];
              if (largest) {
                const correctedWeight = (largest.weight || 0) + (1.0 - actualSum);
                await supabase
                  .from('broad_questions')
                  .update({ weight: correctedWeight })
                  .eq('id', largest.id);
                console.log(`Applied final weight correction: ${largest.id} → ${correctedWeight.toFixed(4)}`);
              }
            } else {
              console.log(`Weight sum verified: ${actualSum.toFixed(6)} ✓`);
            }
          }
          
          break; // Exit the add_items case - we've handled all broad_question items
        }
        
        for (const item of items) {
          let insertData: any = { model_id: modelId };
          let tableName = '';
          
          switch (item_type) {
            case 'parameter': {
              // ============= DUPLICATE PARAMETER CHECK =============
              const existingParam = modelContext.parameters.find(
                (p: any) => p.name.toLowerCase() === item.name.toLowerCase()
              );
              
              if (existingParam) {
                console.log(`Parameter "${item.name}" already exists with ID ${existingParam.id} - reusing existing`);
                
                // Still create question mapping if needed
                let questionId = item.broad_question_id;
                if (questionId === 'NEW' && item.new_question?.question_text) {
                  // Handle new question creation for existing parameter
                  const newQuestionText = item.new_question.question_text;
                  const weightMap = await computeResearchBasedQuestionWeights(
                    modelContext,
                    [newQuestionText],
                    perplexityApiKey,
                    gatewayApiKey
                  );
                  
                  if (weightMap) {
                    // Update existing question weights
                    for (const q of (modelContext.questions || [])) {
                      const newWeight = weightMap.get(q.question_text);
                      if (newWeight !== undefined) {
                        await supabase.from('broad_questions').update({ weight: newWeight }).eq('id', q.id);
                      }
                    }
                    
                    const newQuestionWeight = weightMap.get(newQuestionText) ?? 0.1;
                    const { data: newQuestion } = await supabase
                      .from('broad_questions')
                      .insert({
                        model_id: modelId,
                        question_text: newQuestionText,
                        weight: newQuestionWeight,
                        sort_order: (modelContext.questions || []).length,
                      })
                      .select()
                      .single();
                    
                    if (newQuestion) questionId = newQuestion.id;
                  }
                }
                
                // Create mapping if needed
                if (questionId && questionId !== 'NEW') {
                  await supabase.from('question_parameter_mappings').insert({
                    question_id: questionId,
                    parameter_id: existingParam.id,
                  });
                }
                
                results.push({ 
                  success: true, 
                  id: existingParam.id, 
                  name: item.name, 
                  item_type, 
                  note: 'Used existing parameter (duplicate avoided)' 
                });
                continue;
              }
              
              tableName = 'parameters';
              insertData = {
                ...insertData,
                name: item.name,
                description: item.description || null,
                data_type: item.data_type || 'numeric',
                min_value: item.min_value ?? null,
                max_value: item.max_value ?? null,
                possible_values: item.possible_values || null,
                sort_order: modelContext.parameters.length,
              };
              
              const { data: paramData, error: paramError } = await supabase.from(tableName).insert(insertData).select().single();
              
              if (paramError) {
                results.push({ success: false, error: paramError.message, item });
                continue;
              }
              
              // Handle question mapping
              let questionId = item.broad_question_id;
              
              if (questionId === 'NEW' && item.new_question?.question_text) {
                // Compute research-based weights for all questions (existing + new)
                const newQuestionText = item.new_question.question_text;
                const weightMap = await computeResearchBasedQuestionWeights(
                  modelContext,
                  [newQuestionText],
                  perplexityApiKey,
                  gatewayApiKey
                );
                
                if (!weightMap) {
                  // Weight computation failed - do NOT add the question (safest approach)
                  console.error('Failed to compute research-based weights - blocking question creation');
                  results.push({ 
                    success: false, 
                    error: 'Could not compute research-based weights. Please try again later.',
                    item 
                  });
                  continue;
                }
                
                // Update existing question weights with research-based values
                const existingQuestions = modelContext.questions || [];
                for (const q of existingQuestions) {
                  const newWeight = weightMap.get(q.question_text);
                  if (newWeight !== undefined) {
                    await supabase
                      .from('broad_questions')
                      .update({ weight: newWeight })
                      .eq('id', q.id);
                  }
                }
                
                // Get the weight for the new question
                const newQuestionWeight = weightMap.get(newQuestionText) ?? 0.1;
                
                // Insert new question with research-based weight
                const { data: newQuestion, error: qError } = await supabase
                  .from('broad_questions')
                  .insert({
                    model_id: modelId,
                    question_text: newQuestionText,
                    weight: newQuestionWeight,
                    sort_order: existingQuestions.length,
                  })
                  .select()
                  .single();
                
                if (qError) {
                  console.error('Error creating new question:', qError);
                } else {
                  questionId = newQuestion.id;
                  console.log(`Created new question with research-based weight: ${newQuestionWeight.toFixed(3)}`);
                }
              }
              
              // Create question-parameter mapping if we have a question ID
              if (questionId && questionId !== 'NEW') {
                const { error: mappingError } = await supabase
                  .from('question_parameter_mappings')
                  .insert({
                    question_id: questionId,
                    parameter_id: paramData.id,
                  });
                
                if (mappingError) {
                  console.error('Error creating question mapping:', mappingError);
                } else {
                  console.log(`Mapped parameter ${paramData.id} to question ${questionId}`);
                }
              }
              
              // Build param def for this new parameter
              const newParamDef: ParameterDef = {
                data_type: insertData.data_type,
                min_value: insertData.min_value,
                max_value: insertData.max_value,
                possible_values: insertData.possible_values,
              };
              
              // Insert case_values for all existing cases
              if (paramData && item.case_values?.length > 0) {
                const caseValuesToInsert = item.case_values.map((cv: any) => {
                  // Validate and recalculate normalized value
                  const calculatedNormalized = normalizeValueSimple(cv.raw_value, newParamDef);
                  return {
                    case_id: cv.case_id,
                    parameter_id: paramData.id,
                    raw_value: String(cv.raw_value),
                    normalized_value: calculatedNormalized,
                  };
                });
                
                const { error: cvError } = await supabase.from('case_values').insert(caseValuesToInsert);
                if (cvError) {
                  console.error('Error inserting case_values:', cvError);
                } else {
                  console.log(`Inserted ${caseValuesToInsert.length} case_values for parameter ${paramData.id}`);
                }
              }
              
              // Recalculate sub_profile_values
              if (modelContext.subProfiles.length > 0) {
                await recalculateSubProfileValues(supabase, modelId);
              }
              
              // Insert default solution_values for existing assets (normalized to 0.5)
              if (modelContext.assets.length > 0) {
                const solutionValues = modelContext.assets.map((asset: any) => ({
                  solution_id: asset.id,
                  parameter_id: paramData.id,
                  raw_value: 'TBD',
                  normalized_value: 0.5,
                }));
                const { error: svError } = await supabase.from('solution_values').insert(solutionValues);
                if (svError) {
                  console.error('Error inserting solution_values:', svError);
                }
              }
              
              results.push({ success: true, id: paramData.id, name: item.name, item_type });
              continue;
            }
              
            case 'case': {
              tableName = 'cases';
              insertData = {
                ...insertData,
                label: item.label || null,
                outcome: item.outcome ?? true,
                outcome_label: item.outcome ? 'Positive' : 'Negative',
              };
              
              const { data: caseData, error: caseError } = await supabase.from(tableName).insert(insertData).select().single();
              
              if (caseError) {
                results.push({ success: false, error: caseError.message, item });
                continue;
              }
              
              // Insert case_values for all existing parameters
              if (caseData && item.parameter_values?.length > 0) {
                const caseValuesToInsert = item.parameter_values.map((pv: any) => {
                  const paramDef = paramLookup.get(pv.parameter_id);
                  const calculatedNormalized = paramDef 
                    ? normalizeValueSimple(pv.raw_value, paramDef)
                    : pv.normalized_value;
                  
                  return {
                    case_id: caseData.id,
                    parameter_id: pv.parameter_id,
                    raw_value: String(pv.raw_value),
                    normalized_value: calculatedNormalized,
                  };
                });
                
                const { error: cvError } = await supabase.from('case_values').insert(caseValuesToInsert);
                if (cvError) {
                  console.error('Error inserting case_values for case:', cvError);
                } else {
                  console.log(`Inserted ${caseValuesToInsert.length} case_values for case ${caseData.id}`);
                }
              }
              
              results.push({ success: true, id: caseData.id, name: item.label, item_type });
              continue;
            }
              
            case 'sub_profile':
              tableName = 'sub_profiles';
              insertData = {
                ...insertData,
                code: item.code,
                label: item.label,
              };
              break;
              
            // broad_question is now handled BEFORE the loop - this case should not be reached
            case 'broad_question': {
              console.error('broad_question should be handled before the loop - this is a bug');
              results.push({ success: false, error: 'Internal error: broad_question routing failed', item });
              continue;
            }
              
            case 'asset': {
              tableName = 'solutions';
              insertData = {
                ...insertData,
                name: item.name,
                description: item.description || null,
                external_id: item.external_id || null,
                metadata: item.metadata || {},
              };
              
              const { data: solutionData, error: solutionError } = await supabase.from(tableName).insert(insertData).select().single();
              
              if (solutionError) {
                results.push({ success: false, error: solutionError.message, item });
                continue;
              }
              
              // Insert solution_values for all existing parameters
              if (solutionData && item.solution_values?.length > 0) {
                const solutionValuesToInsert = item.solution_values.map((sv: any) => {
                  const paramDef = paramLookup.get(sv.parameter_id);
                  const calculatedNormalized = paramDef 
                    ? normalizeValueSimple(sv.raw_value, paramDef)
                    : sv.normalized_value;
                  
                  return {
                    solution_id: solutionData.id,
                    parameter_id: sv.parameter_id,
                    raw_value: String(sv.raw_value),
                    normalized_value: calculatedNormalized,
                  };
                });
                
                const { error: svError } = await supabase.from('solution_values').insert(solutionValuesToInsert);
                if (svError) {
                  console.error('Error inserting solution_values:', svError);
                } else {
                  console.log(`Inserted ${solutionValuesToInsert.length} solution_values for asset ${solutionData.id}`);
                }
              }
              
              results.push({ success: true, id: solutionData.id, name: item.name, item_type });
              continue;
            }
          }
          
          // For items without special handling (sub_profile, broad_question)
          const { data, error } = await supabase.from(tableName).insert(insertData).select().single();
          
          if (error) {
            results.push({ success: false, error: error.message, item });
          } else {
            results.push({ success: true, id: data.id, name: item.name || item.label || item.code, item_type });
          }
        }
        break;
      }
      
      case 'update_items': {
        const { item_type, updates } = args;
        const tableMap: Record<string, string> = {
          parameter: 'parameters',
          case: 'cases',
          sub_profile: 'sub_profiles',
          broad_question: 'broad_questions',
          asset: 'solutions',
          weight: 'parameters',
        };
        
        const tableName = tableMap[item_type];
        
        for (const update of updates) {
          const { id, changes } = update;
          const { error } = await supabase.from(tableName).update(changes).eq('id', id);
          
          if (error) {
            results.push({ success: false, error: error.message, id });
          } else {
            results.push({ success: true, id, changes: Object.keys(changes) });
          }
        }
        
        // Recalculate sub-profiles if parameters or cases were updated
        if ((item_type === 'parameter' || item_type === 'case') && modelContext.subProfiles.length > 0) {
          await recalculateSubProfileValues(supabase, modelId);
        }
        break;
      }
      
      case 'delete_items': {
        const { item_type, ids } = args;
        const tableMap: Record<string, string> = {
          parameter: 'parameters',
          case: 'cases',
          sub_profile: 'sub_profiles',
          broad_question: 'broad_questions',
          asset: 'solutions',
        };
        
        const tableName = tableMap[item_type];
        
        for (const id of ids) {
          const { error } = await supabase.from(tableName).delete().eq('id', id);
          
          if (error) {
            results.push({ success: false, error: error.message, id });
          } else {
            results.push({ success: true, id, deleted: true });
          }
        }
        break;
      }
    }
  } catch (err) {
    console.error('Tool execution error:', err);
    results.push({ success: false, error: err instanceof Error ? err.message : 'Unknown error' });
  }
  
  return results;
}

// Build research query based on item type and context
function buildResearchQuery(itemType: string, userMessage: string, modelContext: any): string {
  const { model, parameters, cases } = modelContext;
  const domain = model?.domain || 'general';
  const outcome = model?.outcome_description || 'the prediction';
  
  const caseLabels = cases.map((c: any) => `"${c.label}" (${c.outcome ? 'Positive' : 'Negative'})`).join(', ');
  const paramList = parameters.map((p: any) => {
    let details = `${p.name} (${p.data_type}`;
    if (p.data_type === 'numeric') details += `, range: ${p.min_value}-${p.max_value}`;
    if (p.data_type === 'categorical') details += `, options: ${p.possible_values?.join('/')}`;
    return details + ')';
  }).join('; ');
  
  switch (itemType) {
    case 'parameter':
      return `For a ${domain} model predicting "${outcome}", the user wants to add parameters related to: "${userMessage}"

Existing customer profiles to provide values for:
${caseLabels || 'None yet'}

For each new parameter being added, I need:
1. Realistic value ranges (min/max for numeric, options for categorical)
2. What typical values would be for each of these customer profile types
3. Research-backed data on what differentiates positive vs negative outcomes

Provide specific, measurable values with realistic ranges based on industry standards.`;

    case 'case':
      return `For a ${domain} model predicting "${outcome}", the user wants to add cases/profiles related to: "${userMessage}"

Existing parameters that need values:
${paramList || 'None yet'}

For each new customer profile/case being added, I need:
1. Realistic values for each parameter above
2. Whether this profile typically leads to positive or negative outcome
3. Research-backed characteristics of this customer archetype

Provide specific values based on industry research and typical customer behavior.`;

    case 'asset':
      return `For a ${domain} model, the user wants to add assets/solutions related to: "${userMessage}"

Parameters that need matching values:
${paramList || 'None yet'}

For each new asset/solution, I need:
1. What parameter values this asset best matches
2. Target customer profile characteristics
3. Research-backed product/solution specifications

Provide specific values that represent the ideal customer match for these assets.`;

    default:
      return `Research for ${domain} domain: ${userMessage}`;
  }
}

// Detect what type of items the user wants to add
function detectItemType(message: string): string | null {
  const lowerMsg = message.toLowerCase();
  
  if (lowerMsg.includes('parameter') || lowerMsg.includes('criteria') || lowerMsg.includes('factor')) {
    return 'parameter';
  }
  if (lowerMsg.includes('case') || lowerMsg.includes('profile') || lowerMsg.includes('customer') || lowerMsg.includes('scenario')) {
    return 'case';
  }
  if (lowerMsg.includes('asset') || lowerMsg.includes('product') || lowerMsg.includes('solution')) {
    return 'asset';
  }
  if (lowerMsg.includes('question')) {
    return 'broad_question';
  }
  
  return null;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { messages, modelId, context } = await req.json();
    
    if (!modelId) {
      return new Response(JSON.stringify({ error: "modelId is required for editing mode" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    
    const AI_GATEWAY_API_KEY = Deno.env.get("AI_GATEWAY_API_KEY");
    const PERPLEXITY_API_KEY = Deno.env.get("PERPLEXITY_API_KEY");
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    
    if (!AI_GATEWAY_API_KEY) {
      throw new Error("AI_GATEWAY_API_KEY is not configured");
    }
    
    const supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!);
    
    // Fetch model context
    const modelContext = await fetchModelContext(supabase, modelId);
    
    if (!modelContext.model) {
      return new Response(JSON.stringify({ error: "Model not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    
    console.log(`Chat editor request for model ${modelId} in context: ${context}`);
    
    // Get the user's latest message
    const lastUserMessage = messages.filter((m: any) => m.role === 'user').pop()?.content || '';
    
    // Determine if we should use tools (not in prediction mode)
    const useTools = context !== 'prediction';
    
    // Check entire conversation for add intent (not just last message)
    const fullConversation = messages.map((m: any) => m.content).join(' ').toLowerCase();
    const detectedItemType = detectItemType(fullConversation);
    
    // Detect action intent
    const addPattern = /\b(add|create|new|more|generate|insert)\b/i;
    const updatePattern = /\b(update|modify|change|edit|set)\b/i;
    const deletePattern = /\b(delete|remove|drop)\b/i;
    const approvalPattern = /\b(proceed|continue|yes|ok|do it|go ahead|ready|approved?|confirm)\b/i;
    
    const isAddingItems = addPattern.test(fullConversation);
    const isUpdatingItems = updatePattern.test(lastUserMessage);
    const isDeletingItems = deletePattern.test(lastUserMessage);
    const isApproval = approvalPattern.test(lastUserMessage);
    
    console.log(`Intent detection: add=${isAddingItems}, update=${isUpdatingItems}, delete=${isDeletingItems}, approval=${isApproval}, itemType=${detectedItemType}`);
    
    // Research with Perplexity before generating if we're adding items
    let domainResearch = "";
    
    if (PERPLEXITY_API_KEY && useTools && (isAddingItems || isApproval) && detectedItemType) {
      try {
        const researchQuery = buildResearchQuery(detectedItemType, fullConversation, modelContext);
        domainResearch = await searchWithPerplexity(researchQuery, PERPLEXITY_API_KEY);
        console.log("Domain research completed for:", detectedItemType);
      } catch (error) {
        console.error("Perplexity research failed, continuing without:", error);
      }
    }
    
    // Build system prompt based on context and research
    const systemPrompt = buildSystemPrompt(context || 'parameter_setup', modelContext, domainResearch);
    
    // First API call - may include tool calls
    const requestBody: any = {
      model: "google/gemini-2.5-flash",
      messages: [
        { role: "system", content: systemPrompt },
        ...messages,
      ],
      stream: false,
    };
    
    if (useTools) {
      requestBody.tools = tools;
      
      // Force tool usage when intent is clear - don't let AI just describe actions
      if ((isAddingItems || isApproval) && detectedItemType) {
        requestBody.tool_choice = { type: "function", function: { name: "add_items" } };
        console.log("Forcing tool_choice: add_items");
      } else if (isUpdatingItems && detectedItemType) {
        requestBody.tool_choice = { type: "function", function: { name: "update_items" } };
        console.log("Forcing tool_choice: update_items");
      } else if (isDeletingItems && detectedItemType) {
        requestBody.tool_choice = { type: "function", function: { name: "delete_items" } };
        console.log("Forcing tool_choice: delete_items");
      } else {
        requestBody.tool_choice = "auto";
      }
    }
    
    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${AI_GATEWAY_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("AI gateway error:", response.status, errorText);
      
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limit exceeded. Please try again in a moment." }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "AI credits exhausted. Please add credits to continue." }), {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      
      return new Response(JSON.stringify({ error: "AI service error" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = await response.json();
    const choice = data.choices?.[0];
    
    if (!choice) {
      return new Response(JSON.stringify({ error: "No response from AI" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    
    // Check for tool calls
    const toolCalls = choice.message?.tool_calls;
    let content = choice.message?.content || '';
    let executedActions: any[] = [];
    
    console.log(`AI response - toolCalls: ${toolCalls?.length || 0}, content length: ${content.length}`);
    
    if (toolCalls && toolCalls.length > 0) {
      console.log(`Executing ${toolCalls.length} tool calls`);
      
      for (const toolCall of toolCalls) {
        const toolName = toolCall.function.name;
        const args = JSON.parse(toolCall.function.arguments);
        
        console.log(`Executing tool: ${toolName}`, JSON.stringify(args, null, 2));
        
        const results = await executeTool(supabase, modelId, toolName, args, modelContext, PERPLEXITY_API_KEY ?? null, AI_GATEWAY_API_KEY!);
        executedActions.push({ tool: toolName, args, results });
      }
      
      // Format action results into the response
      const actionSummary = executedActions.map(action => {
        const successCount = action.results.filter((r: any) => r.success).length;
        const failCount = action.results.filter((r: any) => !r.success).length;
        
        if (action.tool === 'add_items') {
          const names = action.results.filter((r: any) => r.success).map((r: any) => r.name).join(', ');
          let summary = `✅ Added ${successCount} ${action.args.item_type}(s)${names ? `: ${names}` : ''}`;
          
          // Add info about cascaded values
          if (action.args.item_type === 'parameter' && modelContext.cases.length > 0) {
            summary += ` (with values for ${modelContext.cases.length} cases)`;
          } else if (action.args.item_type === 'case' && modelContext.parameters.length > 0) {
            summary += ` (with values for ${modelContext.parameters.length} parameters)`;
          } else if (action.args.item_type === 'asset' && modelContext.parameters.length > 0) {
            summary += ` (with values for ${modelContext.parameters.length} parameters)`;
          }
          
          if (failCount > 0) summary += ` (${failCount} failed)`;
          return summary;
        } else if (action.tool === 'update_items') {
          return `✅ Updated ${successCount} ${action.args.item_type}(s)${failCount > 0 ? ` (${failCount} failed)` : ''}`;
        } else if (action.tool === 'delete_items') {
          return `✅ Deleted ${successCount} ${action.args.item_type}(s)${failCount > 0 ? ` (${failCount} failed)` : ''}`;
        }
        return '';
      }).filter(Boolean).join('\n');
      
      // Append action summary to content
      if (actionSummary) {
        content = content ? `${content}\n\n${actionSummary}` : actionSummary;
      }
    }

    return new Response(JSON.stringify({ 
      content,
      executedActions,
      hasActions: executedActions.length > 0,
    }), { 
      headers: { 
        ...corsHeaders, 
        "Content-Type": "application/json" 
      } 
    });
  } catch (error) {
    console.error("Chat editor error:", error);
    return new Response(JSON.stringify({ 
      error: error instanceof Error ? error.message : "Unknown error" 
    }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
