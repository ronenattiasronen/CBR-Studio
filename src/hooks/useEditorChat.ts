import { useState, useCallback } from 'react';
import { supabase } from '@/lib/supabase';

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

interface ExecutedAction {
  tool: string;
  args: any;
  results: Array<{ success: boolean; id?: string; error?: string }>;
}

interface UseEditorChatOptions {
  modelId: string;
  context: string;
  onError?: (error: string) => void;
  onDataChanged?: () => void;
}

const EDITOR_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/chat-editor`;

export function useEditorChat({ modelId, context, onError, onDataChanged }: UseEditorChatOptions) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [failedMessage, setFailedMessage] = useState<string | null>(null);
  const [lastActions, setLastActions] = useState<ExecutedAction[]>([]);

  const sendMessage = useCallback(async (content: string, customMessages?: Message[]) => {
    const userMessage: Message = { role: 'user', content };
    setMessages(prev => [...prev, userMessage]);
    setIsLoading(true);
    setLastError(null);
    setFailedMessage(null);
    setLastActions([]);

    const messagesToSend = customMessages ?? messages;

    try {
      const resp = await fetch(EDITOR_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
        },
        body: JSON.stringify({ 
          messages: [...messagesToSend, userMessage],
          modelId,
          context,
        }),
      });

      if (!resp.ok) {
        const errorData = await resp.json().catch(() => ({}));
        throw new Error(errorData.error || `Request failed: ${resp.status}`);
      }

      const data = await resp.json();
      
      // Add assistant response
      if (data.content) {
        setMessages(prev => [...prev, { role: 'assistant', content: data.content }]);
      }
      
      // Track executed actions
      if (data.executedActions && data.executedActions.length > 0) {
        setLastActions(data.executedActions);
        // Notify parent to refresh data
        onDataChanged?.();
      }

    } catch (error) {
      console.error('Editor chat error:', error);
      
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
  }, [messages, modelId, context, onError, onDataChanged]);

  const retryLastMessage = useCallback(() => {
    if (!failedMessage) return;
    
    const messageToRetry = failedMessage;
    const messagesWithoutFailed = messages.slice(0, -1);
    
    setLastError(null);
    setFailedMessage(null);
    setMessages(messagesWithoutFailed);
    
    sendMessage(messageToRetry, messagesWithoutFailed);
  }, [failedMessage, messages, sendMessage]);

  const clearMessages = useCallback(() => {
    setMessages([]);
    setLastActions([]);
  }, []);

  return {
    messages,
    isLoading,
    lastError,
    failedMessage,
    lastActions,
    sendMessage,
    retryLastMessage,
    clearMessages,
    setMessages,
  };
}
