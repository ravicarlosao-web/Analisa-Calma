import { Router, type IRouter } from "express";
import { exec } from "child_process";
import fs from "fs";
import { HealthCheckResponse } from "@workspace/api-zod";
import { getAllSessions } from "../services/stream.service";
import { getTempDir } from "../lib/paths";

const router: IRouter = Router();

function checkCommand(cmd: string): Promise<boolean> {
  return new Promise((resolve) => {
    exec(cmd, (err) => resolve(!err));
  });
}

function checkTempDirWritable(): boolean {
  const dir = getTempDir();
  try {
    fs.mkdirSync(dir, { recursive: true });
    const testFile = `${dir}/.write_test`;
    fs.writeFileSync(testFile, "ok");
    fs.unlinkSync(testFile);
    return true;
  } catch {
    return false;
  }
}

router.get("/healthz", async (_req, res): Promise<void> => {
  const [ytdlpAvailable, ffmpegAvailable] = await Promise.all([
    checkCommand("yt-dlp --version"),
    checkCommand("ffmpeg -version"),
  ]);

  const tempDirWritable = checkTempDirWritable();
  const activeSessions = getAllSessions().filter((s) => s.status !== "stopped" && s.status !== "error");

  const data = HealthCheckResponse.parse({
    status: "ok",
    uptime: process.uptime(),
    activeStreams: activeSessions.length,
    ytdlpAvailable,
    ffmpegAvailable,
    tempDirWritable,
  });

  res.json(data);
});

export default router;
