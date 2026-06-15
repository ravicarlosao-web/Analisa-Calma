import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { Loader2 } from 'lucide-react';
import { useStreamStore } from '../stores/streamStore';

export function Player() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamUrl = useStreamStore((s) => s.streamUrl);
  const status = useStreamStore((s) => s.status);
  
  const [isBuffering, setIsBuffering] = useState(true);
  const [fatalError, setFatalError] = useState<string | null>(null);

  useEffect(() => {
    if (status !== 'ready' || !streamUrl || !videoRef.current) return;

    let hls: Hls | null = null;
    let retryCount = 0;

    const initPlayer = () => {
      setFatalError(null);
      
      if (Hls.isSupported()) {
        hls = new Hls({
          enableWorker: true,
          lowLatencyMode: true,
          backBufferLength: 90,
          maxBufferLength: 30,
          liveSyncDurationCount: 3,
          liveMaxLatencyDurationCount: 10,
        });

        hls.loadSource(streamUrl);
        hls.attachMedia(videoRef.current!);

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          setIsBuffering(false);
          videoRef.current?.play().catch(() => {});
        });

        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) {
            switch (data.type) {
              case Hls.ErrorTypes.NETWORK_ERROR:
                if (retryCount < 3) {
                  retryCount++;
                  hls?.startLoad();
                } else {
                  setFatalError("Não foi possível reproduzir o stream. Para e reinicia.");
                }
                break;
              case Hls.ErrorTypes.MEDIA_ERROR:
                hls?.recoverMediaError();
                break;
              default:
                hls?.destroy();
                setFatalError("Não foi possível reproduzir o stream. Para e reinicia.");
                break;
            }
          }
        });
      } else if (videoRef.current!.canPlayType('application/vnd.apple.mpegurl')) {
        // Safari fallback
        videoRef.current!.src = streamUrl;
        videoRef.current!.addEventListener('loadedmetadata', () => {
          setIsBuffering(false);
          videoRef.current?.play().catch(() => {});
        });
        videoRef.current!.addEventListener('error', () => {
          setFatalError("Não foi possível reproduzir o stream. Para e reinicia.");
        });
      }
    };

    initPlayer();

    return () => {
      if (hls) {
        hls.destroy();
      }
    };
  }, [streamUrl, status]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (status !== 'ready' || !videoRef.current) return;
      
      // Ignore if typing in an input
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') {
        return;
      }

      switch (e.key.toLowerCase()) {
        case ' ':
          e.preventDefault();
          if (videoRef.current.paused) videoRef.current.play();
          else videoRef.current.pause();
          break;
        case 'f':
          e.preventDefault();
          if (document.fullscreenElement) {
            document.exitFullscreen();
          } else {
            videoRef.current.requestFullscreen();
          }
          break;
        case 'm':
          e.preventDefault();
          videoRef.current.muted = !videoRef.current.muted;
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [status]);

  if (status !== 'ready') return null;

  return (
    <div className="relative w-full aspect-video bg-black rounded-lg overflow-hidden border border-border group shadow-xl">
      {fatalError ? (
        <div className="absolute inset-0 flex items-center justify-center bg-black/80 text-destructive text-sm font-medium z-20">
          {fatalError}
        </div>
      ) : isBuffering ? (
        <div className="absolute inset-0 flex items-center justify-center bg-black/50 z-20">
          <Loader2 className="w-8 h-8 text-primary animate-spin" />
        </div>
      ) : null}

      <div className="absolute top-4 left-4 z-20 flex items-center gap-2 px-2 py-1 bg-black/60 backdrop-blur-sm rounded text-xs font-bold text-destructive uppercase tracking-wider border border-destructive/20 opacity-0 group-hover:opacity-100 transition-opacity">
        <div className="w-2 h-2 rounded-full bg-destructive animate-pulse" />
        AO VIVO
      </div>

      <video
        ref={videoRef}
        className="w-full h-full object-contain"
        controls
        playsInline
        onWaiting={() => setIsBuffering(true)}
        onPlaying={() => setIsBuffering(false)}
      />
    </div>
  );
}
