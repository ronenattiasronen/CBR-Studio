import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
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
          content: 'You are a domain research expert. Provide detailed, factual information about decision-making factors and customer profiling criteria. Focus on measurable parameters and their relative importance.' 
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

// CBR methodology from the uploaded document
const CBR_METHODOLOGY = `
CBR Model Structure:
A CBR model consists of THREE main components:

TABLE 1 - Broad Questions + Weights Table:
CRITICAL REQUIREMENTS FOR BROAD QUESTIONS:
- Every question MUST be a grammatically correct English question ending with a question mark (?)
- Questions must be BROAD enough to gather information for MULTIPLE parameters at once
- Broadness is essential because it enables recognition of SUB-PROFILES (combinations of base profiles)
- If questions are too narrow (mapping to only one parameter), the AI cannot identify sub-profiles

GOOD EXAMPLES (broad, grammatically correct):
- "How would you describe your organization's overall financial health and growth trajectory over the past few years?"
- "What is your experience with similar projects, and what challenges have you encountered?"
- "Could you tell me about your risk tolerance and how you typically handle uncertainty in business decisions?"
- "What are your primary goals, and what timeline are you working with to achieve them?"

BAD EXAMPLES (avoid these):
- "Annual revenue" (NOT a question - missing question mark)
- "What is your revenue?" (too narrow - maps to only one parameter)
- "Risk level" (NOT a question)
- "Do you have experience?" (too narrow, yes/no format)

- Row 1: BROAD QUESTIONS - grammatically correct questions ending with "?"
- Row 2: Weights for each question (0.0-1.0, summing to approximately 1.0)
- Row 3: Which parameters this question helps determine (parameter mappings - each question should map to 2-5 parameters)

TABLE 2 - Parameters (Internal):
- Technical parameters derived from the broad questions
- These are the actual measurable criteria used for matching
- Each has a data type, min/max or possible values
- Parameters are NOT shown to customers directly

TABLE 3 - Customer Profiles (Base Profiles):
- Columns are the parameters from Table 2
- Rows are customer profile archetypes (e.g., "High Risk", "Medium Risk", "Low Risk")
- Cell values are normalized scores (0-1) representing the ideal/typical value for that profile
- Each profile has an expected outcome

VALUE NORMALIZATION (CRITICAL):
All parameter values MUST be normalized to 0-1 range:
- Boolean: true/yes → 1.0, false/no → 0.0
- Categorical: position in list divided by (list length - 1)
  Example: ["Low", "Medium", "High"] → Low=0.0, Medium=0.5, High=1.0
- Numeric: (value - min) / (max - min)
  Example: Age 25 with range 18-65 → (25-18)/(65-18) = 0.149

Building Process:
1. Identify 5-10 BROAD questions (grammatically correct, ending with ?) that gather info for multiple parameters
2. Define 8-15 underlying parameters with their data types
3. Map each broad question to 2-5 parameters it helps determine
4. Assign weights to broad questions based on importance
5. Define 20-50 customer profile archetypes
6. Fill in the profile matrix with normalized values
`;

// Tool for generating the complete CBR model with broad questions
const generateCBRTool = {
  type: "function",
  function: {
    name: "generate_cbr_tables",
    description: "Generate the three CBR tables: broad questions/weights/mappings, parameters, and customer profiles",
    parameters: {
      type: "object",
      properties: {
        model: {
          type: "object",
          properties: {
            name: { type: "string", description: "Model name based on sub-niche" },
            domain: { type: "string", description: "Business domain" },
            description: { type: "string", description: "What this model predicts" },
            outcome_description: { type: "string", description: "The decision question" },
            positive_label: { type: "string", description: "Positive outcome label" },
            negative_label: { type: "string", description: "Negative outcome label" }
          },
          required: ["name", "domain", "description", "outcome_description", "positive_label", "negative_label"]
        },
        broad_questions: {
          type: "array",
          description: "Table 1: Broad customer-facing questions with their weights and parameter mappings",
          items: {
            type: "object",
            properties: {
              question_text: { type: "string", description: "A grammatically correct English question ending with '?' - must be BROAD enough to cover 2-5 parameters for sub-profile recognition" },
              weight: { type: "number", description: "Importance weight (0.0-1.0)" },
              mapped_parameter_names: { 
                type: "array", 
                items: { type: "string" }, 
                description: "List of parameter names this question helps determine" 
              }
            },
            required: ["question_text", "weight", "mapped_parameter_names"]
          }
        },
        parameters: {
          type: "array",
          description: "Table 2: Internal parameters (technical criteria). NOTE: Weights are NOT on parameters - they come from broad_questions",
          items: {
            type: "object",
            properties: {
              name: { type: "string", description: "Short parameter name (e.g., 'Annual Income', 'Credit Score')" },
              description: { type: "string", description: "Brief description of what this parameter measures" },
              data_type: { type: "string", enum: ["numeric", "categorical", "boolean"] },
              min_value: { type: "number", description: "Min for numeric" },
              max_value: { type: "number", description: "Max for numeric" },
              possible_values: { type: "array", items: { type: "string" }, description: "Options for categorical" }
            },
            required: ["name", "description", "data_type"]
          }
        },
        customer_profiles: {
          type: "array",
          description: "Table 3: Customer profile archetypes (base profiles)",
          items: {
            type: "object",
            properties: {
              label: { type: "string", description: "Profile name (e.g., 'High Risk', 'Ideal Customer')" },
              outcome: { type: "boolean", description: "Expected outcome for this profile" },
              parameter_values: {
                type: "array",
                description: "Normalized values for each parameter (same order as parameters array)",
                items: {
                  type: "object",
                  properties: {
                    parameter_name: { type: "string" },
                    raw_value: { type: "string", description: "Human-readable value" },
                    normalized_value: { type: "number", description: "0-1 normalized score" }
                  },
                  required: ["parameter_name", "raw_value", "normalized_value"]
                }
              }
            },
            required: ["label", "outcome", "parameter_values"]
          }
        }
      },
      required: ["model", "broad_questions", "parameters", "customer_profiles"]
    }
  }
};

/**
 * Validate and recalculate normalized values for AI-generated profiles
 * This ensures consistency with our normalization logic
 */
function validateAndNormalizeProfiles(
  generatedModel: {
    parameters: Array<{
      name: string;
      data_type: string;
      min_value?: number;
      max_value?: number;
      possible_values?: string[];
    }>;
    customer_profiles: Array<{
      label: string;
      outcome: boolean;
      parameter_values: Array<{
        parameter_name: string;
        raw_value: string;
        normalized_value: number;
      }>;
    }>;
  }
): { validationErrors: string[]; correctedCount: number } {
  const validationErrors: string[] = [];
  let correctedCount = 0;

  // Build parameter lookup
  const paramLookup = new Map<string, ParameterDef>();
  for (const param of generatedModel.parameters) {
    paramLookup.set(param.name, {
      data_type: param.data_type,
      min_value: param.min_value ?? null,
      max_value: param.max_value ?? null,
      possible_values: param.possible_values ?? null,
    });
  }

  // Validate and correct each profile's parameter values
  for (const profile of generatedModel.customer_profiles) {
    for (const pv of profile.parameter_values) {
      const paramDef = paramLookup.get(pv.parameter_name);
      
      if (!paramDef) {
        validationErrors.push(`Profile "${profile.label}": Unknown parameter "${pv.parameter_name}"`);
        continue;
      }

      // Recalculate normalized value using our shared function
      const calculatedNormalized = normalizeValueSimple(pv.raw_value, paramDef);
      
      // Check if AI's value differs significantly from calculated
      const aiValue = pv.normalized_value;
      const diff = Math.abs(aiValue - calculatedNormalized);
      
      if (diff > 0.01) {
        console.log(`Correcting ${profile.label}.${pv.parameter_name}: AI=${aiValue.toFixed(3)} → Calc=${calculatedNormalized.toFixed(3)}`);
        pv.normalized_value = calculatedNormalized;
        correctedCount++;
      }
    }
  }

  return { validationErrors, correctedCount };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { subNiche } = await req.json();
    
    if (!subNiche) {
      throw new Error("subNiche is required");
    }

    const AI_GATEWAY_API_KEY = Deno.env.get("AI_GATEWAY_API_KEY");
    const PERPLEXITY_API_KEY = Deno.env.get("PERPLEXITY_API_KEY");
    
    if (!AI_GATEWAY_API_KEY) {
      throw new Error("AI_GATEWAY_API_KEY is not configured");
    }

    console.log("Generating CBR model for sub-niche:", subNiche);

    // Step 1: Research the sub-niche with Perplexity
    let domainResearch = "";
    if (PERPLEXITY_API_KEY) {
      try {
        const researchQuery = `What are the key factors and decision criteria for ${subNiche}?
        
I need to understand:
1. What parameters/questions are used to evaluate or profile customers/cases in this area?
2. What is the relative importance of each factor?
3. What are typical customer/case profiles (archetypes) in this domain?
4. What distinguishes successful from unsuccessful outcomes?

Please provide specific, measurable criteria with typical value ranges.`;

        domainResearch = await searchWithPerplexity(researchQuery, PERPLEXITY_API_KEY);
        console.log("Domain research completed");
      } catch (error) {
        console.error("Perplexity research failed, continuing without:", error);
      }
    }

    // Step 2: Generate the CBR model using AI with tool calling
    const generationPrompt = `Generate a complete CBR model for: "${subNiche}"

${CBR_METHODOLOGY}

${domainResearch ? `\nDomain Research Results:\n${domainResearch}\n` : ""}

CRITICAL REQUIREMENTS:

1. BROAD QUESTIONS (5-10 questions) - THIS IS THE MOST IMPORTANT PART:
   - Every question MUST be a grammatically correct English sentence ending with "?"
   - Questions must be BROAD - each should gather information for 2-5 parameters
   - Broadness enables recognition of SUB-PROFILES (combinations of base profiles)
   - GOOD: "How would you describe your organization's financial health and growth trajectory over recent years?"
   - BAD: "What is your revenue?" (too narrow), "Annual revenue" (not a question)
   - WEIGHTS BELONG ON QUESTIONS, NOT PARAMETERS - question weights should sum to ~1.0
   
2. Create 8-15 internal PARAMETERS (NO weight field - weights come from questions)
   - These are the technical criteria derived from the broad questions
   - Each parameter needs a data type and valid ranges
   
3. Map each broad question to 2-5 parameters via mapped_parameter_names
   - A question like "Could you tell me about your financial situation and future projections?" might map to: income, debt_ratio, savings, growth_rate
   - Parameter weights are DERIVED at runtime: question_weight / number_of_params_under_question
   
4. Create 20-50 customer profile archetypes covering the spectrum from negative to positive outcomes
   - For each profile, provide realistic parameter values based on domain knowledge
   
5. Ensure broad question weights reflect actual domain importance (sum to ~1.0)

6. Include a good mix of numeric, categorical, and boolean parameters

7. For categorical parameters, provide the raw_value exactly matching one of the possible_values

8. For numeric parameters, provide raw_value as a number within min_value-max_value range

9. For boolean parameters, use "true" or "false" as raw_value

REMEMBER: Weights are ONLY on broad_questions. Parameters do NOT have weights.

Generate the complete model now.`;

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${AI_GATEWAY_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { 
            role: "system", 
            content: "You are an expert at designing Case-Based Reasoning models. Generate complete, practical model configurations with realistic data. CRITICAL: Every broad question MUST be a grammatically correct English question ending with '?' and must be BROAD enough to cover 2-5 parameters. WEIGHTS belong ONLY on broad_questions (sum to ~1.0) - parameters do NOT have weights. Ensure all normalized_value fields are between 0 and 1." 
          },
          { role: "user", content: generationPrompt }
        ],
        tools: [generateCBRTool],
        tool_choice: { type: "function", function: { name: "generate_cbr_tables" } }
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("AI gateway error:", response.status, errorText);
      
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limit exceeded. Please try again." }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "AI credits exhausted." }), {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      
      throw new Error(`AI generation failed: ${response.status}`);
    }

    const data = await response.json();
    console.log("Generation response received");
    
    const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];
    if (toolCall?.function?.name === "generate_cbr_tables") {
      try {
        const generatedModel = JSON.parse(toolCall.function.arguments);
        console.log("Model generated successfully:", generatedModel.model?.name);
        console.log("Broad questions:", generatedModel.broad_questions?.length);
        console.log("Parameters:", generatedModel.parameters?.length);
        console.log("Profiles:", generatedModel.customer_profiles?.length);
        
        // Step 3: Validate and correct normalized values
        const { validationErrors, correctedCount } = validateAndNormalizeProfiles(generatedModel);
        
        if (validationErrors.length > 0) {
          console.warn("Validation warnings:", validationErrors);
        }
        if (correctedCount > 0) {
          console.log(`Corrected ${correctedCount} normalized values`);
        }
        
        return new Response(JSON.stringify({
          success: true,
          data: generatedModel,
          validation: {
            correctedCount,
            errors: validationErrors,
          }
        }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      } catch (parseError) {
        console.error("Failed to parse generated model:", parseError);
        throw new Error("Failed to parse generated model");
      }
    }

    throw new Error("Unexpected response format from AI");
  } catch (error) {
    console.error("Generate CBR model error:", error);
    return new Response(JSON.stringify({ 
      success: false,
      error: error instanceof Error ? error.message : "Unknown error" 
    }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});