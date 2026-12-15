import { useState, useCallback, useRef } from 'react';
import { supabase } from '@/lib/supabase';

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

export interface GeneratedModel {
  model: {
    name: string;
    domain: string;
    description: string;
    outcome_description: string;
    positive_label: string;
    negative_label: string;
  };
  parameters: Array<{
    name: string;
    description: string;
    data_type: 'numeric' | 'categorical' | 'boolean';
    min_value?: number;
    max_value?: number;
    possible_values?: string[];
  }>;
  broad_questions?: Array<{
    question_text: string;
    weight: number;
    mapped_parameter_names: string[];
  }>;
  customer_profiles: Array<{
    label: string;
    outcome: boolean;
    parameter_values: Array<{
      parameter_name: string;
      raw_value: string;
      normalized_value: number;
    }>;
  }>;
}

interface UseChatOptions {
  modelId?: string;
  context?: string;
  onError?: (error: string) => void;
  onModelCreated?: (modelId: string) => void;
}

const CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/chat-assistant`;
const GENERATE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-cbr-model`;

// Detect if assistant confirmed a sub-niche
function detectSubNiche(message: string): string | null {
  const patterns = [
    /(?:Perfect|Great|Got it|Excellent)!?\s*I'?ll\s*create\s*a\s*CBR\s*model\s*for\s*["']?([^"'\n.!]+)["']?/i,
    /(?:I'll|I will)\s*create\s*(?:a|your)\s*(?:CBR\s*)?model\s*for\s*["']?([^"'\n.!]+)["']?/i,
  ];
  
  for (const pattern of patterns) {
    const match = message.match(pattern);
    if (match && match[1]) {
      return match[1].trim();
    }
  }
  return null;
}

export function useChat({ modelId, context, onError, onModelCreated }: UseChatOptions = {}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationStep, setGenerationStep] = useState<string>('');
  const [lastError, setLastError] = useState<string | null>(null);
  const [failedMessage, setFailedMessage] = useState<string | null>(null);
  const [generatedModelData, setGeneratedModelData] = useState<GeneratedModel | null>(null);
  const [generatedModelId, setGeneratedModelId] = useState<string | null>(null);
  const isGeneratingRef = useRef(false);

  const generateAndSaveModel = useCallback(async (subNiche: string) => {
    if (isGeneratingRef.current) return;
    isGeneratingRef.current = true;
    
    setIsGenerating(true);
    setGenerationStep('Researching your domain...');
    
    try {
      // Call the generate-cbr-model edge function
      const resp = await fetch(GENERATE_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
        },
        body: JSON.stringify({ subNiche }),
      });

      if (!resp.ok) {
        const errorData = await resp.json().catch(() => ({}));
        throw new Error(errorData.error || `Generation failed: ${resp.status}`);
      }

      setGenerationStep('Creating your CBR model...');
      
      const result = await resp.json();
      
      if (!result.success || !result.data) {
        throw new Error(result.error || 'Failed to generate model');
      }

      const generated: GeneratedModel = result.data;
      
      setGenerationStep('Saving model to database...');
      
      // Create the model in the database
      const { data: model, error: modelError } = await supabase
        .from('cbr_models')
        .insert({
          name: generated.model.name,
          domain: generated.model.domain,
          description: generated.model.description,
          outcome_description: generated.model.outcome_description,
        })
        .select()
        .single();

      if (modelError) throw modelError;

      setGenerationStep('Saving parameters...');

      // Create parameters (Table 1) - Note: weight column removed, weights are on broad_questions
      const parametersToInsert = generated.parameters.map((param, index) => ({
        model_id: model.id,
        name: param.name,
        description: param.description,
        data_type: param.data_type,
        min_value: param.min_value,
        max_value: param.max_value,
        possible_values: param.possible_values,
        sort_order: index,
      }));

      const { data: savedParams, error: paramsError } = await supabase
        .from('parameters')
        .insert(parametersToInsert)
        .select();

      if (paramsError) throw paramsError;

      // Create a map of parameter names to IDs
      const paramIdMap = new Map<string, string>();
      savedParams?.forEach(p => paramIdMap.set(p.name, p.id));

      setGenerationStep('Saving broad questions and mappings...');

      // Create broad questions and their parameter mappings (Table 1)
      if (generated.broad_questions && generated.broad_questions.length > 0) {
        for (let idx = 0; idx < generated.broad_questions.length; idx++) {
          const question = generated.broad_questions[idx];
          
          // Insert the question
          const { data: savedQuestion, error: qError } = await supabase
            .from('broad_questions')
            .insert({
              model_id: model.id,
              question_text: question.question_text,
              weight: question.weight,
              sort_order: idx,
            })
            .select()
            .single();

          if (qError) {
            console.error('Error creating question:', qError);
            continue;
          }

          // Create question-parameter mappings
          if (savedQuestion && question.mapped_parameter_names) {
            for (const paramName of question.mapped_parameter_names) {
              const paramId = paramIdMap.get(paramName);
              if (paramId) {
                const { error: mappingError } = await supabase
                  .from('question_parameter_mappings')
                  .insert({
                    question_id: savedQuestion.id,
                    parameter_id: paramId,
                  });

                if (mappingError) {
                  console.error(`Error mapping param ${paramName} to question:`, mappingError);
                }
              } else {
                console.warn(`Parameter not found for mapping: ${paramName}`);
              }
            }
          }
        }
        console.log(`Created ${generated.broad_questions.length} broad questions with mappings`);
      }

      setGenerationStep('Saving customer profiles...');

      // Create cases and case_values (Table 3)
      for (const profile of generated.customer_profiles) {
        // Create the case
        const { data: caseData, error: caseError } = await supabase
          .from('cases')
          .insert({
            model_id: model.id,
            label: profile.label,
            outcome: profile.outcome,
            outcome_label: profile.outcome ? generated.model.positive_label : generated.model.negative_label,
          })
          .select()
          .single();

        if (caseError) {
          console.error('Error creating case:', caseError);
          continue;
        }

        // Create case values
        const caseValuesToInsert = profile.parameter_values
          .map(pv => {
            const parameterId = paramIdMap.get(pv.parameter_name);
            if (!parameterId) {
              console.warn(`Parameter not found: ${pv.parameter_name}`);
              return null;
            }
            return {
              case_id: caseData.id,
              parameter_id: parameterId,
              raw_value: pv.raw_value,
              normalized_value: pv.normalized_value,
            };
          })
          .filter(Boolean);

        if (caseValuesToInsert.length > 0) {
          const { error: valuesError } = await supabase
            .from('case_values')
            .insert(caseValuesToInsert);

          if (valuesError) {
            console.error('Error creating case values:', valuesError);
          }
        }
      }

      setGenerationStep('Done!');
      
      // Store generated data for preview
      setGeneratedModelData(generated);
      setGeneratedModelId(model.id);
      
      // Add success message
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: `I've created your CBR model "${generated.model.name}" with ${generated.parameters.length} parameters and ${generated.customer_profiles.length} customer profiles. You can now review the tables or continue to edit your model.`
      }]);

      // Don't auto-navigate - let user choose to view tables or continue
      
    } catch (error) {
      console.error('Model generation error:', error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to generate model';
      setLastError(errorMessage);
      onError?.(errorMessage);
      
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: `Sorry, I encountered an error while generating your model: ${errorMessage}. Please try again.`
      }]);
    } finally {
      setIsGenerating(false);
      setGenerationStep('');
      isGeneratingRef.current = false;
    }
  }, [onError, onModelCreated]);

  const sendMessage = useCallback(async (content: string, customMessages?: Message[]) => {
    const userMessage: Message = { role: 'user', content };
    setMessages(prev => [...prev, userMessage]);
    setIsLoading(true);
    setLastError(null);
    setFailedMessage(null);

    // Use customMessages if provided (for retry), otherwise use current messages
    const messagesToSend = customMessages ?? messages;

    let assistantContent = '';
    
    const updateAssistant = (chunk: string) => {
      assistantContent += chunk;
      setMessages(prev => {
        const last = prev[prev.length - 1];
        if (last?.role === 'assistant') {
          return prev.map((m, i) => 
            i === prev.length - 1 ? { ...m, content: assistantContent } : m
          );
        }
        return [...prev, { role: 'assistant', content: assistantContent }];
      });
    };

    try {
      const resp = await fetch(CHAT_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
        },
        body: JSON.stringify({ 
          messages: [...messagesToSend, userMessage],
          context
        }),
      });

      if (!resp.ok) {
        const errorData = await resp.json().catch(() => ({}));
        throw new Error(errorData.error || `Request failed: ${resp.status}`);
      }

      if (!resp.body) {
        throw new Error('No response body');
      }

      // Handle streaming response
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let textBuffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        
        textBuffer += decoder.decode(value, { stream: true });

        let newlineIndex: number;
        while ((newlineIndex = textBuffer.indexOf('\n')) !== -1) {
          let line = textBuffer.slice(0, newlineIndex);
          textBuffer = textBuffer.slice(newlineIndex + 1);

          if (line.endsWith('\r')) line = line.slice(0, -1);
          if (line.startsWith(':') || line.trim() === '') continue;
          if (!line.startsWith('data: ')) continue;

          const jsonStr = line.slice(6).trim();
          if (jsonStr === '[DONE]') break;

          try {
            const parsed = JSON.parse(jsonStr);
            const contentChunk = parsed.choices?.[0]?.delta?.content as string | undefined;
            if (contentChunk) updateAssistant(contentChunk);
          } catch {
            textBuffer = line + '\n' + textBuffer;
            break;
          }
        }
      }

      // Check if sub-niche was confirmed in the response
      const detectedSubNiche = detectSubNiche(assistantContent);
      if (detectedSubNiche && context === 'newModel') {
        console.log('Sub-niche detected:', detectedSubNiche);
        // Auto-trigger generation after a short delay
        setTimeout(() => {
          generateAndSaveModel(detectedSubNiche);
        }, 1500);
      }

    } catch (error) {
      console.error('Chat error:', error);
      
      let errorMessage = 'Failed to send message';
      if (error instanceof Error) {
        if (error.name === 'AbortError') {
          errorMessage = 'Request timed out. Please try again.';
        } else if (error.message.includes('Load failed') || error.message.includes('Failed to fetch')) {
          errorMessage = 'Connection lost. Please try again.';
        } else {
          errorMessage = error.message;
        }
      }
      
      setLastError(errorMessage);
      setFailedMessage(content);
      onError?.(errorMessage);
    } finally {
      setIsLoading(false);
    }
  }, [messages, context, onError, generateAndSaveModel]);

  const retryLastMessage = useCallback(() => {
    if (!failedMessage) return;
    
    const messageToRetry = failedMessage;
    // Get messages without the failed user message
    const messagesWithoutFailed = messages.slice(0, -1);
    
    // Clear error state
    setLastError(null);
    setFailedMessage(null);
    setMessages(messagesWithoutFailed);
    
    // Pass the correct messages explicitly to avoid closure issues
    sendMessage(messageToRetry, messagesWithoutFailed);
  }, [failedMessage, messages, sendMessage]);

  const clearMessages = useCallback(() => {
    setMessages([]);
  }, []);

  const confirmModelCreated = useCallback(() => {
    if (generatedModelId) {
      onModelCreated?.(generatedModelId);
    }
  }, [generatedModelId, onModelCreated]);

  return {
    messages,
    isLoading,
    isGenerating,
    generationStep,
    lastError,
    failedMessage,
    generatedModelData,
    generatedModelId,
    sendMessage,
    retryLastMessage,
    clearMessages,
    setMessages,
    confirmModelCreated,
  };
}
