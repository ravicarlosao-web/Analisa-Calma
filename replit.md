# StreamBR

Plataforma pessoal de re-stream de lives do YouTube. Cola um link de uma live, o servidor extrai o stream com yt-dlp, re-encoda com ffmpeg para HLS, e serve directamente no browser via hls.js.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — correr o servidor API (porta 5000 em dev, 8080 em prod)
- `pnpm --filter @workspace/streambr run dev` — correr o frontend React
- `pnpm run typecheck` — typecheck completo de todos os packages
- `pnpm run build` — typecheck + build de todos os packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerar hooks e schemas Zod a partir da spec OpenAPI
- **Sem base de dados** — sessões de stream geridas em memória (Map)

## Dependências do Sistema (obrigatórias no servidor)

```bash
pip install yt-dlp          # Extracção de streams do YouTube
apt-get install -y ffmpeg   # Re-encoding HLS
```

O endpoint `/api/healthz` verifica se ambos estão disponíveis e devolve `ytdlpAvailable` e `ffmpegAvailable`.

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5 + fluent-ffmpeg + yt-dlp (via child_process.spawn)
- Frontend: React 18 + Vite + hls.js + Zustand + TanStack Query
- HLS: ffmpeg gera segmentos `.ts` e `playlist.m3u8` em `tmp/streams/{sessionId}/`
- Build: esbuild (CJS bundle)

## Where things live

- `lib/api-spec/openapi.yaml` — Contrato OpenAPI (source of truth)
- `lib/api-client-react/src/generated/` — Hooks React Query gerados pelo Orval
- `lib/api-zod/src/generated/` — Schemas Zod gerados pelo Orval
- `artifacts/api-server/src/services/` — Serviços: ytdlp, ffmpeg, stream (sessions), cleanup
- `artifacts/api-server/src/routes/stream.ts` — Rotas da API de stream
- `artifacts/streambr/src/` — Frontend React (store, player, status)
- `tmp/streams/{sessionId}/` — Ficheiros HLS temporários (gitignored)

## Architecture decisions

- **Sem base de dados**: As sessões de stream são efémeras e só precisam de existir enquanto o stream está activo. Map em memória é suficiente e elimina a dependência de DATABASE_URL.
- **1 stream de cada vez**: Por ser uso pessoal, ao iniciar um novo stream o anterior é parado automaticamente.
- **yt-dlp via child_process.spawn**: Mais fiável e simples do que yt-dlp-wrap para este caso de uso.
- **HLS via fluent-ffmpeg**: `ffmpeg -c:v copy -c:a aac -f hls -hls_flags delete_segments+append_list`
- **Polling no frontend**: setInterval manual em vez de react-query refetchInterval para controlo preciso do ciclo de vida.

## Product

- Cola URL de live do YouTube → extrai stream → re-encoda HLS → reproduz no browser
- Player com hls.js, badge "AO VIVO", metadados da live (título, canal, viewers)
- Indicador de saúde do servidor (yt-dlp + ffmpeg disponíveis)
- Persistência de sessionId em localStorage para retomar após refresh
- Limpeza automática de sessões idle há mais de 1 hora (a cada 30 minutos)

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- **yt-dlp e ffmpeg devem estar instalados no servidor** — a app não funciona sem eles. O `healthz` mostra o estado.
- **@workspace/db está em package.json do api-server mas não deve ser importado** — não há DATABASE_URL neste projecto; importar db causaria crash ao arranque.
- **Express 5 wildcards**: usar `/:param` em vez de `/*`. Rotas de segmentos HLS usam `/:sessionId/:segment`.
- **esbuild bundle**: `fluent-ffmpeg` é pure JS e bundla correctamente. Dependências nativas (.node) estão na lista `external`.
- **Temp dir**: resolvido relativamente ao workspaceRoot para ser estável entre dev e prod.

## Pointers

- Ver `pnpm-workspace` skill para estrutura do workspace, TypeScript e detalhes de packages
