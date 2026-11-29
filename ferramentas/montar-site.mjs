/* Monta a pasta "dist" que a Cloudflare publica:
   o site público (copiado como está) + o painel React compilado em dist/administrador. */
import { cpSync, rmSync, mkdirSync } from "node:fs";
import { execSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(raiz, "dist");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);

for (const item of ["index.html", "manifest.webmanifest", "_headers", "estilos", "scripts", "imagens"]) {
  cpSync(join(raiz, item), join(dist, item), { recursive: true });
}

execSync("npm --prefix painel run build -- --outDir ../dist/administrador --emptyOutDir", { stdio: "inherit", cwd: raiz });

console.log("\nPronto: a pasta dist/ tem o site e o painel (dist/administrador).");
