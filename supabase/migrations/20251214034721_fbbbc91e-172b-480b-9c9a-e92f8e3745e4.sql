-- Create enum for parameter data types
CREATE TYPE public.parameter_type AS ENUM ('numeric', 'categorical', 'boolean');

-- Create enum for weight method
CREATE TYPE public.weight_method AS ENUM ('expert', 'ml_learned');

-- Create CBR models table
CREATE TABLE public.cbr_models (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  domain TEXT,
  outcome_description TEXT,
  weight_method weight_method DEFAULT 'expert',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create parameters table
CREATE TABLE public.parameters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_id UUID NOT NULL REFERENCES public.cbr_models(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  data_type parameter_type NOT NULL DEFAULT 'numeric',
  min_value NUMERIC,
  max_value NUMERIC,
  possible_values TEXT[], -- For categorical types
  weight NUMERIC DEFAULT 1.0, -- Expert-assigned weight (1-10 scale)
  learned_weight NUMERIC, -- ML-learned weight
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create cases table (historical data)
CREATE TABLE public.cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_id UUID NOT NULL REFERENCES public.cbr_models(id) ON DELETE CASCADE,
  label TEXT, -- Optional case identifier
  outcome BOOLEAN NOT NULL, -- The actual decision/outcome
  outcome_label TEXT, -- Human-readable outcome (e.g., "Approved", "Rejected")
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create case values table (parameter values for each case)
CREATE TABLE public.case_values (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL REFERENCES public.cases(id) ON DELETE CASCADE,
  parameter_id UUID NOT NULL REFERENCES public.parameters(id) ON DELETE CASCADE,
  raw_value TEXT NOT NULL, -- Original value as entered
  normalized_value NUMERIC NOT NULL, -- 0-1 normalized value
  UNIQUE(case_id, parameter_id)
);

-- Create chat messages table for AI assistant
CREATE TABLE public.chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_id UUID REFERENCES public.cbr_models(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  context TEXT, -- What phase of the process this message relates to
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create function to update updated_at timestamp
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- Create trigger for cbr_models
CREATE TRIGGER update_cbr_models_updated_at
  BEFORE UPDATE ON public.cbr_models
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Enable RLS on all tables (but allow all access for MVP - no auth)
ALTER TABLE public.cbr_models ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parameters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.case_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- Create permissive policies for MVP (no auth required)
CREATE POLICY "Allow all access to cbr_models" ON public.cbr_models FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all access to parameters" ON public.parameters FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all access to cases" ON public.cases FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all access to case_values" ON public.case_values FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all access to chat_messages" ON public.chat_messages FOR ALL USING (true) WITH CHECK (true);