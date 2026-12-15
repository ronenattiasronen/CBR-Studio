import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase, type Parameter, type CBRModel } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ChatPanel } from '@/components/ChatPanel';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, Loader2, CheckCircle, XCircle, Target, Percent, Database, Layers, Package, Sparkles, Save } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

interface BaseMatch {
  caseId: string;
  label: string | null;
  outcome: boolean;
  outcomeLabel: string | null;
  similarity: number;
}

interface SubMatch {
  subProfileId: string;
  code: string;
  label: string;
  similarity: number;
  isDynamic: boolean;
  blendWeights: Record<string, number> | null;
}

interface AssetMatch {
  assetId: string;
  name: string;
  description: string | null;
  externalId: string | null;
  metadata: Record<string, any>;
  similarity: number;
}

interface VectorData {
  vUser: number[];
  vLogic: number[];
  parameterOrder: Array<{ id: string; name: string }>;
  weights: number[];
}

interface DynamicProfile {
  name: string;
  blendWeights: Record<string, number>;
  sourceProfiles: string[];
}

interface PredictionResult {
  prediction: boolean;
  confidence: number;
  votedPrediction: boolean;
  voteConfidence: number;
  vectors: VectorData;
  dynamicProfile: DynamicProfile;
  topMatches: BaseMatch[];
  baseProfileMatches: BaseMatch[];
  subProfileMatches: SubMatch[];
  assetMatches: AssetMatch[];
  totalCases: number;
  totalSubProfiles: number;
  totalAssets: number;
}

export default function Predict() {
  const { modelId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  
  const [model, setModel] = useState<CBRModel | null>(null);
  const [parameters, setParameters] = useState<Parameter[]>([]);
  const [inputValues, setInputValues] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [predicting, setPredicting] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [result, setResult] = useState<PredictionResult | null>(null);
  const [hasAssets, setHasAssets] = useState(false);

  useEffect(() => {
    if (modelId) loadData();
  }, [modelId]);

  async function loadData() {
    const [modelRes, paramsRes, assetsRes] = await Promise.all([
      supabase.from('cbr_models').select('*').eq('id', modelId).single(),
      supabase.from('parameters').select('*').eq('model_id', modelId).order('sort_order'),
      supabase.from('solutions').select('id').eq('model_id', modelId).limit(1),
    ]);

    if (modelRes.error) {
      toast({ title: 'Model not found', variant: 'destructive' });
      navigate('/');
      return;
    }

    setModel(modelRes.data as CBRModel);
    setParameters(paramsRes.data as Parameter[] || []);
    setHasAssets((assetsRes.data?.length || 0) > 0);
    setLoading(false);
  }

  const handlePredict = async () => {
    const missingParams = parameters.filter(p => !inputValues[p.id]);
    if (missingParams.length > 0) {
      toast({ 
        title: 'Missing values', 
        description: missingParams.map(p => p.name).join(', '),
        variant: 'destructive' 
      });
      return;
    }

    setPredicting(true);
    setResult(null);

    try {
      const { data, error } = await supabase.functions.invoke('cbr-predict', {
        body: { 
          modelId, 
          inputValues,
          includeAssets: hasAssets,
          blendTopN: 3,
        }
      });

      if (error) throw error;
      setResult(data);
    } catch (error) {
      console.error('Prediction error:', error);
      toast({ title: 'Prediction failed', variant: 'destructive' });
    } finally {
      setPredicting(false);
    }
  };

  const handleSaveDynamicProfile = async () => {
    if (!result) return;
    
    setSavingProfile(true);
    try {
      const { data, error } = await supabase.functions.invoke('dynamic-subprofile', {
        body: {
          modelId,
          inputValues,
          blendTopN: 3,
          saveToDatabase: true,
        }
      });

      if (error) throw error;
      toast({ 
        title: 'Dynamic profile saved!',
        description: `Created: ${data.profile.label}`,
      });
    } catch (error) {
      console.error('Save profile error:', error);
      toast({ title: 'Failed to save profile', variant: 'destructive' });
    } finally {
      setSavingProfile(false);
    }
  };

  const resetPrediction = () => {
    setInputValues({});
    setResult(null);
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
                <p className="text-xs text-muted-foreground">
                  {model?.weight_method === 'ml_learned' ? 'ML Trained Weights' : 'Expert Weights'} • Cosine Similarity
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              {hasAssets && (
                <Button variant="outline" onClick={() => navigate(`/models/${modelId}/assets`)}>
                  <Package className="h-4 w-4 mr-2" />
                  Assets
                </Button>
              )}
              <Button variant="outline" onClick={() => navigate(`/models/${modelId}/cases`)}>
                <Database className="h-4 w-4 mr-2" />
                Cases
              </Button>
              <Button variant="outline" onClick={() => navigate(`/models/${modelId}/weights`)}>
                Weights
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <div className="grid lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            {/* Input Form */}
            <Card>
              <CardHeader>
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg gradient-primary flex items-center justify-center">
                    <Target className="h-5 w-5 text-primary-foreground" />
                  </div>
                  <div>
                    <CardTitle>3-Vector Prediction</CardTitle>
                    <CardDescription>
                      {model?.outcome_description || 'V_user → V_logic → Match profiles & assets'}
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  {parameters.map(param => (
                    <div key={param.id} className="space-y-2">
                      <Label>{param.name}</Label>
                      {param.data_type === 'boolean' ? (
                        <Select
                          value={inputValues[param.id] || ''}
                          onValueChange={(v) => setInputValues(prev => ({ ...prev, [param.id]: v }))}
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
                          value={inputValues[param.id] || ''}
                          onValueChange={(v) => setInputValues(prev => ({ ...prev, [param.id]: v }))}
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
                          value={inputValues[param.id] || ''}
                          onChange={(e) => setInputValues(prev => ({ ...prev, [param.id]: e.target.value }))}
                        />
                      )}
                      {param.description && (
                        <p className="text-xs text-muted-foreground">{param.description}</p>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex gap-3 pt-4">
                  <Button 
                    onClick={handlePredict} 
                    disabled={predicting} 
                    className="flex-1"
                  >
                    {predicting ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        Analyzing...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4 mr-2" />
                        Generate V_logic & Predict
                      </>
                    )}
                  </Button>
                  {result && (
                    <Button variant="outline" onClick={resetPrediction}>
                      Reset
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Results */}
            {result && (
              <div className="space-y-4 animate-slide-up">
                {/* Dynamic Profile Card */}
                <Card className="border-primary/30 bg-primary/5">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <Sparkles className="h-5 w-5 text-primary" />
                        <div>
                          <CardTitle className="text-lg">{result.dynamicProfile.name}</CardTitle>
                          <CardDescription>Dynamic V_logic blend</CardDescription>
                        </div>
                      </div>
                      <Button 
                        variant="outline" 
                        size="sm"
                        onClick={handleSaveDynamicProfile}
                        disabled={savingProfile}
                      >
                        {savingProfile ? (
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : (
                          <Save className="h-4 w-4 mr-2" />
                        )}
                        Save as Sub-Profile
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-wrap gap-2 mb-4">
                      {Object.entries(result.dynamicProfile.blendWeights).map(([caseId, weight]) => {
                        const match = result.baseProfileMatches.find(m => m.caseId === caseId);
                        return (
                          <Badge key={caseId} variant="secondary">
                            {match?.label || caseId.slice(0, 8)}: {(weight * 100).toFixed(0)}%
                          </Badge>
                        );
                      })}
                    </div>
                    
                    {/* Vector visualization */}
                    <div className="grid gap-2">
                      <Label className="text-xs text-muted-foreground">V_logic Vector (first 6 params)</Label>
                      <div className="flex gap-1">
                        {result.vectors.vLogic.slice(0, 6).map((val, idx) => (
                          <Tooltip key={idx}>
                            <TooltipTrigger asChild>
                              <div className="flex-1">
                                <div 
                                  className="h-8 bg-primary/20 rounded-sm relative overflow-hidden"
                                >
                                  <div 
                                    className="absolute bottom-0 left-0 right-0 bg-primary transition-all"
                                    style={{ height: `${val * 100}%` }}
                                  />
                                </div>
                                <p className="text-[10px] text-center text-muted-foreground mt-1 truncate">
                                  {result.vectors.parameterOrder[idx]?.name.slice(0, 6)}
                                </p>
                              </div>
                            </TooltipTrigger>
                            <TooltipContent>
                              <p>{result.vectors.parameterOrder[idx]?.name}: {val.toFixed(3)}</p>
                            </TooltipContent>
                          </Tooltip>
                        ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Main Prediction */}
                <Card className={cn(
                  "border-2",
                  result.prediction ? "border-success/50 bg-success/5" : "border-destructive/50 bg-destructive/5"
                )}>
                  <CardContent className="pt-6">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-4">
                        {result.prediction ? (
                          <div className="h-14 w-14 rounded-full bg-success/20 flex items-center justify-center">
                            <CheckCircle className="h-8 w-8 text-success" />
                          </div>
                        ) : (
                          <div className="h-14 w-14 rounded-full bg-destructive/20 flex items-center justify-center">
                            <XCircle className="h-8 w-8 text-destructive" />
                          </div>
                        )}
                        <div>
                          <h3 className="text-2xl font-bold">
                            {result.prediction ? 'Positive' : 'Negative'}
                          </h3>
                          <p className="text-muted-foreground">Cosine Similarity Match</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="flex items-center gap-2">
                          <Percent className="h-5 w-5 text-muted-foreground" />
                          <span className="text-3xl font-bold font-mono">
                            {(result.confidence * 100).toFixed(1)}%
                          </span>
                        </div>
                        <p className="text-sm text-muted-foreground">Similarity to best match</p>
                      </div>
                    </div>

                    <div className="mt-6 pt-4 border-t">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm text-muted-foreground">Weighted Vote (Top 3)</p>
                          <p className="font-medium">
                            {result.votedPrediction ? 'Positive' : 'Negative'} 
                            <span className="text-muted-foreground ml-2">
                              ({(result.voteConfidence * 100).toFixed(1)}% confidence)
                            </span>
                          </p>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {result.totalCases} cases • {result.totalSubProfiles} sub-profiles • {result.totalAssets} assets
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Matches Tabs */}
                <Card>
                  <CardHeader>
                    <CardTitle>Similar Matches</CardTitle>
                    <CardDescription>Ranked by Cosine Similarity to V_logic</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Tabs defaultValue="cases">
                      <TabsList className="mb-4">
                        <TabsTrigger value="cases" className="flex items-center gap-2">
                          <Database className="h-4 w-4" />
                          Base ({result.baseProfileMatches.length})
                        </TabsTrigger>
                        {result.subProfileMatches.length > 0 && (
                          <TabsTrigger value="subprofiles" className="flex items-center gap-2">
                            <Layers className="h-4 w-4" />
                            Sub-Profiles ({result.subProfileMatches.length})
                          </TabsTrigger>
                        )}
                        {result.assetMatches.length > 0 && (
                          <TabsTrigger value="assets" className="flex items-center gap-2">
                            <Package className="h-4 w-4" />
                            Assets ({result.assetMatches.length})
                          </TabsTrigger>
                        )}
                      </TabsList>

                      <TabsContent value="cases">
                        <div className="space-y-3">
                          {result.baseProfileMatches.map((match, i) => (
                            <div 
                              key={match.caseId || i} 
                              className="flex items-center gap-4 p-3 bg-muted/50 rounded-lg"
                            >
                              <span className="text-lg font-bold text-muted-foreground w-6">
                                #{i + 1}
                              </span>
                              {match.outcome ? (
                                <CheckCircle className="h-5 w-5 text-success" />
                              ) : (
                                <XCircle className="h-5 w-5 text-destructive" />
                              )}
                              <div className="flex-1">
                                <p className="font-medium">{match.label || `Case ${match.caseId.slice(0, 8)}`}</p>
                                <p className="text-sm text-muted-foreground">
                                  {match.outcomeLabel || (match.outcome ? 'Positive' : 'Negative')}
                                </p>
                              </div>
                              <div className="w-32">
                                <div className="flex items-center justify-between text-sm mb-1">
                                  <span className="text-muted-foreground">Similarity</span>
                                  <span className="font-mono">{(match.similarity * 100).toFixed(1)}%</span>
                                </div>
                                <Progress value={match.similarity * 100} className="h-2" />
                              </div>
                            </div>
                          ))}
                        </div>
                      </TabsContent>

                      {result.subProfileMatches.length > 0 && (
                        <TabsContent value="subprofiles">
                          <div className="space-y-3">
                            {result.subProfileMatches.map((match, i) => (
                              <div 
                                key={match.subProfileId} 
                                className="flex items-center gap-4 p-3 bg-primary/5 rounded-lg border border-primary/10"
                              >
                                <span className="text-lg font-bold text-muted-foreground w-6">
                                  #{i + 1}
                                </span>
                                <Layers className="h-5 w-5 text-primary" />
                                <div className="flex-1">
                                  <div className="flex items-center gap-2">
                                    <p className="font-medium">{match.label}</p>
                                    {match.isDynamic && (
                                      <Badge variant="outline" className="text-xs">Dynamic</Badge>
                                    )}
                                  </div>
                                  <p className="text-sm text-muted-foreground font-mono">{match.code}</p>
                                </div>
                                <div className="w-32">
                                  <div className="flex items-center justify-between text-sm mb-1">
                                    <span className="text-muted-foreground">Similarity</span>
                                    <span className="font-mono">{(match.similarity * 100).toFixed(1)}%</span>
                                  </div>
                                  <Progress value={match.similarity * 100} className="h-2" />
                                </div>
                              </div>
                            ))}
                          </div>
                        </TabsContent>
                      )}

                      {result.assetMatches.length > 0 && (
                        <TabsContent value="assets">
                          <div className="space-y-3">
                            {result.assetMatches.map((match, i) => (
                              <div 
                                key={match.assetId} 
                                className="flex items-center gap-4 p-3 bg-accent/50 rounded-lg"
                              >
                                <span className="text-lg font-bold text-muted-foreground w-6">
                                  #{i + 1}
                                </span>
                                <Package className="h-5 w-5 text-accent-foreground" />
                                <div className="flex-1">
                                  <p className="font-medium">{match.name}</p>
                                  <p className="text-sm text-muted-foreground">
                                    {match.externalId || match.description || 'Asset'}
                                  </p>
                                </div>
                                <div className="w-32">
                                  <div className="flex items-center justify-between text-sm mb-1">
                                    <span className="text-muted-foreground">Match</span>
                                    <span className="font-mono">{(match.similarity * 100).toFixed(1)}%</span>
                                  </div>
                                  <Progress value={match.similarity * 100} className="h-2" />
                                </div>
                              </div>
                            ))}
                          </div>
                        </TabsContent>
                      )}
                    </Tabs>
                  </CardContent>
                </Card>
              </div>
            )}
          </div>

          <div className="lg:sticky lg:top-24 h-[calc(100vh-8rem)]">
            <ChatPanel
              modelId={modelId}
              context="prediction"
              className="h-full"
            />
          </div>
        </div>
      </main>
    </div>
  );
}
