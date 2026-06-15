import React, { useEffect, useState, useRef } from 'react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, Play, Square, AlertCircle, Users } from 'lucide-react';

import { Form, FormControl, FormField, FormItem, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';

import { useStreamStore } from '../stores/streamStore';
import { Player } from '../components/player';
import { HealthIndicator } from '../components/health-indicator';
import { useStartStream, useStopStream, getStreamStatus } from '@workspace/api-client-react';

const youtubeUrlSchema = z.object({
  url: z.string().url().refine(
    (url) => /^https?:\/\/(www\.)?(youtube\.com\/(watch\?v=|live\/)|youtu\.be\/)[a-zA-Z0-9_-]{11}/.test(url),
    { message: "O link deve ser do YouTube (youtube.com ou youtu.be)." }
  )
});

export default function Home() {
  const store = useStreamStore();
  const startStream = useStartStream();
  const stopStream = useStopStream();
  const [showSuccessCard, setShowSuccessCard] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const form = useForm<z.infer<typeof youtubeUrlSchema>>({
    resolver: zodResolver(youtubeUrlSchema),
    defaultValues: { url: '' },
  });

  // Global paste handler
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
        return;
      }
      
      const text = e.clipboardData?.getData('text');
      if (text) {
        form.setValue('url', text);
        inputRef.current?.focus();
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [form]);

  // Request notifications
  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }, []);

  // Poll status when not ready
  useEffect(() => {
    if (!store.sessionId || store.status === 'ready' || store.status === 'error') return;

    const interval = setInterval(async () => {
      try {
        const data = await getStreamStatus(store.sessionId!);
        store.setSession({
          status: data.status,
          title: data.title,
          channel: data.channel,
          viewers: data.viewers,
          streamUrl: data.streamUrl,
          error: data.error,
        });

        if (data.status === 'ready') {
          setShowSuccessCard(true);
          setTimeout(() => setShowSuccessCard(false), 3000);
          
          if ('Notification' in window && Notification.permission === 'granted') {
            new Notification('StreamBR', { body: 'O stream está pronto!' });
          }
        }
      } catch (err) {
        store.setSession({ status: 'error', error: "Não foi possível ligar ao servidor." });
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [store.sessionId, store.status, store.setSession]);

  // Update viewers count
  useEffect(() => {
    if (store.status !== 'ready' || !store.sessionId) return;
    
    const interval = setInterval(async () => {
      try {
        const data = await getStreamStatus(store.sessionId!);
        if (data.status === 'ready') {
          store.setSession({ viewers: data.viewers });
        }
      } catch (err) {}
    }, 60000);

    return () => clearInterval(interval);
  }, [store.status, store.sessionId, store.setSession]);

  // 2 minute timeout for starting
  useEffect(() => {
    if ((store.status === 'extracting' || store.status === 'starting') && store.sessionId) {
      const timeout = setTimeout(() => {
        store.setSession({ status: 'error', error: "Tempo de espera excedido. Tenta novamente." });
      }, 120000);
      return () => clearTimeout(timeout);
    }
  }, [store.status, store.sessionId, store.setSession]);

  // Resume session on mount
  useEffect(() => {
    const resumeSession = async () => {
      if (store.sessionId && store.status !== 'idle') {
        try {
          const data = await getStreamStatus(store.sessionId);
          store.setSession({
            status: data.status,
            title: data.title,
            channel: data.channel,
            viewers: data.viewers,
            streamUrl: data.streamUrl,
            error: data.error,
          });
        } catch (err) {
          store.reset();
        }
      }
    };
    resumeSession();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Only run once on mount

  const onSubmit = async (values: z.infer<typeof youtubeUrlSchema>) => {
    if (store.status !== 'idle' && store.status !== 'error') return;

    store.setSession({ status: 'extracting', error: null });
    try {
      const res = await startStream.mutateAsync({ data: { url: values.url } });
      store.setSession({ sessionId: res.sessionId, status: res.status as any });
    } catch (err: any) {
      store.setSession({ 
        status: 'error', 
        error: err.error?.error || "Não foi possível ligar ao servidor." 
      });
    }
  };

  const handleStop = async () => {
    if (store.sessionId) {
      try {
        await stopStream.mutateAsync({ sessionId: store.sessionId });
      } catch (err) {}
    }
    store.reset();
    form.reset();
  };

  const isFormDisabled = store.status !== 'idle' && store.status !== 'error';

  return (
    <div className="min-h-[100dvh] w-full flex flex-col items-center pt-16 px-4 md:px-8 max-w-5xl mx-auto space-y-8">
      
      <div className={`w-full transition-all duration-500 ease-in-out ${store.status === 'ready' ? 'opacity-30 hover:opacity-100' : 'opacity-100'}`}>
        <h1 className="text-2xl font-bold mb-6 tracking-tight text-center font-mono">
          <span className="text-destructive">Stream</span>BR
        </h1>
        
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="w-full flex gap-3">
            <FormField
              control={form.control}
              name="url"
              render={({ field }) => (
                <FormItem className="flex-1">
                  <FormControl>
                    <Input 
                      {...field} 
                      placeholder="Cola o URL da live do YouTube..." 
                      className="font-mono bg-card"
                      disabled={isFormDisabled}
                      ref={inputRef}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {store.status === 'idle' || store.status === 'error' ? (
              <Button type="submit" disabled={isFormDisabled || !form.watch('url')} className="w-40 min-h-[44px]">
                <Play className="w-4 h-4 mr-2 fill-current" />
                Iniciar
              </Button>
            ) : (
              <Button type="button" variant="destructive" onClick={handleStop} className="w-40 min-h-[44px]">
                {store.status === 'extracting' || store.status === 'starting' ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Square className="w-4 h-4 mr-2 fill-current" />
                )}
                Parar
              </Button>
            )}
          </form>
        </Form>
      </div>

      <div className="w-full">
        {store.status === 'extracting' && (
          <Card className="p-6 bg-card border-border flex items-center justify-center gap-4 text-muted-foreground animate-in fade-in zoom-in-95 duration-300">
            <Loader2 className="w-5 h-5 animate-spin text-primary" />
            <span className="font-mono text-sm">A extrair informações da live do YouTube...</span>
          </Card>
        )}

        {store.status === 'starting' && (
          <Card className="p-6 bg-card border-border space-y-4 animate-in fade-in zoom-in-95 duration-300">
            <div className="flex justify-between text-sm font-mono text-muted-foreground">
              <span>A preparar o stream...</span>
              <span>Até 30s</span>
            </div>
            <Progress value={null} className="h-1 bg-secondary [&>div]:bg-primary" />
          </Card>
        )}

        {store.status === 'error' && (
          <Card className="p-6 bg-destructive/10 border-destructive/20 flex flex-col items-center text-center space-y-4 animate-in fade-in zoom-in-95 duration-300">
            <AlertCircle className="w-8 h-8 text-destructive" />
            <p className="text-sm font-medium text-destructive-foreground">
              {store.error || "Ocorreu um erro desconhecido."}
            </p>
            <Button variant="outline" size="sm" onClick={() => store.reset()}>Tentar novamente</Button>
          </Card>
        )}

        {(store.status === 'ready' && showSuccessCard) && (
          <Card className="p-4 bg-card border-border flex justify-between items-center animate-out fade-out zoom-out-95 delay-2000 duration-1000 fill-mode-forwards mb-4">
            <div className="flex flex-col">
              <span className="font-medium text-foreground">{store.title}</span>
              <span className="text-xs text-muted-foreground">{store.channel}</span>
            </div>
            {store.viewers != null && (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-secondary px-2 py-1 rounded">
                <Users className="w-3 h-3" />
                {store.viewers.toLocaleString('pt-PT')}
              </div>
            )}
          </Card>
        )}

        <Player />
      </div>

      <HealthIndicator />
    </div>
  );
}
