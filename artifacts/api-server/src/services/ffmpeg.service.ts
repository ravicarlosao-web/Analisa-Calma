import ffmpeg from "fluent-ffmpeg";
import fs from "fs";
import path from "path";
import { EventEmitter } from "events";
import { logger } from "../lib/logger";
import { getTempDir } from "../lib/paths";

export interface FfmpegProcess {
  emitter: EventEmitter;
  command: ffmpeg.FfmpegCommand | null;
  pid: number | null;
}

const activeProcesses = new Map<string, FfmpegProcess>();

function waitForReady(playlistPath: string, intervalMs = 500, timeoutMs = 120_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      try {
        if (fs.existsSync(playlistPath)) {
          const content = fs.readFileSync(playlistPath, "utf8");
          const segmentCount = (content.match(/\.ts/g) ?? []).length;
          if (segmentCount >= 2) {
            resolve();
            return;
          }
        }
      } catch {
        // ignore read errors during startup
      }
      if (Date.now() - start > timeoutMs) {
        reject(new Error("Tempo limite excedido ao aguardar pelo stream."));
        return;
      }
      setTimeout(check, intervalMs);
    };
    check();
  });
}

export async function startHlsStream(sessionId: string, inputUrl: string): Promise<FfmpegProcess> {
  const outputDir = path.join(getTempDir(), sessionId);
  fs.mkdirSync(outputDir, { recursive: true });

  const playlistPath = path.join(outputDir, "playlist.m3u8");
  const segmentPattern = path.join(outputDir, "segment_%03d.ts");

  const emitter = new EventEmitter();
  const proc: FfmpegProcess = { emitter, command: null, pid: null };
  activeProcesses.set(sessionId, proc);

  emitter.emit("starting");

  const command = ffmpeg(inputUrl)
    .inputOptions(["-re"])
    .videoCodec("copy")
    .audioCodec("aac")
    .audioBitrate("128k")
    .outputOptions([
      "-f hls",
      "-hls_time 4",
      "-hls_list_size 10",
      "-hls_flags delete_segments+append_list",
      `-hls_segment_filename ${segmentPattern}`,
    ])
    .output(playlistPath);

  proc.command = command;

  command.on("start", (cmdline: string) => {
    logger.info({ sessionId, cmdline: cmdline.slice(0, 200) }, "ffmpeg started");
  });

  command.on("error", (err: Error) => {
    logger.error({ sessionId, err: err.message }, "ffmpeg error");
    emitter.emit("error", new Error(`Erro no processo de re-stream: ${err.message}`));
    activeProcesses.delete(sessionId);
  });

  command.on("end", () => {
    logger.info({ sessionId }, "ffmpeg stream ended");
    emitter.emit("end");
    activeProcesses.delete(sessionId);
  });

  command.run();

  waitForReady(playlistPath)
    .then(() => emitter.emit("ready"))
    .catch((err) => emitter.emit("error", err));

  return proc;
}

export async function stopHlsStream(sessionId: string): Promise<void> {
  const proc = activeProcesses.get(sessionId);
  if (proc?.command) {
    try {
      proc.command.kill("SIGKILL");
    } catch {
      // already stopped
    }
  }
  activeProcesses.delete(sessionId);

  await new Promise((r) => setTimeout(r, 1000));

  const outputDir = path.join(getTempDir(), sessionId);
  try {
    fs.rmSync(outputDir, { recursive: true, force: true });
  } catch (err) {
    logger.warn({ sessionId, err }, "Failed to remove temp dir");
  }
}

export async function isFfmpegAvailable(): Promise<boolean> {
  return new Promise((resolve) => {
    ffmpeg.getAvailableCodecs((err) => resolve(!err));
  });
}
