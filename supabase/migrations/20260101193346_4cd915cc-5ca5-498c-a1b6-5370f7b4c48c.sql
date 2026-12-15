-- Remove the weight column from parameters table
-- Weights are now derived from broad_questions through question_parameter_mappings
ALTER TABLE parameters DROP COLUMN IF EXISTS weight;