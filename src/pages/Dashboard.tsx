import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, type CBRModel } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Plus, Brain, Database, Settings, ArrowRight, Loader2 } from 'lucide-react';

export default function Dashboard() {
  const [models, setModels] = useState<CBRModel[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadModels();
  }, []);

  async function loadModels() {
    const { data, error } = await supabase
      .from('cbr_models')
      .select('*')
      .order('updated_at', { ascending: false });

    if (error) {
      console.error('Error loading models:', error);
    } else {
      setModels(data as CBRModel[] || []);
    }
    setLoading(false);
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg gradient-primary flex items-center justify-center shadow-glow">
              <Brain className="h-5 w-5 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-xl font-semibold">CBR Studio</h1>
              <p className="text-xs text-muted-foreground">Case-Based Reasoning Models</p>
            </div>
          </div>
          <Button asChild>
            <Link to="/models/new">
              <Plus className="h-4 w-4 mr-2" />
              New Model
            </Link>
          </Button>
        </div>
      </header>

      {/* Main Content */}
      <main className="container mx-auto px-4 py-8">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : models.length === 0 ? (
          <div className="text-center py-20">
            <div className="h-20 w-20 rounded-2xl bg-muted flex items-center justify-center mx-auto mb-6">
              <Brain className="h-10 w-10 text-muted-foreground" />
            </div>
            <h2 className="text-2xl font-semibold mb-2">No models yet</h2>
            <p className="text-muted-foreground mb-6 max-w-md mx-auto">
              Create your first Case-Based Reasoning model to start making intelligent predictions without expensive API calls.
            </p>
            <Button asChild size="lg">
              <Link to="/models/new">
                <Plus className="h-5 w-5 mr-2" />
                Create Your First Model
              </Link>
            </Button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {models.map((model) => (
              <Card key={model.id} className="group hover:shadow-lg transition-all duration-200 hover:border-primary/50">
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                      <Brain className="h-5 w-5 text-primary" />
                    </div>
                    <span className={`text-xs px-2 py-1 rounded-full ${
                      model.weight_method === 'ml_learned' 
                        ? 'bg-accent/20 text-accent' 
                        : 'bg-muted text-muted-foreground'
                    }`}>
                      {model.weight_method === 'ml_learned' ? 'ML Trained' : 'Expert Weights'}
                    </span>
                  </div>
                  <CardTitle className="mt-4">{model.name}</CardTitle>
                  <CardDescription className="line-clamp-2">
                    {model.description || model.domain || 'No description'}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-muted-foreground">
                      Updated {new Date(model.updated_at).toLocaleDateString()}
                    </p>
                    <div className="flex gap-2">
                      <Button variant="ghost" size="sm" asChild>
                        <Link to={`/models/${model.id}/cases`}>
                          <Database className="h-4 w-4" />
                        </Link>
                      </Button>
                      <Button variant="ghost" size="sm" asChild>
                        <Link to={`/models/${model.id}/settings`}>
                          <Settings className="h-4 w-4" />
                        </Link>
                      </Button>
                      <Button size="sm" asChild>
                        <Link to={`/models/${model.id}/predict`}>
                          Predict
                          <ArrowRight className="h-4 w-4 ml-1" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
