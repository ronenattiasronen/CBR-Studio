import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, Download, Settings, Users, Scale, Target, HelpCircle, Layers } from 'lucide-react';

function escapeCSV(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export default function ModelSettings() {
  const { modelId } = useParams<{ modelId: string }>();

  const { data: model, isLoading: modelLoading } = useQuery({
    queryKey: ['model', modelId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('cbr_models')
        .select('*')
        .eq('id', modelId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!modelId,
  });

  const { data: parameters } = useQuery({
    queryKey: ['parameters', modelId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('parameters')
        .select('*')
        .eq('model_id', modelId!)
        .order('sort_order');
      if (error) throw error;
      return data;
    },
    enabled: !!modelId,
  });

  const { data: cases } = useQuery({
    queryKey: ['cases-with-values', modelId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('cases')
        .select('*, case_values(*)')
        .eq('model_id', modelId!);
      if (error) throw error;
      return data;
    },
    enabled: !!modelId,
  });

  const { data: broadQuestions } = useQuery({
    queryKey: ['broad-questions', modelId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('broad_questions')
        .select('*')
        .eq('model_id', modelId!)
        .order('sort_order');
      if (error) throw error;
      return data;
    },
    enabled: !!modelId,
  });

  const handleDownloadCSV = () => {
    if (!model || !parameters || !cases || !broadQuestions) return;

    const lines: string[] = [];

    // Table 1: Broad Questions + Weights
    lines.push('TABLE 1: Broad Questions');
    lines.push(broadQuestions.map((q) => escapeCSV(q.question_text)).join(','));
    lines.push(broadQuestions.map((q) => `${((q.weight ?? 0) * 100).toFixed(1)}%`).join(','));

    // Blank separator
    lines.push('');

    // Table 2: Customer Profiles (Cases × Parameters)
    lines.push('TABLE 2: Customer Profiles (Normalized Values)');
    const headers = ['Profile', 'Outcome', ...parameters.map((p) => p.name)];
    lines.push(headers.map(escapeCSV).join(','));

    cases.forEach((caseRow) => {
      const row = [
        escapeCSV(caseRow.label || 'Unnamed'),
        caseRow.outcome ? 'true' : 'false',
        ...parameters.map((param) => {
          const cv = caseRow.case_values?.find((v) => v.parameter_id === param.id);
          return cv ? cv.normalized_value.toFixed(3) : '';
        }),
      ];
      lines.push(row.join(','));
    });

    const csv = lines.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${model.name.replace(/[^a-zA-Z0-9]/g, '_')}_tables.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (modelLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-muted-foreground">Loading model...</p>
      </div>
    );
  }

  if (!model) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-muted-foreground">Model not found</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto py-8 px-4 max-w-4xl">
        <div className="mb-6">
          <Link to="/" className="inline-flex items-center text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Dashboard
          </Link>
        </div>

        <div className="flex items-start justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold text-foreground">{model.name}</h1>
            {model.domain && (
              <p className="text-muted-foreground mt-1">Domain: {model.domain}</p>
            )}
            {model.description && (
              <p className="text-muted-foreground mt-2">{model.description}</p>
            )}
          </div>
          <Button variant="outline" onClick={handleDownloadCSV} disabled={!parameters?.length || !cases?.length || !broadQuestions?.length}>
            <Download className="h-4 w-4 mr-2" />
            Download CSV
          </Button>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings className="h-5 w-5" />
                Parameters
              </CardTitle>
              <CardDescription>
                {parameters?.length ?? 0} parameters defined
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="secondary" className="w-full">
                <Link to={`/models/${modelId}/parameters`}>Edit Parameters</Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5" />
                Cases
              </CardTitle>
              <CardDescription>
                {cases?.length ?? 0} cases in the case base
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="secondary" className="w-full">
                <Link to={`/models/${modelId}/cases`}>Edit Cases</Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Scale className="h-5 w-5" />
                Weights
              </CardTitle>
              <CardDescription>
                Configure parameter importance
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="secondary" className="w-full">
                <Link to={`/models/${modelId}/weights`}>Edit Weights</Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <HelpCircle className="h-5 w-5" />
                Broad Questions
              </CardTitle>
              <CardDescription>
                Define high-level questions and their weights
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="secondary" className="w-full">
                <Link to={`/models/${modelId}/broad-questions`}>Edit Questions</Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Layers className="h-5 w-5" />
                Sub-Profiles
              </CardTitle>
              <CardDescription>
                Group cases into sub-profiles
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="secondary" className="w-full">
                <Link to={`/models/${modelId}/sub-profiles`}>Manage Sub-Profiles</Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Target className="h-5 w-5" />
                Predict
              </CardTitle>
              <CardDescription>
                Run predictions with this model
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="secondary" className="w-full">
                <Link to={`/models/${modelId}/predict`}>Make Predictions</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
