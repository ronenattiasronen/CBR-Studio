import { supabase } from "@/integrations/supabase/client";

export { supabase };

// Type definitions for our tables
export interface CBRModel {
  id: string;
  name: string;
  description: string | null;
  domain: string | null;
  outcome_description: string | null;
  weight_method: 'expert' | 'ml_learned';
  created_at: string;
  updated_at: string;
}

export interface Parameter {
  id: string;
  model_id: string;
  name: string;
  description: string | null;
  data_type: 'numeric' | 'categorical' | 'boolean';
  min_value: number | null;
  max_value: number | null;
  possible_values: string[] | null;
  learned_weight: number | null;
  sort_order: number;
  created_at: string;
}

export interface Case {
  id: string;
  model_id: string;
  label: string | null;
  outcome: boolean;
  outcome_label: string | null;
  created_at: string;
}

export interface CaseValue {
  id: string;
  case_id: string;
  parameter_id: string;
  raw_value: string;
  normalized_value: number;
}

export interface ChatMessage {
  id: string;
  model_id: string | null;
  role: 'user' | 'assistant' | 'system';
  content: string;
  context: string | null;
  created_at: string;
}

// New types for Broad Questions and Sub-Profiles
export interface BroadQuestion {
  id: string;
  model_id: string;
  question_text: string;
  weight: number;
  sort_order: number;
  created_at: string;
}

export interface QuestionParameterMapping {
  id: string;
  question_id: string;
  parameter_id: string;
}

export interface SubProfile {
  id: string;
  model_id: string;
  code: string;
  label: string;
  created_at: string;
}

export interface SubProfileMember {
  id: string;
  sub_profile_id: string;
  case_id: string;
}

export interface SubProfileValue {
  id: string;
  sub_profile_id: string;
  parameter_id: string;
  normalized_value: number;
}

// Parameter definition for normalization
export interface ParameterDef {
  data_type: 'numeric' | 'categorical' | 'boolean' | string;
  min_value: number | null;
  max_value: number | null;
  possible_values: string[] | null;
}

export interface NormalizeResult {
  normalized: number;
  isValid: boolean;
  error?: string;
}

/**
 * Normalize any raw value to a 0-1 range based on parameter definition
 * 
 * - Boolean: true/yes/1 → 1.0, everything else → 0.0
 * - Categorical: position in possible_values array, scaled to 0-1
 * - Numeric: (value - min) / (max - min), clamped to range
 */
export function normalizeValue(
  rawValue: string | number | boolean | null | undefined,
  param: ParameterDef
): NormalizeResult {
  // Handle missing values
  if (rawValue === null || rawValue === undefined || rawValue === '') {
    return { normalized: 0, isValid: false, error: 'Value is required' };
  }

  // Boolean normalization
  if (param.data_type === 'boolean') {
    const trueValues = [true, 'true', 'True', 'TRUE', 'yes', 'Yes', 'YES', 1, '1'];
    const normalized = trueValues.includes(rawValue) ? 1 : 0;
    return { normalized, isValid: true };
  }

  // Categorical normalization
  if (param.data_type === 'categorical') {
    if (!param.possible_values || param.possible_values.length === 0) {
      return { normalized: 0, isValid: false, error: 'No possible values defined for categorical parameter' };
    }
    
    const stringValue = String(rawValue);
    const index = param.possible_values.indexOf(stringValue);
    
    if (index === -1) {
      // Try case-insensitive match
      const lowerValue = stringValue.toLowerCase();
      const caseInsensitiveIndex = param.possible_values.findIndex(
        v => v.toLowerCase() === lowerValue
      );
      
      if (caseInsensitiveIndex === -1) {
        return { normalized: 0, isValid: false, error: `Invalid categorical value: ${rawValue}` };
      }
      
      const normalized = param.possible_values.length > 1
        ? caseInsensitiveIndex / (param.possible_values.length - 1)
        : 0;
      return { normalized, isValid: true };
    }
    
    const normalized = param.possible_values.length > 1
      ? index / (param.possible_values.length - 1)
      : 0;
    return { normalized, isValid: true };
  }

  // Numeric normalization
  if (param.data_type === 'numeric') {
    const numValue = typeof rawValue === 'number' ? rawValue : parseFloat(String(rawValue));
    
    if (isNaN(numValue)) {
      return { normalized: 0, isValid: false, error: `Not a valid number: ${rawValue}` };
    }
    
    if (param.min_value !== null && param.max_value !== null) {
      const range = param.max_value - param.min_value;
      
      if (range <= 0) {
        return { normalized: 0, isValid: false, error: 'Invalid min/max range (max must be greater than min)' };
      }
      
      // Clamp to range and normalize
      const clamped = Math.max(param.min_value, Math.min(param.max_value, numValue));
      const normalized = (clamped - param.min_value) / range;
      return { normalized, isValid: true };
    }
    
    // No range defined - return raw value (risky but preserves existing behavior)
    return { normalized: numValue, isValid: true };
  }

  return { normalized: 0, isValid: false, error: `Unknown data type: ${param.data_type}` };
}

/**
 * Simple normalization that returns just the number (for backward compatibility)
 */
export function normalizeValueSimple(
  rawValue: string | number | boolean | null | undefined,
  param: Pick<Parameter, 'data_type' | 'min_value' | 'max_value' | 'possible_values'>
): number {
  const result = normalizeValue(rawValue, param);
  return result.normalized;
}
