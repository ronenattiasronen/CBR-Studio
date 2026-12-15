import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase, type BroadQuestion, type CBRModel, type Parameter, type QuestionParameterMapping } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ChatPanel } from '@/components/ChatPanel';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, ArrowRight, Loader2, Sparkles, Scale, Info } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface QuestionWithMappings extends BroadQuestion {
  mappings: QuestionParameterMapping[];
}

export default function Weights() {
  const { modelId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  
  const [model, setModel] = useState<CBRModel | null>(null);
  const [questions, setQuestions] = useState<QuestionWithMappings[]>([]);
  const [parameters, setParameters] = useState<Parameter[]>([]);
  const [questionWeights, setQuestionWeights] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [caseCount, setCaseCount] = useState(0);

  useEffect(() => {
    if (modelId) loadData();
  }, [modelId]);

  async function loadData() {
    const [modelRes, questionsRes, paramsRes, casesRes, mappingsRes] = await Promise.all([
      supabase.from('cbr_models').select('*').eq('id', modelId).single(),
      supabase.from('broad_questions').select('*').eq('model_id', modelId).order('sort_order'),
      supabase.from('parameters').select('*').eq('model_id', modelId).order('sort_order'),
      supabase.from('cases').select('id').eq('model_id', modelId),
      supabase.from('question_parameter_mappings').select('*'),
    ]);

    if (modelRes.error) {
      toast({ title: 'Model not found', variant: 'destructive' });
      navigate('/');
      return;
    }

    setModel(modelRes.data as CBRModel);
    const params = paramsRes.data as Parameter[] || [];
    setParameters(params);
    setCaseCount(casesRes.data?.length || 0);

    // Attach mappings to questions
    const questionsWithMappings = (questionsRes.data || []).map(q => ({
      ...q,
      mappings: (mappingsRes.data || []).filter(m => m.question_id === q.id),
    })) as QuestionWithMappings[];
    setQuestions(questionsWithMappings);

    // Initialize weights from questions
    const initialWeights: Record<string, number> = {};
    for (const q of questionsWithMappings) {
      initialWeights[q.id] = (q.weight ?? 1) * 10; // Scale to 1-10 for UI
    }
    setQuestionWeights(initialWeights);
    setLoading(false);
  }

  const handleSaveWeights = async () => {
    setSaving(true);
    try {
      // Normalize weights to sum to 1.0
      const totalWeight = Object.values(questionWeights).reduce((a, b) => a + b, 0);
      
      for (const question of questions) {
        const uiWeight = questionWeights[question.id] || 1;
        const normalizedWeight = totalWeight > 0 ? uiWeight / totalWeight : 1 / questions.length;
        
        await supabase
          .from('broad_questions')
          .update({ weight: normalizedWeight })
          .eq('id', question.id);
      }

      await supabase
        .from('cbr_models')
        .update({ weight_method: 'expert' })
        .eq('id', modelId);

      toast({ title: 'Weights saved successfully!' });
      navigate(`/models/${modelId}/predict`);
    } catch (error) {
      console.error('Error saving weights:', error);
      toast({ title: 'Failed to save weights', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const getParamName = (paramId: string) => {
    return parameters.find(p => p.id === paramId)?.name || 'Unknown';
  };

  const getTotalWeight = () => {
    return Object.values(questionWeights).reduce((a, b) => a + b, 0);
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
              <Button variant="ghost" size="icon" onClick={() => navigate(`/models/${modelId}/cases`)}>
                <ArrowLeft className="h-5 w-5" />
              </Button>
              <div>
                <h1 className="text-xl font-semibold">{model?.name}</h1>
                <p className="text-xs text-muted-foreground">Configure Weights</p>
              </div>
            </div>
            <Button onClick={() => navigate(`/models/${modelId}/predict`)}>
              Start Predicting
              <ArrowRight className="h-4 w-4 ml-2" />
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <div className="grid lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            <Tabs defaultValue="expert">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="expert" className="flex items-center gap-2">
                  <Scale className="h-4 w-4" />
                  Question Weights
                </TabsTrigger>
                <TabsTrigger value="ml" className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4" />
                  ML Learning
                </TabsTrigger>
              </TabsList>

              <TabsContent value="expert">
                <Card>
                  <CardHeader>
                    <CardTitle>Set Question Weights</CardTitle>
                    <CardDescription>
                      Assign importance weights to each broad question. Weights are normalized when saved.
                      Parameters under each question share its weight equally.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    {questions.length === 0 ? (
                      <div className="text-center py-8 text-muted-foreground">
                        <Info className="h-8 w-8 mx-auto mb-2 opacity-50" />
                        <p>No broad questions defined yet.</p>
                        <p className="text-sm">Add questions in the Broad Questions section first.</p>
                        <Button 
                          variant="link" 
                          onClick={() => navigate(`/models/${modelId}/broad-questions`)}
                          className="mt-2"
                        >
                          Go to Broad Questions
                        </Button>
                      </div>
                    ) : (
                      <>
                        {questions.map(question => (
                          <div key={question.id} className="space-y-3 p-4 border rounded-lg">
                            <div className="flex items-start justify-between gap-4">
                              <div className="flex-1">
                                <p className="font-medium text-sm">{question.question_text}</p>
                                <div className="flex flex-wrap gap-1 mt-2">
                                  {question.mappings.map(m => (
                                    <Badge key={m.parameter_id} variant="secondary" className="text-xs">
                                      {getParamName(m.parameter_id)}
                                    </Badge>
                                  ))}
                                  {question.mappings.length === 0 && (
                                    <span className="text-xs text-muted-foreground">No mapped parameters</span>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-mono bg-primary/10 px-2 py-0.5 rounded min-w-[3rem] text-center">
                                  {questionWeights[question.id]?.toFixed(1) || '1.0'}
                                </span>
                              </div>
                            </div>
                            <Slider
                              value={[questionWeights[question.id] || 1]}
                              onValueChange={([v]) => setQuestionWeights(prev => ({ ...prev, [question.id]: v }))}
                              min={0.5}
                              max={10}
                              step={0.5}
                              className="w-full"
                            />
                          </div>
                        ))}

                        <div className="pt-4 border-t">
                          <div className="flex items-center justify-between text-sm mb-4">
                            <span className="text-muted-foreground">Total weight (will be normalized to 1.0)</span>
                            <span className="font-mono font-medium">{getTotalWeight().toFixed(1)}</span>
                          </div>
                          <Button onClick={handleSaveWeights} disabled={saving} className="w-full">
                            {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                            Save & Continue
                          </Button>
                        </div>
                      </>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="ml">
                <Card>
                  <CardHeader>
                    <CardTitle>Learn Weights from Data</CardTitle>
                    <CardDescription>
                      ML training at the question level is coming soon.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="p-4 bg-muted/50 rounded-lg">
                      <h4 className="font-medium mb-2">Architecture Update</h4>
                      <p className="text-sm text-muted-foreground mb-4">
                        Weights now belong to broad questions, not individual parameters. 
                        This provides better alignment with how users think about importance 
                        and enables more accurate sub-profile recognition.
                      </p>
                      <ul className="text-sm text-muted-foreground space-y-1">
                        <li>• Questions: {questions.length}</li>
                        <li>• Parameters: {parameters.length}</li>
                        <li>• Cases available: {caseCount}</li>
                        <li>• ML training requires: 10+ cases</li>
                      </ul>
                    </div>

                    <div className="p-4 bg-primary/5 border border-primary/20 rounded-lg">
                      <div className="flex items-center gap-2 mb-2">
                        <Info className="h-5 w-5 text-primary" />
                        <h4 className="font-medium text-primary">Coming Soon</h4>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        Question-level ML training is being developed. For now, please use 
                        expert weights by adjusting the sliders in the "Question Weights" tab.
                      </p>
                    </div>

                    <Button 
                      onClick={() => navigate(`/models/${modelId}/predict`)} 
                      variant="outline"
                      className="w-full"
                    >
                      Continue to Predictions
                      <ArrowRight className="h-4 w-4 ml-2" />
                    </Button>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </div>

          <div className="lg:sticky lg:top-24 h-[calc(100vh-8rem)]">
            <ChatPanel
              modelId={modelId}
              context="weight_config"
              className="h-full"
              onDataChanged={loadData}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
