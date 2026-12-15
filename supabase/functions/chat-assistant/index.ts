import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Detect if the user has confirmed their sub-niche
function extractSubNiche(assistantMessage: string): string | null {
  // Look for confirmation patterns like "Perfect! I'll create a CBR model for [sub-niche]"
  const confirmPatterns = [
    /(?:Perfect|Great|Got it|Excellent)!?\s*I'?ll\s*create\s*a\s*CBR\s*model\s*for\s*["']?([^"'\n.]+)["']?/i,
    /(?:I'll|I will)\s*create\s*(?:a|your)\s*(?:CBR\s*)?model\s*for\s*["']?([^"'\n.]+)["']?/i,
    /SUB_NICHE_CONFIRMED:\s*["']?([^"'\n]+)["']?/i,
  ];
  
  for (const pattern of confirmPatterns) {
    const match = assistantMessage.match(pattern);
    if (match && match[1]) {
      return match[1].trim();
    }
  }
  return null;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { messages, context } = await req.json();
    const AI_GATEWAY_API_KEY = Deno.env.get("AI_GATEWAY_API_KEY");
    
    if (!AI_GATEWAY_API_KEY) {
      throw new Error("AI_GATEWAY_API_KEY is not configured");
    }

    // Simplified system prompt focused ONLY on sub-niche identification
    const systemPrompt = `You are a friendly assistant helping users identify their specific business sub-niche for a CBR (Case-Based Reasoning) model.

YOUR ONLY JOB: Figure out what specific sub-niche the user needs. Ask minimal clarifying questions (1-2 max).

Examples of niches → sub-niches:
- Real estate → Tenant payment reliability, Property value prediction, Rental pricing
- Finance → Loan approval, Credit scoring, Investment risk assessment
- Healthcare → Patient readmission risk, Treatment effectiveness, Insurance claim approval
- HR → Candidate hiring success, Employee churn prediction, Performance evaluation
- Retail → Customer purchase prediction, Product recommendation, Fraud detection
- Insurance → Claim approval, Risk assessment, Premium pricing

CONVERSATION FLOW:
1. If the user describes a general area (e.g., "real estate"), ask ONE question to narrow down the specific decision they want to automate
2. If the user describes something specific (e.g., "predict if tenants will pay rent"), confirm it immediately
3. Once you understand the sub-niche, respond with EXACTLY this format:
   "Perfect! I'll create a CBR model for [specific sub-niche description]."

RULES:
- Ask at most 1-2 clarifying questions
- Don't ask about parameters, data types, or technical details - that comes later automatically
- Focus on understanding WHAT decision they want to automate
- Be conversational and encouraging
- When confirmed, your response MUST include "I'll create a CBR model for" followed by the sub-niche`;

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${AI_GATEWAY_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: systemPrompt },
          ...messages,
        ],
        stream: true,
      }),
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

    return new Response(response.body, { 
      headers: { 
        ...corsHeaders, 
        "Content-Type": "text/event-stream" 
      } 
    });
  } catch (error) {
    console.error("Chat assistant error:", error);
    return new Response(JSON.stringify({ 
      error: error instanceof Error ? error.message : "Unknown error" 
    }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
