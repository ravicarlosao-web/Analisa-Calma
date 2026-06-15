import { v4 as uuidv4 } from "uuid";
import { logger } from "../lib/logger";
import { extractStreamUrl } from "./ytdlp.service";
import { startHlsStream, stopHlsStream } from "./ffmpeg.service";
import { getTempDir } from "../lib/paths";
import path from "path";

export type StreamStatus = "extracting" | "starting" | "ready" | "error" | "stopped";

export interface StreamSession {
  id: string;
  youtubeUrl: string;
  status: StreamStatus;
  title: string | null;
  channel: string | null;
  viewers: number | null;
  error: string | null;
  startedAt: Date;
  lastAccessedAt: Date;
  ffmpegPid: number | null;
}

const sessions = new Map<string, StreamSession>();

export function getAllSessions(): StreamSession[] {
  return Array.from(sessions.values());
}

export function getSession(sessionId: string): StreamSession | null {
  return sessions.get(sessionId) ?? null;
}

export function touchSession(sessionId: string): void {
  const session = sessions.get(sessionId);
  if (session) {
    session.lastAccessedAt = new Date();
  }
}

export async function stopSession(sessionId: string): Promise<void> {
  const session = sessions.get(sessionId);
  if (!session) return;

  session.status = "stopped";
  sessions.delete(sessionId);

  try {
    await stopHlsStream(sessionId);
  } catch (err) {
    logger.warn({ sessionId, err }, "Error while stopping HLS stream");
  }
}

export async function startStream(youtubeUrl: string): Promise<StreamSession> {
  // Enforce limit of 1 active stream at a time
  for (const [id] of sessions) {
    logger.info({ id }, "Stopping existing stream before starting new one");
    await stopSession(id);
  }

  const sessionId = uuidv4();
  const session: StreamSession = {
    id: sessionId,
    youtubeUrl,
    status: "extracting",
    title: null,
    channel: null,
    viewers: null,
    error: null,
    startedAt: new Date(),
    lastAccessedAt: new Date(),
    ffmpegPid: null,
  };

  sessions.set(sessionId, session);
  logger.info({ sessionId, youtubeUrl }, "Starting stream session");

  // Run extraction + ffmpeg asynchronously
  (async () => {
    try {
      const { streamUrl, title, channel, viewers } = await extractStreamUrl(youtubeUrl);

      const current = sessions.get(sessionId);
      if (!current || current.status === "stopped") return;

      current.title = title;
      current.channel = channel;
      current.viewers = viewers;
      current.status = "starting";

      logger.info({ sessionId, title }, "Extraction complete, starting ffmpeg");

      const proc = await startHlsStream(sessionId, streamUrl);

      proc.emitter.on("ready", () => {
        const s = sessions.get(sessionId);
        if (s) {
          s.status = "ready";
          logger.info({ sessionId }, "Stream is ready");
        }
      });

      proc.emitter.on("error", (err: Error) => {
        const s = sessions.get(sessionId);
        if (s) {
          s.status = "error";
          s.error = err.message;
          logger.error({ sessionId, err: err.message }, "Stream error");
        }
      });

      proc.emitter.on("end", () => {
        const s = sessions.get(sessionId);
        if (s && s.status === "ready") {
          s.status = "error";
          s.error = "A live terminou.";
        }
        sessions.delete(sessionId);
      });

    } catch (err) {
      const s = sessions.get(sessionId);
      if (s) {
        s.status = "error";
        s.error = (err as Error).message;
        logger.error({ sessionId, err: (err as Error).message }, "Stream start failed");
      }
    }
  })();

  return session;
}

export function getStreamFileDir(sessionId: string): string {
  return path.join(getTempDir(), sessionId);
}
