import { useState, useRef, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Send, Bot, User, Loader2, Sparkles, RefreshCw, AlertCircle, CheckCircle, Eye, ArrowRight, Wrench } from 'lucide-react';
import { useChat } from '@/hooks/useChat';
import { useEditorChat } from '@/hooks/useEditorChat';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { ModelTablesPreview } from '@/components/ModelTablesPreview';

interface ChatPanelProps {
  modelId?: string;
  context?: string;
  initialMessage?: string;
  className?: string;
  onModelCreated?: (modelId: string) => void;
  onDataChanged?: () => void;
}

export function ChatPanel({ modelId, context, initialMessage, className, onModelCreated, onDataChanged }: ChatPanelProps) {
  const [input, setInput] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [hasStarted, setHasStarted] = useState(false);
  
  const { toast } = useToast();
  
  // Determine if we're in generation mode or editing mode
  const isGenerationMode = context === 'newModel';
  
  // Generation mode hook
  const generationChat = useChat({
    modelId,
    context,
    onError: (error) => {
      toast({
        title: "Chat Error",
        description: error,
        variant: "destructive",
      });
    },
    onModelCreated,
  });
  
  // Editor mode hook - only initialize if we have a modelId and not in generation mode
  const editorChat = useEditorChat({
    modelId: modelId || '',
    context: context || 'parameter_setup',
    onError: (error) => {
      toast({
        title: "Chat Error",
        description: error,
        variant: "destructive",
      });
    },
    onDataChanged,
  });
  
  // Select the appropriate chat based on mode
  const activeChat = isGenerationMode ? generationChat : editorChat;
  const { messages, isLoading, lastError, sendMessage, retryLastMessage } = activeChat;
  
  // Generation-specific state
  const isGenerating = isGenerationMode ? generationChat.isGenerating : false;
  const generationStep = isGenerationMode ? generationChat.generationStep : '';
  const generatedModelData = isGenerationMode ? generationChat.generatedModelData : null;
  const generatedModelId = isGenerationMode ? generationChat.generatedModelId : null;
  const confirmModelCreated = isGenerationMode ? generationChat.confirmModelCreated : () => {};
  
  // Editor-specific state
  const lastActions = !isGenerationMode ? editorChat.lastActions : [];

  // Send initial message on mount for new model flow
  useEffect(() => {
    if (context === 'newModel' && !hasStarted && messages.length === 0) {
      setHasStarted(true);
      sendMessage("I'd like to create a new CBR model.");
    }
  }, [context, hasStarted, messages.length, sendMessage]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isGenerating]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading || isGenerating) return;
    sendMessage(input.trim());
    setInput('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const getContextHelperText = () => {
    if (context === 'newModel') {
      return "Tell me what you need and I'll create your CBR model automatically";
    }
    
    const editingContexts: Record<string, string> = {
      parameter_setup: "I can add, modify, or delete parameters for your model",
      case_import: "I can help manage cases - add, modify, delete, or import bulk data",
      sub_profiles: "I can create, update, or delete sub-profiles",
      broad_questions: "I can add, modify, or delete broad questions and their mappings",
      assets: "I can help manage assets - add, update, or delete products/solutions",
      weight_config: "I can adjust parameter weights and explain their impact",
      prediction: "I can explain prediction results and suggest improvements",
    };
    
    return editingContexts[context || ''] || "Ask me to add, modify, or delete items in your model";
  };

  const getPlaceholderText = () => {
    if (context === 'newModel') {
      return "Describe what you want to predict or automate...";
    }
    
    const placeholders: Record<string, string> = {
      parameter_setup: "e.g., Add a parameter called 'Property Age' that ranges from 0 to 100",
      case_import: "e.g., Add 5 sample cases with positive outcomes",
      sub_profiles: "e.g., Create a sub-profile combining Case A and Case B",
      broad_questions: "e.g., Add a question about financial stability",
      assets: "e.g., Add an asset called 'Premium Package' with high values",
      weight_config: "e.g., Increase the weight of 'Credit Score' to 8",
      prediction: "e.g., Why did this case get a low match score?",
    };
    
    return placeholders[context || ''] || "Ask me to modify your model...";
  };

  return (
    <div className={cn("flex flex-col h-full bg-card rounded-lg border", className)}>
      <div className="px-4 py-3 border-b bg-muted/50 rounded-t-lg">
        <div className="flex items-center gap-2">
          {isGenerationMode ? (
            <Bot className="h-5 w-5 text-primary" />
          ) : (
            <Wrench className="h-5 w-5 text-primary" />
          )}
          <h3 className="font-medium">
            {isGenerationMode ? 'AI Assistant' : 'Model Editor'}
          </h3>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          {getContextHelperText()}
        </p>
      </div>

      <ScrollArea className="flex-1 p-4" ref={scrollRef}>
        <div className="space-y-4">
          {messages.length === 0 && context !== 'newModel' && (
            <div className="text-center text-muted-foreground py-8">
              <Wrench className="h-12 w-12 mx-auto mb-3 opacity-50" />
              <p className="text-sm">
                I can help you edit your CBR model.
              </p>
              <p className="text-xs mt-2">
                Try: "Add a new parameter" or "Delete all cases"
              </p>
            </div>
          )}
          
          {messages.map((message, i) => (
            <div
              key={i}
              className={cn(
                "flex gap-3 animate-slide-up",
                message.role === 'user' ? 'justify-end' : 'justify-start'
              )}
            >
              {message.role === 'assistant' && (
                <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                  {isGenerationMode ? (
                    <Bot className="h-4 w-4 text-primary" />
                  ) : (
                    <Wrench className="h-4 w-4 text-primary" />
                  )}
                </div>
              )}
              
              <div
                className={cn(
                  "rounded-lg px-4 py-2.5 max-w-[85%]",
                  message.role === 'user'
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted"
                )}
              >
                <p className="text-sm whitespace-pre-wrap">{message.content}</p>
              </div>
              
              {message.role === 'user' && (
                <div className="h-8 w-8 rounded-full bg-secondary flex items-center justify-center shrink-0">
                  <User className="h-4 w-4 text-secondary-foreground" />
                </div>
              )}
            </div>
          ))}
          
          {/* Loading state */}
          {isLoading && messages[messages.length - 1]?.role === 'user' && (
            <div className="flex gap-3 animate-fade-in">
              <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                <Loader2 className="h-4 w-4 text-primary animate-spin" />
              </div>
              <div className="bg-muted rounded-lg px-4 py-2.5">
                <p className="text-sm text-muted-foreground">
                  {isGenerationMode ? 'Thinking...' : 'Processing...'}
                </p>
              </div>
            </div>
          )}
          
          {/* Auto-generation progress (generation mode only) */}
          {isGenerating && (
            <div className="flex gap-3 animate-fade-in">
              <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                <Sparkles className="h-4 w-4 text-primary animate-pulse" />
              </div>
              <div className="bg-gradient-to-r from-primary/10 to-primary/5 border border-primary/20 rounded-lg px-4 py-3 max-w-[85%]">
                <div className="flex items-center gap-2 mb-2">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  <p className="text-sm font-medium text-primary">Auto-generating your CBR model...</p>
                </div>
                <div className="space-y-1.5">
                  {['Researching your domain...', 'Creating your CBR model...', 'Saving parameters...', 'Saving customer profiles...', 'Done!'].map((step, idx) => {
                    const isCurrentStep = generationStep === step;
                    const isPastStep = ['Researching your domain...', 'Creating your CBR model...', 'Saving model to database...', 'Saving parameters...', 'Saving customer profiles...', 'Done!']
                      .indexOf(generationStep) > ['Researching your domain...', 'Creating your CBR model...', 'Saving parameters...', 'Saving customer profiles...', 'Done!'].indexOf(step);
                    
                    return (
                      <div key={step} className={cn(
                        "flex items-center gap-2 text-xs transition-colors",
                        isCurrentStep ? "text-primary font-medium" : isPastStep ? "text-primary/60" : "text-muted-foreground/50"
                      )}>
                        {isPastStep ? (
                          <CheckCircle className="h-3 w-3 text-primary" />
                        ) : isCurrentStep ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <div className="h-3 w-3 rounded-full border border-muted-foreground/30" />
                        )}
                        {step}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
          
          {/* Error with Retry */}
          {lastError && !isLoading && !isGenerating && (
            <div className="flex gap-3 animate-fade-in">
              <div className="h-8 w-8 rounded-full bg-destructive/10 flex items-center justify-center">
                <AlertCircle className="h-4 w-4 text-destructive" />
              </div>
              <div className="bg-destructive/10 border border-destructive/20 rounded-lg px-4 py-2.5 flex items-center gap-3">
                <p className="text-sm text-destructive">{lastError}</p>
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={retryLastMessage}
                  className="shrink-0"
                >
                  <RefreshCw className="h-3 w-3 mr-1" />
                  Retry
                </Button>
              </div>
            </div>
          )}
          
          {/* Post-generation actions (generation mode only) */}
          {generatedModelData && generatedModelId && !isGenerating && (
            <div className="flex flex-wrap gap-2 mt-4 p-3 bg-muted/50 rounded-lg border animate-fade-in">
              <Button 
                variant="outline" 
                onClick={() => setShowPreview(true)}
                className="flex items-center gap-2"
              >
                <Eye className="h-4 w-4" />
                View Generated Tables
              </Button>
              <Button 
                onClick={confirmModelCreated}
                className="flex items-center gap-2"
              >
                Continue to Edit
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
      </ScrollArea>

      <ModelTablesPreview
        open={showPreview}
        onOpenChange={setShowPreview}
        data={generatedModelData}
      />

      <form onSubmit={handleSubmit} className="p-4 border-t bg-muted/30">
        <div className="flex gap-2">
          <Textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={getPlaceholderText()}
            className="min-h-[44px] max-h-32 resize-none"
            disabled={isLoading || isGenerating}
          />
          <Button 
            type="submit" 
            size="icon" 
            disabled={!input.trim() || isLoading || isGenerating}
            className="shrink-0"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </form>
    </div>
  );
}
