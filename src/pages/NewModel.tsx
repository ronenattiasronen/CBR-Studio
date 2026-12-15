import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ChatPanel } from '@/components/ChatPanel';
import { ArrowLeft } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

export default function NewModel() {
  const navigate = useNavigate();
  const { toast } = useToast();

  const handleModelCreated = (modelId: string) => {
    toast({ title: 'Model created successfully!' });
    navigate(`/models/${modelId}/parameters`);
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-xl font-semibold">Create New Model</h1>
              <p className="text-xs text-muted-foreground">
                Chat with AI to define your CBR model
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <div className="max-w-3xl mx-auto h-[calc(100vh-10rem)]">
          <ChatPanel 
            context="newModel"
            className="h-full"
            onModelCreated={handleModelCreated}
          />
        </div>
      </main>
    </div>
  );
}
