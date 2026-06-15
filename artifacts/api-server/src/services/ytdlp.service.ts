import { spawn } from "child_process";
import { logger } from "../lib/logger";

export interface YtdlpResult {
  streamUrl: string;
  title: string;
  channel: string;
  viewers: number | null;
}

function parseYtdlpError(stderr: string): string {
  if (/This live event will begin/i.test(stderr)) {
    return "A live ainda não começou.";
  }
  if (/Video unavailable/i.test(stderr)) {
    return "Vídeo indisponível ou privado.";
  }
  if (/Sign in to confirm your age/i.test(stderr)) {
    return "Conteúdo com restrição de idade.";
  }
  if (/not available in your country/i.test(stderr) || /available in.*brazil/i.test(stderr) || /geo.?block/i.test(stderr)) {
    return "Este conteúdo está restrito ao Brasil 🇧🇷 mas o servidor não está em território brasileiro. Para resolver, faz deploy da app numa região do Brasil (e.g. Replit Deploy → São Paulo).";
  }
  if (/This is not a live stream/i.test(stderr) || /is not currently live/i.test(stderr)) {
    return "Este vídeo não é uma live em andamento.";
  }
  if (/live event.*ended/i.test(stderr) || /finished streaming/i.test(stderr)) {
    return "Esta live já terminou.";
  }
  return "Erro ao extrair informações da live. Verifica se o URL está correcto e se a live está em andamento.";
}

// Known install locations for yt-dlp when pip installs to .pythonlibs
const EXTRA_PATHS = [
  "/home/runner/workspace/.pythonlibs/bin",
  "/home/runner/.local/bin",
  "/usr/local/bin",
];

function buildEnv(): NodeJS.ProcessEnv {
  const existing = process.env["PATH"] ?? "";
  const extra = EXTRA_PATHS.join(":");
  return { ...process.env, PATH: `${extra}:${existing}` };
}

function runYtdlp(args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn("yt-dlp", args, {
      stdio: ["ignore", "pipe", "pipe"],
      env: buildEnv(),
    });
    let stdout = "";
    let stderr = "";

    const timer = setTimeout(() => {
      proc.kill("SIGKILL");
      reject(new Error("A extracção demorou demasiado. Tenta novamente."));
    }, timeoutMs);

    proc.stdout.on("data", (chunk: Buffer) => { stdout += chunk.toString(); });
    proc.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });

    proc.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0 && stdout.trim()) {
        resolve(stdout.trim());
      } else {
        logger.warn({ code, stderr: stderr.slice(0, 500) }, "yt-dlp exited with error");
        reject(new Error(parseYtdlpError(stderr)));
      }
    });

    proc.on("error", (err) => {
      clearTimeout(timer);
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        reject(new Error("yt-dlp não está instalado no servidor. Instala com: pip install yt-dlp"));
      } else {
        reject(err);
      }
    });
  });
}

async function retry<T>(fn: () => Promise<T>, attempts: number): Promise<T> {
  let lastErr: Error = new Error("Unknown error");
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err as Error;
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
      }
    }
  }
  throw lastErr;
}

export async function extractStreamUrl(youtubeUrl: string): Promise<YtdlpResult> {
  const getUrl = () =>
    runYtdlp(
      [
        "--no-warnings",
        "--get-url",
        "-f",
        "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best",
        youtubeUrl,
      ],
      30_000,
    );

  const streamUrl = await retry(getUrl, 3);

  let title = "Live";
  let channel = "Desconhecido";
  let viewers: number | null = null;

  try {
    const meta = await runYtdlp(
      [
        "--no-warnings",
        "--print",
        "%(title)s\n%(uploader)s\n%(concurrent_view_count)s",
        youtubeUrl,
      ],
      20_000,
    );
    const parts = meta.split("\n").map((s) => s.trim());
    if (parts[0]) title = parts[0];
    if (parts[1]) channel = parts[1];
    const v = parseInt(parts[2] ?? "", 10);
    if (!isNaN(v)) viewers = v;
  } catch (err) {
    logger.warn({ err }, "Failed to extract live metadata — continuing with defaults");
  }

  return { streamUrl, title, channel, viewers };
}

export async function isYtdlpAvailable(): Promise<boolean> {
  try {
    await runYtdlp(["--version"], 5_000);
    return true;
  } catch {
    return false;
  }
}
