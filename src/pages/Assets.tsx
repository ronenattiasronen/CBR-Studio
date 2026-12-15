import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Progress } from '@/components/ui/progress';
import { ChatPanel } from '@/components/ChatPanel';
import { ArrowLeft, ArrowRight, Plus, Trash2, Loader2, Package, Upload, Download, Edit2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import type { Parameter } from '@/lib/supabase';

interface Asset {
  id: string;
  model_id: string;
  name: string;
  description: string | null;
  external_id: string | null;
  metadata: Record<string, any>;
  created_at: string;
}

interface AssetValue {
  id: string;
  solution_id: string;
  parameter_id: string;
  raw_value: string;
  normalized_value: number;
}

interface AssetWithValues extends Omit<Asset, 'metadata'> {
  metadata: Record<string, any> | null;
  values: AssetValue[];
}

export default function Assets() {
  const { modelId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  
  const [modelName, setModelName] = useState('');
  const [assets, setAssets] = useState<AssetWithValues[]>([]);
  const [parameters, setParameters] = useState<Parameter[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<AssetWithValues | null>(null);

  // Form state
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    externalId: '',
    values: {} as Record<string, string>,
  });

  useEffect(() => {
    if (modelId) loadData();
  }, [modelId]);

  async function loadData() {
    const [modelRes, assetsRes, valuesRes, paramsRes] = await Promise.all([
      supabase.from('cbr_models').select('name').eq('id', modelId).single(),
      supabase.from('solutions').select('*').eq('model_id', modelId).order('created_at'),
      supabase.from('solution_values').select('*'),
      supabase.from('parameters').select('*').eq('model_id', modelId).order('sort_order'),
    ]);

    if (modelRes.error) {
      toast({ title: 'Model not found', variant: 'destructive' });
      navigate('/');
      return;
    }

    setModelName(modelRes.data.name);
    setParameters(paramsRes.data || []);
    
    const assetsWithValues: AssetWithValues[] = (assetsRes.data || []).map(asset => ({
      ...asset,
      metadata: (asset.metadata as Record<string, any>) || {},
      values: (valuesRes.data || []).filter(v => v.solution_id === asset.id),
    }));
    setAssets(assetsWithValues);
    setLoading(false);
  }

  const normalizeValue = (rawValue: string, param: Parameter): number => {
    if (param.data_type === 'boolean') {
      return rawValue.toLowerCase() === 'true' ? 1 : 0;
    }
    if (param.data_type === 'categorical' && param.possible_values) {
      const idx = param.possible_values.indexOf(rawValue);
      return idx >= 0 ? idx / (param.possible_values.length - 1 || 1) : 0;
    }
    if (param.data_type === 'numeric') {
      const num = parseFloat(rawValue);
      if (isNaN(num)) return 0;
      const min = param.min_value ?? 0;
      const max = param.max_value ?? 100;
      return Math.max(0, Math.min(1, (num - min) / (max - min || 1)));
    }
    return 0;
  };

  const handleAddAsset = async () => {
    if (!formData.name.trim()) {
      toast({ title: 'Name is required', variant: 'destructive' });
      return;
    }

    setSaving(true);
    try {
      // Insert asset
      const { data: assetData, error: assetError } = await supabase
        .from('solutions')
        .insert({
          model_id: modelId,
          name: formData.name,
          description: formData.description || null,
          external_id: formData.externalId || null,
          metadata: {},
        })
        .select()
        .single();

      if (assetError) throw assetError;

      // Insert values
      const assetValues = parameters
        .filter(p => formData.values[p.id])
        .map(p => ({
          solution_id: assetData.id,
          parameter_id: p.id,
          raw_value: formData.values[p.id],
          normalized_value: normalizeValue(formData.values[p.id], p),
        }));

      if (assetValues.length > 0) {
        const { error: valuesError } = await supabase
          .from('solution_values')
          .insert(assetValues);
        if (valuesError) throw valuesError;
      }

      await loadData();
      resetForm();
      setIsDialogOpen(false);
      toast({ title: 'Asset created successfully!' });
    } catch (error) {
      console.error('Error adding asset:', error);
      toast({ title: 'Failed to create asset', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateAsset = async () => {
    if (!editingAsset || !formData.name.trim()) {
      toast({ title: 'Name is required', variant: 'destructive' });
      return;
    }

    setSaving(true);
    try {
      // Update asset
      const { error: assetError } = await supabase
        .from('solutions')
        .update({
          name: formData.name,
          description: formData.description || null,
          external_id: formData.externalId || null,
        })
        .eq('id', editingAsset.id);

      if (assetError) throw assetError;

      // Delete old values and insert new ones
      await supabase.from('solution_values').delete().eq('solution_id', editingAsset.id);

      const assetValues = parameters
        .filter(p => formData.values[p.id])
        .map(p => ({
          solution_id: editingAsset.id,
          parameter_id: p.id,
          raw_value: formData.values[p.id],
          normalized_value: normalizeValue(formData.values[p.id], p),
        }));

      if (assetValues.length > 0) {
        const { error: valuesError } = await supabase
          .from('solution_values')
          .insert(assetValues);
        if (valuesError) throw valuesError;
      }

      await loadData();
      resetForm();
      setIsDialogOpen(false);
      toast({ title: 'Asset updated successfully!' });
    } catch (error) {
      console.error('Error updating asset:', error);
      toast({ title: 'Failed to update asset', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAsset = async (assetId: string) => {
    const { error } = await supabase.from('solutions').delete().eq('id', assetId);
    if (error) {
      toast({ title: 'Failed to delete asset', variant: 'destructive' });
    } else {
      setAssets(prev => prev.filter(a => a.id !== assetId));
      toast({ title: 'Asset deleted' });
    }
  };

  const handleEditAsset = (asset: AssetWithValues) => {
    setEditingAsset(asset);
    setFormData({
      name: asset.name,
      description: asset.description || '',
      externalId: asset.external_id || '',
      values: asset.values.reduce((acc, v) => {
        acc[v.parameter_id] = v.raw_value;
        return acc;
      }, {} as Record<string, string>),
    });
    setIsDialogOpen(true);
  };

  const resetForm = () => {
    setFormData({ name: '', description: '', externalId: '', values: {} });
    setEditingAsset(null);
  };

  const handleExportCSV = () => {
    const headers = ['Name', 'Description', 'External ID', ...parameters.map(p => p.name)];
    const rows = assets.map(asset => {
      const values = parameters.map(p => {
        const v = asset.values.find(av => av.parameter_id === p.id);
        return v?.raw_value || '';
      });
      return [asset.name, asset.description || '', asset.external_id || '', ...values];
    });

    const csv = [headers, ...rows].map(row => 
      row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')
    ).join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${modelName.replace(/[^a-zA-Z0-9]/g, '_')}_assets.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleImportCSV = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const text = await file.text();
    const lines = text.split('\n').filter(line => line.trim());
    if (lines.length < 2) {
      toast({ title: 'CSV must have header and at least one data row', variant: 'destructive' });
      return;
    }

    const headers = lines[0].split(',').map(h => h.replace(/^"|"$/g, '').trim());
    const paramStartIdx = 3; // After Name, Description, External ID

    setSaving(true);
    try {
      for (let i = 1; i < lines.length; i++) {
        const cells = lines[i].match(/("([^"]|"")*"|[^,]*)/g) || [];
        const values = cells.map(c => c.replace(/^"|"$/g, '').replace(/""/g, '"').trim());

        const name = values[0];
        if (!name) continue;

        // Insert asset
        const { data: assetData, error: assetError } = await supabase
          .from('solutions')
          .insert({
            model_id: modelId,
            name,
            description: values[1] || null,
            external_id: values[2] || null,
            metadata: {},
          })
          .select()
          .single();

        if (assetError) {
          console.error('Asset insert error:', assetError);
          continue;
        }

        // Insert values
        const assetValues: any[] = [];
        for (let j = paramStartIdx; j < values.length && j - paramStartIdx < parameters.length; j++) {
          const param = parameters[j - paramStartIdx];
          const rawValue = values[j];
          if (rawValue) {
            assetValues.push({
              solution_id: assetData.id,
              parameter_id: param.id,
              raw_value: rawValue,
              normalized_value: normalizeValue(rawValue, param),
            });
          }
        }

        if (assetValues.length > 0) {
          await supabase.from('solution_values').insert(assetValues);
        }
      }

      await loadData();
      toast({ title: `Imported ${lines.length - 1} assets` });
    } catch (error) {
      console.error('Import error:', error);
      toast({ title: 'Import failed', variant: 'destructive' });
    } finally {
      setSaving(false);
      event.target.value = '';
    }
  };

  const getParamValue = (asset: AssetWithValues, paramId: string) => {
    return asset.values.find(v => v.parameter_id === paramId)?.normalized_value;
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
              <Button variant="ghost" size="icon" onClick={() => navigate(`/models/${modelId}/settings`)}>
                <ArrowLeft className="h-5 w-5" />
              </Button>
              <div>
                <h1 className="text-xl font-semibold">{modelName}</h1>
                <p className="text-xs text-muted-foreground">Assets • {assets.length} products/solutions</p>
              </div>
            </div>
            <Button onClick={() => navigate(`/models/${modelId}/predict`)}>
              Continue to Predict
              <ArrowRight className="h-4 w-4 ml-2" />
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <div className="grid lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            {/* Actions */}
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-lg gradient-primary flex items-center justify-center">
                      <Package className="h-5 w-5 text-primary-foreground" />
                    </div>
                    <div>
                      <CardTitle>Assets / Products</CardTitle>
                      <CardDescription>
                        Domain-agnostic products or solutions to match against user profiles
                      </CardDescription>
                    </div>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex gap-2 flex-wrap">
                <Dialog open={isDialogOpen} onOpenChange={(open) => { setIsDialogOpen(open); if (!open) resetForm(); }}>
                  <DialogTrigger asChild>
                    <Button>
                      <Plus className="h-4 w-4 mr-2" />
                      Add Asset
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
                    <DialogHeader>
                      <DialogTitle>{editingAsset ? 'Edit Asset' : 'Add New Asset'}</DialogTitle>
                      <DialogDescription>
                        Enter asset details and parameter values (all normalized 0-1)
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-2">
                          <Label>Name *</Label>
                          <Input
                            placeholder="e.g., Luxury Apartment A"
                            value={formData.name}
                            onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>External ID</Label>
                          <Input
                            placeholder="e.g., PROP-001"
                            value={formData.externalId}
                            onChange={(e) => setFormData(prev => ({ ...prev, externalId: e.target.value }))}
                          />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label>Description</Label>
                        <Textarea
                          placeholder="Optional description..."
                          value={formData.description}
                          onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                        />
                      </div>
                      <div className="border-t pt-4">
                        <Label className="text-base font-semibold">Parameter Values</Label>
                        <div className="grid gap-3 sm:grid-cols-2 mt-3">
                          {parameters.map(param => (
                            <div key={param.id} className="space-y-1">
                              <Label className="text-sm">{param.name}</Label>
                              {param.data_type === 'boolean' ? (
                                <Select
                                  value={formData.values[param.id] || ''}
                                  onValueChange={(v) => setFormData(prev => ({ 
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
                                  value={formData.values[param.id] || ''}
                                  onValueChange={(v) => setFormData(prev => ({ 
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
                                  type="number"
                                  placeholder={param.min_value !== null && param.max_value !== null 
                                    ? `${param.min_value} - ${param.max_value}` 
                                    : 'Enter value'}
                                  value={formData.values[param.id] || ''}
                                  onChange={(e) => setFormData(prev => ({ 
                                    ...prev, 
                                    values: { ...prev.values, [param.id]: e.target.value } 
                                  }))}
                                />
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
                      <Button onClick={editingAsset ? handleUpdateAsset : handleAddAsset} disabled={saving}>
                        {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                        {editingAsset ? 'Update' : 'Create'}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                <Button variant="outline" onClick={handleExportCSV} disabled={assets.length === 0}>
                  <Download className="h-4 w-4 mr-2" />
                  Export CSV
                </Button>
                
                <div className="relative">
                  <input
                    type="file"
                    accept=".csv"
                    onChange={handleImportCSV}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    disabled={saving}
                  />
                  <Button variant="outline" disabled={saving}>
                    <Upload className="h-4 w-4 mr-2" />
                    Import CSV
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Assets Table */}
            {assets.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Asset Library</CardTitle>
                  <CardDescription>
                    These assets will be matched against user profiles during prediction
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Name</TableHead>
                          <TableHead>External ID</TableHead>
                          {parameters.slice(0, 4).map(p => (
                            <TableHead key={p.id} className="text-center">{p.name}</TableHead>
                          ))}
                          <TableHead className="w-24"></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {assets.map(asset => (
                          <TableRow key={asset.id}>
                            <TableCell className="font-medium">{asset.name}</TableCell>
                            <TableCell className="font-mono text-xs">{asset.external_id || '-'}</TableCell>
                            {parameters.slice(0, 4).map(p => {
                              const val = getParamValue(asset, p.id);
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
                                  onClick={() => handleEditAsset(asset)}
                                >
                                  <Edit2 className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-destructive"
                                  onClick={() => handleDeleteAsset(asset.id)}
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

            {assets.length === 0 && (
              <Card className="border-dashed">
                <CardContent className="py-12 text-center">
                  <Package className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                  <h3 className="text-lg font-medium mb-2">No assets yet</h3>
                  <p className="text-muted-foreground mb-4">
                    Add products, properties, or solutions to match against user profiles
                  </p>
                  <Button onClick={() => setIsDialogOpen(true)}>
                    <Plus className="h-4 w-4 mr-2" />
                    Add First Asset
                  </Button>
                </CardContent>
              </Card>
            )}
          </div>

          <div className="lg:sticky lg:top-24 h-[calc(100vh-8rem)]">
            <ChatPanel
              modelId={modelId}
              context="assets"
              className="h-full"
            />
          </div>
        </div>
      </main>
    </div>
  );
}
