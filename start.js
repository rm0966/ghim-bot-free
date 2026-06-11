import { spawn } from "child_process";
import { fileURLToPath } from "url";
import path from "path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function run(label, file) {
  const proc = spawn("node", [file], {
    stdio: "inherit",
    env: process.env,
    cwd: __dirname,
  });
  proc.on("exit", (code) => {
    console.error(`[${label}] exited with code ${code}`);
    process.exit(code ?? 1);
  });
  return proc;
}

run("bot", "bot.js");
run("dashboard", "dashboard/server.js");
