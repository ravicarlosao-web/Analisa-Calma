---
name: StreamBR no-db pattern
description: api-server tem @workspace/db como dependência mas este projecto não usa base de dados — importar db causaria crash imediato por falta de DATABASE_URL.
---

O `artifacts/api-server/package.json` inclui `"@workspace/db": "workspace:*"` como dependência herdada do template. A `lib/db/src/index.ts` faz `throw new Error("DATABASE_URL must be set...")` no topo do módulo.

**Regra:** Nunca importar de `@workspace/db` no api-server enquanto este projecto não tiver base de dados. As sessões de stream são geridas num `Map` em memória em `stream.service.ts`.

**Why:** Importar db causaria crash ao arranque com "DATABASE_URL must be set". O projecto StreamBR não precisa de persistência — as sessões são efémeras.

**How to apply:** Se no futuro for necessária persistência (histórico de streams, etc.), provisionar base de dados primeiro com `createDatabase()`, depois importar db nos routes.
