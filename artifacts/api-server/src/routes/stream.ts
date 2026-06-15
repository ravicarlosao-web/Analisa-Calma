import { Router, type IRouter } from "express";
import path from "path";
import fs from "fs";
import rateLimit from "express-rate-limit";
import {
  StartStreamBody,
  GetStreamStatusParams,
  StopStreamParams,
} from "@workspace/api-zod";
import {
  startStream,
  getSession,
  stopSession,
  touchSession,
  getStreamFileDir,
} from "../services/stream.service";

const router: IRouter = Router();

const startLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Demasiados pedidos. Aguarda um minuto antes de tentar novamente.", code: "RATE_LIMIT", timestamp: new Date().toISOString() },
});

const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
});

const YOUTUBE_URL_PATTERN =
  /^https?:\/\/(www\.)?(youtube\.com\/(watch\?v=|live\/)|youtu\.be\/)[a-zA-Z0-9_-]{11}/;

router.post("/stream/start", startLimiter, async (req, res): Promise<void> => {
  const parsed = StartStreamBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "URL inválido: " + parsed.error.issues[0]?.message,
      code: "INVALID_URL",
      timestamp: new Date().toISOString(),
    });
    return;
  }

  const { url } = parsed.data;

  if (!YOUTUBE_URL_PATTERN.test(url)) {
    res.status(400).json({
      error: "O link deve ser do YouTube (youtube.com ou youtu.be).",
      code: "INVALID_YOUTUBE_URL",
      timestamp: new Date().toISOString(),
    });
    return;
  }

  req.log.info({ url }, "Starting stream");

  const session = await startStream(url);

  res.json({
    sessionId: session.id,
    status: session.status,
    message: "A extrair informações da live...",
  });
});

router.get("/stream/:sessionId/status", generalLimiter, async (req, res): Promise<void> => {
  const params = GetStreamStatusParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "sessionId inválido", code: "INVALID_PARAMS", timestamp: new Date().toISOString() });
    return;
  }

  const { sessionId } = params.data;
  const session = getSession(sessionId);

  if (!session) {
    res.status(404).json({
      error: "Sessão não encontrada.",
      code: "SESSION_NOT_FOUND",
      timestamp: new Date().toISOString(),
    });
    return;
  }

  touchSession(sessionId);

  const streamUrl =
    session.status === "ready"
      ? `/api/stream/${sessionId}/playlist.m3u8`
      : null;

  res.json({
    sessionId: session.id,
    status: session.status,
    title: session.title,
    channel: session.channel,
    viewers: session.viewers,
    streamUrl,
    error: session.error,
  });
});

router.delete("/stream/:sessionId", generalLimiter, async (req, res): Promise<void> => {
  const params = StopStreamParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "sessionId inválido", code: "INVALID_PARAMS", timestamp: new Date().toISOString() });
    return;
  }

  const { sessionId } = params.data;

  if (!getSession(sessionId)) {
    res.status(404).json({
      error: "Sessão não encontrada.",
      code: "SESSION_NOT_FOUND",
      timestamp: new Date().toISOString(),
    });
    return;
  }

  req.log.info({ sessionId }, "Stopping stream");
  await stopSession(sessionId);

  res.json({ message: "Stream parado com sucesso." });
});

// Serve HLS playlist
router.get("/stream/:sessionId/playlist.m3u8", generalLimiter, (req, res): void => {
  const rawId = Array.isArray(req.params["sessionId"]) ? req.params["sessionId"][0] : req.params["sessionId"];
  if (!rawId || !getSession(rawId)) {
    res.status(404).json({ error: "Sessão não encontrada.", code: "SESSION_NOT_FOUND", timestamp: new Date().toISOString() });
    return;
  }

  const filePath = path.join(getStreamFileDir(rawId), "playlist.m3u8");
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: "Playlist ainda não disponível.", code: "NOT_READY", timestamp: new Date().toISOString() });
    return;
  }

  res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  res.sendFile(filePath);
});

// Serve HLS segments — using a named wildcard for Express 5
router.get("/stream/:sessionId/:segment", generalLimiter, (req, res): void => {
  const rawId = Array.isArray(req.params["sessionId"]) ? req.params["sessionId"][0] : req.params["sessionId"];
  const rawSeg = Array.isArray(req.params["segment"]) ? req.params["segment"][0] : req.params["segment"];

  if (!rawSeg || !rawSeg.endsWith(".ts")) {
    res.status(404).send("Not found");
    return;
  }

  if (!rawId || !getSession(rawId)) {
    res.status(404).send("Session not found");
    return;
  }

  const segName = path.basename(rawSeg);
  const filePath = path.join(getStreamFileDir(rawId), segName);

  if (!fs.existsSync(filePath)) {
    res.status(404).send("Segment not found");
    return;
  }

  res.setHeader("Content-Type", "video/MP2T");
  res.sendFile(filePath);
});

export default router;
