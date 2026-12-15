/**
 * Shared weight calculation utilities for CBR model
 * 
 * Weights belong to broad_questions, not parameters.
 * Parameter weights are derived at runtime as: question_weight / number_of_params_under_question
 */

export interface QuestionWeightInfo {
  questionId: string;
  questionWeight: number;
  parameterIds: string[];
}

/**
 * Calculate derived parameter weights from question weights
 * 
 * @param parameters - Array of parameters with their IDs
 * @param questions - Array of questions with their IDs and weights
 * @param mappings - Array of question-to-parameter mappings
 * @returns Map of parameter ID to derived weight
 */
export function calculateDerivedWeights(
  parameters: Array<{ id: string }>,
  questions: Array<{ id: string; weight: number | null }>,
  mappings: Array<{ question_id: string; parameter_id: string }>
): Map<string, number> {
  const paramWeights = new Map<string, number>();
  
  // Create a set of parameter IDs for quick lookup
  const paramIds = new Set(parameters.map(p => p.id));
  
  // Group parameters by question
  const questionToParams = new Map<string, string[]>();
  for (const mapping of mappings) {
    // Only include mappings for parameters that exist
    if (paramIds.has(mapping.parameter_id)) {
      const params = questionToParams.get(mapping.question_id) || [];
      params.push(mapping.parameter_id);
      questionToParams.set(mapping.question_id, params);
    }
  }
  
  // Calculate derived weight for each parameter
  for (const question of questions) {
    const questionWeight = question.weight ?? 1;
    const paramIdsForQuestion = questionToParams.get(question.id) || [];
    
    if (paramIdsForQuestion.length > 0) {
      // Distribute question weight equally among its parameters
      const derivedWeight = questionWeight / paramIdsForQuestion.length;
      
      for (const paramId of paramIdsForQuestion) {
        // If a parameter is mapped to multiple questions, sum the weights
        const currentWeight = paramWeights.get(paramId) || 0;
        paramWeights.set(paramId, currentWeight + derivedWeight);
      }
    }
  }
  
  // Handle unmapped parameters (fallback to equal distribution)
  const unmappedParams = parameters.filter(p => !paramWeights.has(p.id));
  if (unmappedParams.length > 0) {
    console.log(`Warning: ${unmappedParams.length} parameters are not mapped to any question`);
    const fallbackWeight = 1 / parameters.length;
    for (const param of unmappedParams) {
      paramWeights.set(param.id, fallbackWeight);
    }
  }
  
  // Normalize weights to sum to 1.0
  const totalWeight = Array.from(paramWeights.values()).reduce((a, b) => a + b, 0);
  if (totalWeight > 0) {
    for (const [paramId, weight] of paramWeights) {
      paramWeights.set(paramId, weight / totalWeight);
    }
  } else {
    // If all weights are 0, distribute equally
    const equalWeight = 1 / parameters.length;
    for (const param of parameters) {
      paramWeights.set(param.id, equalWeight);
    }
  }
  
  return paramWeights;
}

/**
 * Convert derived weights map to array in parameter order
 * 
 * @param parameters - Array of parameters (defines the order)
 * @param derivedWeights - Map of parameter ID to weight
 * @returns Array of weights in the same order as parameters
 */
export function weightsToArray(
  parameters: Array<{ id: string }>,
  derivedWeights: Map<string, number>
): number[] {
  return parameters.map(p => derivedWeights.get(p.id) || (1 / parameters.length));
}
