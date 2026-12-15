-- Add assets table for domain-agnostic products/solutions
CREATE TABLE public.assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_id UUID NOT NULL REFERENCES public.cbr_models(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  external_id TEXT,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Add asset_values table for dynamic attribute values per asset
CREATE TABLE public.asset_values (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES public.assets(id) ON DELETE CASCADE,
  parameter_id UUID NOT NULL REFERENCES public.parameters(id) ON DELETE CASCADE,
  raw_value TEXT NOT NULL,
  normalized_value NUMERIC NOT NULL,
  UNIQUE(asset_id, parameter_id)
);

-- Modify sub_profiles to support dynamic blending
ALTER TABLE public.sub_profiles 
  ADD COLUMN is_dynamic BOOLEAN DEFAULT FALSE,
  ADD COLUMN blend_weights JSONB,
  ADD COLUMN source_user_input JSONB;

-- Enable Row Level Security on new tables
ALTER TABLE public.assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asset_values ENABLE ROW LEVEL SECURITY;

-- Create RLS policies for assets
CREATE POLICY "Allow all access to assets" 
  ON public.assets 
  FOR ALL 
  USING (true) 
  WITH CHECK (true);

-- Create RLS policies for asset_values
CREATE POLICY "Allow all access to asset_values" 
  ON public.asset_values 
  FOR ALL 
  USING (true) 
  WITH CHECK (true);

-- Create indexes for performance
CREATE INDEX idx_assets_model_id ON public.assets(model_id);
CREATE INDEX idx_asset_values_asset_id ON public.asset_values(asset_id);
CREATE INDEX idx_asset_values_parameter_id ON public.asset_values(parameter_id);
CREATE INDEX idx_sub_profiles_is_dynamic ON public.sub_profiles(is_dynamic);