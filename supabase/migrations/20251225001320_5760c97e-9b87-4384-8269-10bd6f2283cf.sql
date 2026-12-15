-- Create new tables for Broad Questions and Sub-Profiles architecture

-- Broad Questions table (separate from parameters, used for customer matching)
CREATE TABLE public.broad_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_id UUID NOT NULL REFERENCES public.cbr_models(id) ON DELETE CASCADE,
  question_text TEXT NOT NULL,
  weight NUMERIC DEFAULT 1.0,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Many-to-many mapping: Broad Questions ↔ Parameters
CREATE TABLE public.question_parameter_mappings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES public.broad_questions(id) ON DELETE CASCADE,
  parameter_id UUID NOT NULL REFERENCES public.parameters(id) ON DELETE CASCADE,
  UNIQUE(question_id, parameter_id)
);

-- Sub-profiles table (combinations of base profiles, NO outcome)
CREATE TABLE public.sub_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_id UUID NOT NULL REFERENCES public.cbr_models(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  label TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Sub-profile composition (which base profiles/cases are combined)
CREATE TABLE public.sub_profile_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sub_profile_id UUID NOT NULL REFERENCES public.sub_profiles(id) ON DELETE CASCADE,
  case_id UUID NOT NULL REFERENCES public.cases(id) ON DELETE CASCADE,
  UNIQUE(sub_profile_id, case_id)
);

-- Auto-calculated parameter values for sub-profiles (weighted average of member base profiles)
CREATE TABLE public.sub_profile_values (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sub_profile_id UUID NOT NULL REFERENCES public.sub_profiles(id) ON DELETE CASCADE,
  parameter_id UUID NOT NULL REFERENCES public.parameters(id) ON DELETE CASCADE,
  normalized_value NUMERIC NOT NULL,
  UNIQUE(sub_profile_id, parameter_id)
);

-- Enable Row Level Security on all new tables
ALTER TABLE public.broad_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_parameter_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_profile_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_profile_values ENABLE ROW LEVEL SECURITY;

-- RLS Policies for broad_questions
CREATE POLICY "Allow all access to broad_questions" 
ON public.broad_questions 
FOR ALL 
USING (true) 
WITH CHECK (true);

-- RLS Policies for question_parameter_mappings
CREATE POLICY "Allow all access to question_parameter_mappings" 
ON public.question_parameter_mappings 
FOR ALL 
USING (true) 
WITH CHECK (true);

-- RLS Policies for sub_profiles
CREATE POLICY "Allow all access to sub_profiles" 
ON public.sub_profiles 
FOR ALL 
USING (true) 
WITH CHECK (true);

-- RLS Policies for sub_profile_members
CREATE POLICY "Allow all access to sub_profile_members" 
ON public.sub_profile_members 
FOR ALL 
USING (true) 
WITH CHECK (true);

-- RLS Policies for sub_profile_values
CREATE POLICY "Allow all access to sub_profile_values" 
ON public.sub_profile_values 
FOR ALL 
USING (true) 
WITH CHECK (true);