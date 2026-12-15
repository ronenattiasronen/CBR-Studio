import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase, type Parameter, type CBRModel } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ChatPanel } from '@/components/ChatPanel';
import { ArrowLeft, ArrowRight, Plus, Trash2, GripVertical, Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface NewParameter {
  name: string;
  description: string;
  data_type: 'numeric' | 'categorical' | 'boolean';
  min_value: string;
  max_value: string;
  possible_values: string;
}

const defaultParam: NewParameter = {
  name: '',
  description: '',
  data_type: 'numeric',
  min_value: '',
  max_value: '',
  possible_values: '',
};

export default function Parameters() {
  const { modelId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  
  const [model, setModel] = useState<CBRModel | null>(null);
  const [parameters, setParameters] = useState<Parameter[]>([]);
  const [newParams, setNewParams] = useState<NewParameter[]>([{ ...defaultParam }]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (modelId) loadData();
  }, [modelId]);

  async function loadData() {
    const [modelRes, paramsRes] = await Promise.all([
      supabase.from('cbr_models').select('*').eq('id', modelId).single(),
      supabase.from('parameters').select('*').eq('model_id', modelId).order('sort_order'),
    ]);

    if (modelRes.error) {
      toast({ title: 'Model not found', variant: 'destructive' });
      navigate('/');
      return;
    }

    setModel(modelRes.data as CBRModel);
    setParameters(paramsRes.data as Parameter[] || []);
    setLoading(false);
  }

  const updateNewParam = (index: number, field: keyof NewParameter, value: string) => {
    setNewParams(prev => prev.map((p, i) => 
      i === index ? { ...p, [field]: value } : p
    ));
  };

  const addNewParam = () => {
    setNewParams(prev => [...prev, { ...defaultParam }]);
  };

  const removeNewParam = (index: number) => {
    setNewParams(prev => prev.filter((_, i) => i !== index));
  };

  const handleSave = async () => {
    const validParams = newParams.filter(p => p.name.trim());
    if (validParams.length === 0 && parameters.length === 0) {
      toast({ title: 'Add at least one parameter', variant: 'destructive' });
      return;
    }

    setSaving(true);
    try {
      const toInsert = validParams.map((p, i) => ({
        model_id: modelId,
        name: p.name,
        description: p.description || null,
        data_type: p.data_type,
        min_value: p.data_type === 'numeric' && p.min_value ? parseFloat(p.min_value) : null,
        max_value: p.data_type === 'numeric' && p.max_value ? parseFloat(p.max_value) : null,
        possible_values: p.data_type === 'categorical' && p.possible_values 
          ? p.possible_values.split(',').map(v => v.trim()).filter(Boolean)
          : null,
        sort_order: parameters.length + i,
      }));

      if (toInsert.length > 0) {
        const { error } = await supabase.from('parameters').insert(toInsert);
        if (error) throw error;
      }

      toast({ title: 'Parameters saved!' });
      navigate(`/models/${modelId}/cases`);
    } catch (error) {
      console.error('Error saving parameters:', error);
      toast({ title: 'Failed to save parameters', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const deleteParameter = async (id: string) => {
    const { error } = await supabase.from('parameters').delete().eq('id', id);
    if (error) {
      toast({ title: 'Failed to delete parameter', variant: 'destructive' });
    } else {
      setParameters(prev => prev.filter(p => p.id !== id));
    }
  };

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
              <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
                <ArrowLeft className="h-5 w-5" />
              </Button>
              <div>
                <h1 className="text-xl font-semibold">{model?.name}</h1>
                <p className="text-xs text-muted-foreground">Define Parameters</p>
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => navigate(`/models/${modelId}/broad-questions`)}>
                Broad Questions
              </Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                Continue to Cases
                <ArrowRight className="h-4 w-4 ml-2" />
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <div className="grid lg:grid-cols-2 gap-8 max-w-6xl mx-auto">
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Parameters</CardTitle>
                <CardDescription>
                  Define the factors that influence your decisions. Each parameter will be normalized to a 0-1 scale for comparison.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Existing Parameters */}
                {parameters.map((param) => (
                  <div key={param.id} className="p-4 bg-muted/50 rounded-lg border">
                    <div className="flex items-start gap-3">
                      <GripVertical className="h-5 w-5 text-muted-foreground mt-1" />
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <h4 className="font-medium">{param.name}</h4>
                          <div className="flex items-center gap-2">
                            <span className="text-xs bg-secondary px-2 py-0.5 rounded">
                              {param.data_type}
                            </span>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-destructive"
                              onClick={() => deleteParameter(param.id)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                        {param.description && (
                          <p className="text-sm text-muted-foreground mt-1">{param.description}</p>
                        )}
                        <p className="text-xs text-muted-foreground mt-2">
                          {param.data_type === 'numeric' && param.min_value !== null && param.max_value !== null
                            ? `Range: ${param.min_value} - ${param.max_value}`
                            : param.data_type === 'categorical' && param.possible_values
                            ? `Values: ${param.possible_values.join(', ')}`
                            : param.data_type === 'boolean'
                            ? 'Yes/No'
                            : ''}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}

                {/* New Parameters */}
                {newParams.map((param, index) => (
                  <div key={index} className="p-4 border rounded-lg space-y-4 animate-fade-in">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-medium text-muted-foreground">
                        New Parameter {parameters.length + index + 1}
                      </h4>
                      {newParams.length > 1 && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive"
                          onClick={() => removeNewParam(index)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>

                    <div className="grid gap-4">
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label>Name *</Label>
                          <Input
                            placeholder="e.g., Credit Score"
                            value={param.name}
                            onChange={(e) => updateNewParam(index, 'name', e.target.value)}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>Type</Label>
                          <Select
                            value={param.data_type}
                            onValueChange={(v) => updateNewParam(index, 'data_type', v)}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="numeric">Numeric</SelectItem>
                              <SelectItem value="categorical">Categorical</SelectItem>
                              <SelectItem value="boolean">Boolean</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <Label>Description</Label>
                        <Textarea
                          placeholder="What does this parameter measure?"
                          value={param.description}
                          onChange={(e) => updateNewParam(index, 'description', e.target.value)}
                          rows={2}
                        />
                      </div>

                      {param.data_type === 'numeric' && (
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label>Min Value</Label>
                            <Input
                              type="number"
                              placeholder="0"
                              value={param.min_value}
                              onChange={(e) => updateNewParam(index, 'min_value', e.target.value)}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label>Max Value</Label>
                            <Input
                              type="number"
                              placeholder="100"
                              value={param.max_value}
                              onChange={(e) => updateNewParam(index, 'max_value', e.target.value)}
                            />
                          </div>
                        </div>
                      )}

                      {param.data_type === 'categorical' && (
                        <div className="space-y-2">
                          <Label>Possible Values (comma-separated)</Label>
                          <Input
                            placeholder="e.g., Low, Medium, High"
                            value={param.possible_values}
                            onChange={(e) => updateNewParam(index, 'possible_values', e.target.value)}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                <Button variant="outline" className="w-full" onClick={addNewParam}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add Parameter
                </Button>
              </CardContent>
            </Card>
          </div>

          <div className="lg:sticky lg:top-24 h-[calc(100vh-8rem)]">
            <ChatPanel
              modelId={modelId}
              context="parameter_setup"
              className="h-full"
              onDataChanged={loadData}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
