import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { ChatPanel } from '@/components/ChatPanel';
import { Progress } from '@/components/ui/progress';
import { ArrowLeft, ArrowRight, Plus, Trash2, Loader2, Users, RefreshCw } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import type { SubProfile, SubProfileMember, Case, Parameter } from '@/lib/supabase';

interface SubProfileWithDetails extends SubProfile {
  members: SubProfileMember[];
  values: Array<{ parameter_id: string; normalized_value: number }>;
}

export default function SubProfiles() {
  const { modelId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  
  const [modelName, setModelName] = useState('');
  const [subProfiles, setSubProfiles] = useState<SubProfileWithDetails[]>([]);
  const [cases, setCases] = useState<Case[]>([]);
  const [parameters, setParameters] = useState<Parameter[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [calculating, setCalculating] = useState<string | null>(null);

  // New sub-profile form
  const [newSubProfile, setNewSubProfile] = useState({
    code: '',
    label: '',
    selectedCases: [] as string[],
  });

  useEffect(() => {
    if (modelId) loadData();
  }, [modelId]);

  async function loadData() {
    const [modelRes, subProfilesRes, membersRes, valuesRes, casesRes, paramsRes] = await Promise.all([
      supabase.from('cbr_models').select('name').eq('id', modelId).single(),
      supabase.from('sub_profiles').select('*').eq('model_id', modelId).order('created_at'),
      supabase.from('sub_profile_members').select('*'),
      supabase.from('sub_profile_values').select('*'),
      supabase.from('cases').select('*').eq('model_id', modelId),
      supabase.from('parameters').select('*').eq('model_id', modelId).order('sort_order'),
    ]);

    if (modelRes.error) {
      toast({ title: 'Model not found', variant: 'destructive' });
      navigate('/');
      return;
    }

    setModelName(modelRes.data.name);
    setCases(casesRes.data || []);
    setParameters(paramsRes.data || []);
    
    // Attach members and values to sub-profiles
    const subProfilesWithDetails = (subProfilesRes.data || []).map(sp => ({
      ...sp,
      members: (membersRes.data || []).filter(m => m.sub_profile_id === sp.id),
      values: (valuesRes.data || []).filter(v => v.sub_profile_id === sp.id),
    }));
    setSubProfiles(subProfilesWithDetails);
    setLoading(false);
  }

  const handleAddSubProfile = async () => {
    if (!newSubProfile.code.trim() || !newSubProfile.label.trim()) {
      toast({ title: 'Code and label are required', variant: 'destructive' });
      return;
    }

    if (newSubProfile.selectedCases.length < 2) {
      toast({ title: 'Select at least 2 base profiles to combine', variant: 'destructive' });
      return;
    }

    setSaving(true);
    try {
      // Insert sub-profile
      const { data: subProfileData, error: subProfileError } = await supabase
        .from('sub_profiles')
        .insert({
          model_id: modelId,
          code: newSubProfile.code,
          label: newSubProfile.label,
        })
        .select()
        .single();

      if (subProfileError) throw subProfileError;

      // Insert members
      const members = newSubProfile.selectedCases.map(caseId => ({
        sub_profile_id: subProfileData.id,
        case_id: caseId,
      }));
      const { error: membersError } = await supabase
        .from('sub_profile_members')
        .insert(members);
      if (membersError) throw membersError;

      // Calculate values
      await calculateSubProfileValues(subProfileData.id);

      // Reload data to get updated values
      await loadData();
      
      // Reset form
      setNewSubProfile({ code: '', label: '', selectedCases: [] });
      toast({ title: 'Sub-profile created successfully!' });
    } catch (error) {
      console.error('Error adding sub-profile:', error);
      toast({ title: 'Failed to create sub-profile', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const calculateSubProfileValues = async (subProfileId: string) => {
    setCalculating(subProfileId);
    try {
      const { error } = await supabase.functions.invoke('calculate-sub-profile-values', {
        body: { subProfileId }
      });
      if (error) throw error;
    } catch (error) {
      console.error('Calculate values error:', error);
      toast({ title: 'Failed to calculate values', variant: 'destructive' });
    } finally {
      setCalculating(null);
    }
  };

  const handleRecalculate = async (subProfileId: string) => {
    await calculateSubProfileValues(subProfileId);
    await loadData();
    toast({ title: 'Values recalculated!' });
  };

  const handleDeleteSubProfile = async (subProfileId: string) => {
    const { error } = await supabase.from('sub_profiles').delete().eq('id', subProfileId);
    if (error) {
      toast({ title: 'Failed to delete sub-profile', variant: 'destructive' });
    } else {
      setSubProfiles(prev => prev.filter(sp => sp.id !== subProfileId));
    }
  };

  const toggleCaseSelection = (caseId: string) => {
    setNewSubProfile(prev => ({
      ...prev,
      selectedCases: prev.selectedCases.includes(caseId)
        ? prev.selectedCases.filter(id => id !== caseId)
        : [...prev.selectedCases, caseId],
    }));
  };

  const getCaseLabel = (caseId: string) => {
    const c = cases.find(c => c.id === caseId);
    return c?.label || `Case ${caseId.slice(0, 8)}`;
  };

  const getParamValue = (subProfile: SubProfileWithDetails, paramId: string) => {
    const value = subProfile.values.find(v => v.parameter_id === paramId);
    return value?.normalized_value;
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
                <h1 className="text-xl font-semibold">{modelName}</h1>
                <p className="text-xs text-muted-foreground">Sub-Profiles • {subProfiles.length} combinations</p>
              </div>
            </div>
            <Button onClick={() => navigate(`/models/${modelId}/weights`)}>
              Continue to Weights
              <ArrowRight className="h-4 w-4 ml-2" />
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <div className="grid lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            {/* Create New Sub-Profile */}
            <Card>
              <CardHeader>
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg gradient-primary flex items-center justify-center">
                    <Users className="h-5 w-5 text-primary-foreground" />
                  </div>
                  <div>
                    <CardTitle>Create Sub-Profile</CardTitle>
                    <CardDescription>
                      Combine multiple base profiles to create hybrid customer types
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Code</Label>
                    <Input
                      placeholder="e.g., HYBRID_A"
                      value={newSubProfile.code}
                      onChange={(e) => setNewSubProfile(prev => ({ ...prev, code: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Label</Label>
                    <Input
                      placeholder="e.g., Growth-Focused Conservative"
                      value={newSubProfile.label}
                      onChange={(e) => setNewSubProfile(prev => ({ ...prev, label: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Select Base Profiles to Combine</Label>
                  <div className="border rounded-lg max-h-48 overflow-y-auto p-3">
                    {cases.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No base profiles available. Add cases first.</p>
                    ) : (
                      <div className="space-y-2">
                        {cases.map(c => (
                          <div key={c.id} className="flex items-center space-x-2">
                            <Checkbox
                              id={c.id}
                              checked={newSubProfile.selectedCases.includes(c.id)}
                              onCheckedChange={() => toggleCaseSelection(c.id)}
                            />
                            <label
                              htmlFor={c.id}
                              className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
                            >
                              {c.label || `Case ${c.id.slice(0, 8)}`}
                              <Badge variant={c.outcome ? 'default' : 'secondary'} className="ml-2 text-xs">
                                {c.outcome ? 'Positive' : 'Negative'}
                              </Badge>
                            </label>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Selected: {newSubProfile.selectedCases.length} profiles
                  </p>
                </div>

                <Button onClick={handleAddSubProfile} disabled={saving} className="w-full">
                  {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Plus className="h-4 w-4 mr-2" />}
                  Create Sub-Profile
                </Button>
              </CardContent>
            </Card>

            {/* Sub-Profiles Table */}
            {subProfiles.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Sub-Profiles</CardTitle>
                  <CardDescription>
                    Hybrid profiles with averaged parameter values (no outcome - used for matching only)
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Code</TableHead>
                          <TableHead>Label</TableHead>
                          <TableHead>Members</TableHead>
                          {parameters.slice(0, 4).map(p => (
                            <TableHead key={p.id} className="text-center">{p.name}</TableHead>
                          ))}
                          <TableHead className="w-24"></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {subProfiles.map(sp => (
                          <TableRow key={sp.id}>
                            <TableCell className="font-mono">{sp.code}</TableCell>
                            <TableCell>{sp.label}</TableCell>
                            <TableCell>
                              <div className="flex flex-wrap gap-1">
                                {sp.members.slice(0, 3).map(m => (
                                  <Badge key={m.case_id} variant="outline" className="text-xs">
                                    {getCaseLabel(m.case_id).slice(0, 15)}
                                  </Badge>
                                ))}
                                {sp.members.length > 3 && (
                                  <Badge variant="outline" className="text-xs">
                                    +{sp.members.length - 3}
                                  </Badge>
                                )}
                              </div>
                            </TableCell>
                            {parameters.slice(0, 4).map(p => {
                              const val = getParamValue(sp, p.id);
                              return (
                                <TableCell key={p.id} className="text-center">
                                  {val !== undefined ? (
                                    <div className="space-y-1">
                                      <span className="font-mono text-xs">{val.toFixed(2)}</span>
                                      <Progress value={val * 100} className="h-1" />
                                    </div>
                                  ) : (
                                    <span className="text-muted-foreground">-</span>
                                  )}
                                </TableCell>
                              );
                            })}
                            <TableCell>
                              <div className="flex gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8"
                                  onClick={() => handleRecalculate(sp.id)}
                                  disabled={calculating === sp.id}
                                >
                                  <RefreshCw className={`h-4 w-4 ${calculating === sp.id ? 'animate-spin' : ''}`} />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-destructive"
                                  onClick={() => handleDeleteSubProfile(sp.id)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

          <div className="lg:sticky lg:top-24 h-[calc(100vh-8rem)]">
            <ChatPanel
              modelId={modelId}
              context="sub_profiles"
              className="h-full"
              onDataChanged={loadData}
            />
          </div>
        </div>
      </main>
    </div>
  );
}