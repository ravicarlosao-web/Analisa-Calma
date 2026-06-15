import React from 'react';
import { useHealthCheck } from '@workspace/api-client-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export function HealthIndicator() {
  const { data: health, isError } = useHealthCheck({
    query: {
      refetchInterval: 30000,
    }
  });

  const isHealthy = health?.ytdlpAvailable && health?.ffmpegAvailable && !isError;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="fixed bottom-4 right-4 flex items-center gap-2 px-3 py-1.5 rounded-full bg-card border border-border shadow-sm text-xs text-muted-foreground font-mono cursor-help">
          <div className={`w-2 h-2 rounded-full ${isHealthy ? 'bg-green-500' : 'bg-destructive'}`} />
          <span>Server Status</span>
        </div>
      </TooltipTrigger>
      <TooltipContent side="top" align="end" className="text-xs">
        {isError ? (
          <div className="text-destructive">Não foi possível ligar ao servidor.</div>
        ) : !health ? (
          <div>A verificar estado...</div>
        ) : (
          <div className="space-y-1">
            <div>Uptime: {Math.floor(health.uptime / 60)}m</div>
            <div>Streams ativos: {health.activeStreams}</div>
            <div className={health.ytdlpAvailable ? 'text-green-500' : 'text-destructive'}>
              yt-dlp: {health.ytdlpAvailable ? 'OK' : 'Falha'}
            </div>
            <div className={health.ffmpegAvailable ? 'text-green-500' : 'text-destructive'}>
              ffmpeg: {health.ffmpegAvailable ? 'OK' : 'Falha'}
            </div>
          </div>
        )}
      </TooltipContent>
    </Tooltip>
  );
}
