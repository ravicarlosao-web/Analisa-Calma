import path from "path";

const workspaceRoot = process.cwd().endsWith(path.join("artifacts", "api-server"))
  ? path.resolve(process.cwd(), "../..")
  : process.cwd();

export function getTempDir(): string {
  return path.resolve(workspaceRoot, "tmp", "streams");
}
