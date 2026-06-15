---
name: HLS stream path resolution
description: Como resolver o caminho para os ficheiros HLS temporários de forma estável entre dev e prod.
---

O servidor esbuild bundla o código e corre de `dist/`, por isso `__dirname` aponta para o bundle, não para a source tree.

**Padrão correcto** (em `artifacts/api-server/src/lib/paths.ts`):
```typescript
const workspaceRoot = process.cwd().endsWith(path.join("artifacts", "api-server"))
  ? path.resolve(process.cwd(), "../..")
  : process.cwd();

export function getTempDir(): string {
  return path.resolve(workspaceRoot, "tmp", "streams");
}
```

**Why:** Em dev, `pnpm run dev` corre de `artifacts/api-server/`, por isso sobe 2 níveis para o workspaceRoot. Em prod, corre da raiz do workspace. Ambos resolvem para `{workspaceRoot}/tmp/streams`.

**How to apply:** Qualquer ficheiro que precise de caminhos runtime (uploads, temp files, etc.) deve usar este padrão de `workspaceRoot` em vez de `__dirname` ou `import.meta.url`.
