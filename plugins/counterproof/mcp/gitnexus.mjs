import { spawn } from "node:child_process";

const serveur = spawn("gitnexus", ["mcp"], { stdio: "inherit", shell: process.platform === "win32" });

serveur.on("error", () => {
  process.stderr.write("gitnexus is not installed: npm install -g gitnexus\n");
  process.exitCode = 1;
});
serveur.on("exit", (code) => {
  process.exitCode ??= code ?? 1;
});
