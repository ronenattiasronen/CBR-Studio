import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase, type Parameter, type CBRModel, type Case, normalizeValue } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ChatPanel } from '@/components/ChatPanel';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ArrowLeft, ArrowRight, Plus, Trash2, Upload, Loader2, CheckCircle, XCircle } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

export default function Cases() {
  const { modelId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  
  const [model, setModel] = useState<CBRModel | null>(null);
  const [parameters, setParameters] = useState<Parameter[]>([]);
  const [cases, setCases] = useState<(Case & { values: Record<string, string> })[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // New case form
  const [newCase, setNewCase] = useState<{ values: Record<string, string>; outcome: boolean; label: string }>({
    values: {},
    outcome: true,
    label: '',
  });

  useEffect(() => {
    if (modelId) loadData();
  }, [modelId]);

  async function loadData() {
    const [modelRes, paramsRes, casesRes] = await Promise.all([
      supabase.from('cbr_models').select('*').eq('id', modelId).single(),
      supabase.from('parameters').select('*').eq('model_id', modelId).order('sort_order'),
      supabase.from('cases').select('*, case_values(*)').eq('model_id', modelId),
    ]);

    if (modelRes.error || paramsRes.error) {
      toast({ title: 'Error loading data', variant: 'destructive' });
      navigate('/');
      return;
    }

    setModel(modelRes.data as CBRModel);
    setParameters(paramsRes.data as Parameter[] || []);
    
    // Transform cases data
    const transformedCases = (casesRes.data || []).map((c: any) => ({
      ...c,
      values: c.case_values.reduce((acc: Record<string, string>, cv: any) => {
        acc[cv.parameter_id] = cv.raw_value;
        return acc;
      }, {}),
    }));
    setCases(transformedCases);
    setLoading(false);
  }

  const handleAddCase = async () => {
    // Validate all parameters have values
    const missingParams = parameters.filter(p => !newCase.values[p.id]);
    if (missingParams.length > 0) {
      toast({ title: `Missing values for: ${missingParams.map(p => p.name).join(', ')}`, variant: 'destructive' });
      return;
    }

    setSaving(true);
    try {
      // Insert case
      const { data: caseData, error: caseError } = await supabase
        .from('cases')
        .insert({
          model_id: modelId,
          label: newCase.label || null,
          outcome: newCase.outcome,
          outcome_label: newCase.outcome ? 'Positive' : 'Negative',
        })
        .select()
        .single();

      if (caseError) throw caseError;

      // Insert case values
      const caseValues = parameters.map(p => ({
        case_id: caseData.id,
        parameter_id: p.id,
        raw_value: newCase.values[p.id],
        normalized_value: normalizeValue(newCase.values[p.id], p).normalized,
      }));

      const { error: valuesError } = await supabase.from('case_values').insert(caseValues);
      if (valuesError) throw valuesError;

      // Add to local state
      setCases(prev => [...prev, { ...caseData, values: newCase.values }]);
      
      // Reset form
      setNewCase({ values: {}, outcome: true, label: '' });
      toast({ title: 'Case added successfully!' });
    } catch (error) {
      console.error('Error adding case:', error);
      toast({ title: 'Failed to add case', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCase = async (caseId: string) => {
    const { error } = await supabase.from('cases').delete().eq('id', caseId);
    if (error) {
      toast({ title: 'Failed to delete case', variant: 'destructive' });
    } else {
      setCases(prev => prev.filter(c => c.id !== caseId));
    }
  };

  const handleCSVUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setSaving(true);
    try {
      const text = await file.text();
      const lines = text.trim().split('\n');
      const headers = lines[0].split(',').map(h => h.trim().toLowerCase());

      // Find parameter columns
      const paramMap: Record<string, Parameter> = {};
      for (const param of parameters) {
        const colIndex = headers.findIndex(h => 
          h === param.name.toLowerCase() || 
          h.includes(param.name.toLowerCase())
        );
        if (colIndex !== -1) {
          paramMap[headers[colIndex]] = param;
        }
      }

      // Find outcome column
      const outcomeIndex = headers.findIndex(h => 
        ['outcome', 'result', 'decision', 'label'].includes(h)
      );

      let addedCount = 0;
      for (let i = 1; i < lines.length; i++) {
        const values = lines[i].split(',').map(v => v.trim());
        if (values.length < headers.length) continue;

        const caseValues: Record<string, string> = {};
        let hasAllValues = true;

        for (const [header, param] of Object.entries(paramMap)) {
          const idx = headers.indexOf(header);
          if (idx !== -1 && values[idx]) {
            caseValues[param.id] = values[idx];
          } else {
            hasAllValues = false;
          }
        }

        if (!hasAllValues) continue;

        // Determine outcome
        let outcome = true;
        if (outcomeIndex !== -1) {
          const outcomeVal = values[outcomeIndex].toLowerCase();
          outcome = ['true', '1', 'yes', 'approved', 'positive', 'accept'].includes(outcomeVal);
        }

        // Insert case
        const { data: caseData, error: caseError } = await supabase
          .from('cases')
          .insert({
            model_id: modelId,
            label: `Import row ${i}`,
            outcome,
            outcome_label: outcome ? 'Positive' : 'Negative',
          })
          .select()
          .single();

        if (caseError) continue;

        // Insert values
        const valuesToInsert = Object.entries(caseValues).map(([paramId, rawValue]) => {
          const param = parameters.find(p => p.id === paramId)!;
          return {
            case_id: caseData.id,
            parameter_id: paramId,
            raw_value: rawValue,
            normalized_value: normalizeValue(rawValue, param).normalized,
          };
        });

        await supabase.from('case_values').insert(valuesToInsert);
        addedCount++;
      }

      toast({ title: `Imported ${addedCount} cases from CSV` });
      loadData(); // Reload all data
    } catch (error) {
      console.error('CSV import error:', error);
      toast({ title: 'Failed to import CSV', variant: 'destructive' });
    } finally {
      setSaving(false);
      e.target.value = '';
    }
  }, [parameters, modelId]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <Button variant="ghost" size="icon" onClick={() => navigate(`/models/${modelId}/parameters`)}>
                <ArrowLeft className="h-5 w-5" />
              </Button>
              <div>
                <h1 className="text-xl font-semibold">{model?.name}</h1>
                <p className="text-xs text-muted-foreground">Case Bank • {cases.length} cases</p>
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => navigate(`/models/${modelId}/sub-profiles`)}>
                Sub-Profiles
              </Button>
              <Button onClick={() => navigate(`/models/${modelId}/weights`)}>
                Configure Weights
                <ArrowRight className="h-4 w-4 ml-2" />
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <div className="grid lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            <Tabs defaultValue="add">
              <TabsList>
                <TabsTrigger value="add">Add Case</TabsTrigger>
                <TabsTrigger value="import">Import CSV</TabsTrigger>
              </TabsList>

              <TabsContent value="add">
                <Card>
                  <CardHeader>
                    <CardTitle>Add New Case</CardTitle>
                    <CardDescription>
                      Enter the parameter values and outcome for a historical case
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      {parameters.map(param => (
                        <div key={param.id} className="space-y-2">
                          <Label>{param.name}</Label>
                          {param.data_type === 'boolean' ? (
                            <Select
                              value={newCase.values[param.id] || ''}
                              onValueChange={(v) => setNewCase(prev => ({
                                ...prev,
                                values: { ...prev.values, [param.id]: v }
                              }))}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Select..." />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="true">Yes</SelectItem>
                                <SelectItem value="false">No</SelectItem>
                              </SelectContent>
                            </Select>
                          ) : param.data_type === 'categorical' && param.possible_values ? (
                            <Select
                              value={newCase.values[param.id] || ''}
                              onValueChange={(v) => setNewCase(prev => ({
                                ...prev,
                                values: { ...prev.values, [param.id]: v }
                              }))}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Select..." />
                              </SelectTrigger>
                              <SelectContent>
                                {param.possible_values.map(v => (
                                  <SelectItem key={v} value={v}>{v}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <Input
                              type={param.data_type === 'numeric' ? 'number' : 'text'}
                              placeholder={param.min_value !== null && param.max_value !== null 
                                ? `${param.min_value} - ${param.max_value}` 
                                : 'Enter value'}
                              value={newCase.values[param.id] || ''}
                              onChange={(e) => setNewCase(prev => ({
                                ...prev,
                                values: { ...prev.values, [param.id]: e.target.value }
                              }))}
                            />
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label>Case Label (optional)</Label>
                        <Input
                          placeholder="e.g., Case #123"
                          value={newCase.label}
                          onChange={(e) => setNewCase(prev => ({ ...prev, label: e.target.value }))}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Outcome</Label>
                        <Select
                          value={newCase.outcome ? 'true' : 'false'}
                          onValueChange={(v) => setNewCase(prev => ({ ...prev, outcome: v === 'true' }))}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="true">Positive / Approved</SelectItem>
                            <SelectItem value="false">Negative / Rejected</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <Button onClick={handleAddCase} disabled={saving} className="w-full">
                      {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Plus className="h-4 w-4 mr-2" />}
                      Add Case
                    </Button>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="import">
                <Card>
                  <CardHeader>
                    <CardTitle>Import from CSV</CardTitle>
                    <CardDescription>
                      Upload a CSV file with columns matching your parameter names. Include an "outcome" column with values like "true/false" or "approved/rejected".
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="border-2 border-dashed rounded-lg p-8 text-center">
                      <Upload className="h-8 w-8 mx-auto mb-4 text-muted-foreground" />
                      <p className="text-sm text-muted-foreground mb-4">
                        Expected columns: {parameters.map(p => p.name).join(', ')}, outcome
                      </p>
                      <Input
                        type="file"
                        accept=".csv"
                        onChange={handleCSVUpload}
                        disabled={saving}
                        className="max-w-xs mx-auto"
                      />
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>

            {/* Cases Table */}
            {cases.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Case Bank</CardTitle>
                  <CardDescription>{cases.length} historical cases</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-12">Outcome</TableHead>
                          {parameters.map(p => (
                            <TableHead key={p.id}>{p.name}</TableHead>
                          ))}
                          <TableHead className="w-12"></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {cases.slice(0, 20).map(c => (
                          <TableRow key={c.id}>
                            <TableCell>
                              {c.outcome ? (
                                <CheckCircle className="h-5 w-5 text-success" />
                              ) : (
                                <XCircle className="h-5 w-5 text-destructive" />
                              )}
                            </TableCell>
                            {parameters.map(p => (
                              <TableCell key={p.id} className="font-mono text-sm">
                                {c.values[p.id] || '-'}
                              </TableCell>
                            ))}
                            <TableCell>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-destructive"
                                onClick={() => handleDeleteCase(c.id)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  {cases.length > 20 && (
                    <p className="text-sm text-muted-foreground text-center mt-4">
                      Showing 20 of {cases.length} cases
                    </p>
                  )}
                </CardContent>
              </Card>
            )}
          </div>

          <div className="lg:sticky lg:top-24 h-[calc(100vh-8rem)]">
            <ChatPanel
              modelId={modelId}
              context="case_import"
              className="h-full"
              onDataChanged={loadData}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
