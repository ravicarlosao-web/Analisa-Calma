import cron from "node-cron";
import fs from "fs";
import path from "path";
import { logger } from "../lib/logger";
import { getAllSessions, stopSession } from "./stream.service";
import { getTempDir } from "../lib/paths";

const IDLE_TIMEOUT_MS = 60 * 60 * 1000; // 1 hour

async function runCleanup(): Promise<void> {
  const now = Date.now();
  const sessions = getAllSessions();

  for (const session of sessions) {
    const idleMs = now - session.lastAccessedAt.getTime();
    if (idleMs > IDLE_TIMEOUT_MS) {
      logger.info({ sessionId: session.id, idleMs }, "Cleaning up idle session");
      await stopSession(session.id);
    }
  }

  // Clean up orphaned directories with no corresponding session
  const activeIds = new Set(sessions.map((s) => s.id));
  const tempDir = getTempDir();

  try {
    if (!fs.existsSync(tempDir)) return;
    const entries = fs.readdirSync(tempDir);
    for (const entry of entries) {
      if (!activeIds.has(entry)) {
        const dirPath = path.join(tempDir, entry);
        try {
          fs.rmSync(dirPath, { recursive: true, force: true });
          logger.info({ dir: dirPath }, "Removed orphaned temp directory");
        } catch (err) {
          logger.warn({ dir: dirPath, err }, "Failed to remove orphaned temp dir");
        }
      }
    }
  } catch (err) {
    logger.warn({ err }, "Error scanning temp dir during cleanup");
  }
}

export function startCleanupScheduler(): void {
  const intervalMinutes = parseInt(process.env["CLEANUP_INTERVAL_MINUTES"] ?? "30", 10);
  const cronExpr = `*/${intervalMinutes} * * * *`;

  cron.schedule(cronExpr, () => {
    logger.info("Running scheduled stream cleanup");
    runCleanup().catch((err) => logger.error({ err }, "Cleanup error"));
  });

  logger.info({ intervalMinutes }, "Cleanup scheduler started");
}
