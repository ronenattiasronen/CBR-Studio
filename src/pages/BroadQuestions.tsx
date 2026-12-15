import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { ChatPanel } from '@/components/ChatPanel';
import { ArrowLeft, ArrowRight, Plus, Trash2, Loader2, MessageCircleQuestion, Link as LinkIcon } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import type { BroadQuestion, QuestionParameterMapping, Parameter } from '@/lib/supabase';

export default function BroadQuestions() {
  const { modelId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  
  const [modelName, setModelName] = useState('');
  const [questions, setQuestions] = useState<(BroadQuestion & { mappings: QuestionParameterMapping[] })[]>([]);
  const [parameters, setParameters] = useState<Parameter[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // New question form
  const [newQuestion, setNewQuestion] = useState({
    question_text: '',
    weight: 1,
    selectedParams: [] as string[],
  });

  useEffect(() => {
    if (modelId) loadData();
  }, [modelId]);

  async function loadData() {
    const [modelRes, questionsRes, paramsRes, mappingsRes] = await Promise.all([
      supabase.from('cbr_models').select('name').eq('id', modelId).single(),
      supabase.from('broad_questions').select('*').eq('model_id', modelId).order('sort_order'),
      supabase.from('parameters').select('*').eq('model_id', modelId).order('sort_order'),
      supabase.from('question_parameter_mappings').select('*'),
    ]);

    if (modelRes.error) {
      toast({ title: 'Model not found', variant: 'destructive' });
      navigate('/');
      return;
    }

    setModelName(modelRes.data.name);
    setParameters(paramsRes.data || []);
    
    // Attach mappings to questions
    const questionsWithMappings = (questionsRes.data || []).map(q => ({
      ...q,
      mappings: (mappingsRes.data || []).filter(m => m.question_id === q.id),
    }));
    setQuestions(questionsWithMappings);
    setLoading(false);
  }

  const handleAddQuestion = async () => {
    if (!newQuestion.question_text.trim()) {
      toast({ title: 'Question text is required', variant: 'destructive' });
      return;
    }

    setSaving(true);
    try {
      // Insert question
      const { data: questionData, error: questionError } = await supabase
        .from('broad_questions')
        .insert({
          model_id: modelId,
          question_text: newQuestion.question_text,
          weight: newQuestion.weight,
          sort_order: questions.length,
        })
        .select()
        .single();

      if (questionError) throw questionError;

      // Insert mappings
      if (newQuestion.selectedParams.length > 0) {
        const mappings = newQuestion.selectedParams.map(paramId => ({
          question_id: questionData.id,
          parameter_id: paramId,
        }));
        const { error: mappingError } = await supabase
          .from('question_parameter_mappings')
          .insert(mappings);
        if (mappingError) throw mappingError;
      }

      // Add to local state
      setQuestions(prev => [...prev, { 
        ...questionData, 
        mappings: newQuestion.selectedParams.map(paramId => ({
          id: '',
          question_id: questionData.id,
          parameter_id: paramId,
        })) 
      }]);
      
      // Reset form
      setNewQuestion({ question_text: '', weight: 1, selectedParams: [] });
      toast({ title: 'Question added successfully!' });
    } catch (error) {
      console.error('Error adding question:', error);
      toast({ title: 'Failed to add question', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    const { error } = await supabase.from('broad_questions').delete().eq('id', questionId);
    if (error) {
      toast({ title: 'Failed to delete question', variant: 'destructive' });
    } else {
      setQuestions(prev => prev.filter(q => q.id !== questionId));
    }
  };

  const toggleParamSelection = (paramId: string) => {
    setNewQuestion(prev => ({
      ...prev,
      selectedParams: prev.selectedParams.includes(paramId)
        ? prev.selectedParams.filter(id => id !== paramId)
        : [...prev.selectedParams, paramId],
    }));
  };

  const getParamName = (paramId: string) => {
    return parameters.find(p => p.id === paramId)?.name || 'Unknown';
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
              <Button variant="ghost" size="icon" onClick={() => navigate(`/models/${modelId}/parameters`)}>
                <ArrowLeft className="h-5 w-5" />
              </Button>
              <div>
                <h1 className="text-xl font-semibold">{modelName}</h1>
                <p className="text-xs text-muted-foreground">Broad Questions • {questions.length} questions</p>
              </div>
            </div>
            <Button onClick={() => navigate(`/models/${modelId}/cases`)}>
              Continue to Cases
              <ArrowRight className="h-4 w-4 ml-2" />
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <div className="grid lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            {/* Add New Question */}
            <Card>
              <CardHeader>
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg gradient-primary flex items-center justify-center">
                    <MessageCircleQuestion className="h-5 w-5 text-primary-foreground" />
                  </div>
                  <div>
                    <CardTitle>Add Broad Question</CardTitle>
                    <CardDescription>
                      Create customer-facing questions that map to underlying parameters
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>Question Text</Label>
                  <Input
                    placeholder="e.g., What is your annual revenue and how has it grown over the past 3 years?"
                    value={newQuestion.question_text}
                    onChange={(e) => setNewQuestion(prev => ({ ...prev, question_text: e.target.value }))}
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Weight</Label>
                    <Input
                      type="number"
                      min={0}
                      max={1}
                      step={0.1}
                      value={newQuestion.weight}
                      onChange={(e) => setNewQuestion(prev => ({ ...prev, weight: parseFloat(e.target.value) || 0 }))}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Maps to Parameters</Label>
                  <div className="flex flex-wrap gap-2">
                    {parameters.map(param => (
                      <Badge
                        key={param.id}
                        variant={newQuestion.selectedParams.includes(param.id) ? 'default' : 'outline'}
                        className="cursor-pointer"
                        onClick={() => toggleParamSelection(param.id)}
                      >
                        <LinkIcon className="h-3 w-3 mr-1" />
                        {param.name}
                      </Badge>
                    ))}
                  </div>
                  {parameters.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                      No parameters defined yet. Add parameters first.
                    </p>
                  )}
                </div>

                <Button onClick={handleAddQuestion} disabled={saving} className="w-full">
                  {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Plus className="h-4 w-4 mr-2" />}
                  Add Question
                </Button>
              </CardContent>
            </Card>

            {/* Questions Table */}
            {questions.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Questions</CardTitle>
                  <CardDescription>{questions.length} broad questions defined</CardDescription>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-12">#</TableHead>
                        <TableHead>Question</TableHead>
                        <TableHead className="w-20">Weight</TableHead>
                        <TableHead>Mapped Parameters</TableHead>
                        <TableHead className="w-12"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {questions.map((q, idx) => (
                        <TableRow key={q.id}>
                          <TableCell className="font-mono text-muted-foreground">{idx + 1}</TableCell>
                          <TableCell>{q.question_text}</TableCell>
                          <TableCell className="font-mono">{q.weight?.toFixed(2)}</TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {q.mappings.map(m => (
                                <Badge key={m.parameter_id} variant="secondary" className="text-xs">
                                  {getParamName(m.parameter_id)}
                                </Badge>
                              ))}
                              {q.mappings.length === 0 && (
                                <span className="text-xs text-muted-foreground">No mappings</span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-destructive"
                              onClick={() => handleDeleteQuestion(q.id)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            )}
          </div>

          <div className="lg:sticky lg:top-24 h-[calc(100vh-8rem)]">
            <ChatPanel
              modelId={modelId}
              context="broad_questions"
              className="h-full"
              onDataChanged={loadData}
            />
          </div>
        </div>
      </main>
    </div>
  );
}