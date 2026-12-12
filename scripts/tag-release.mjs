import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const gitConfig = ["-c", "user.name=Grok", "-c", "user.email=grok-export@users.noreply.github.com"];

function git(args) {
  execFileSync("git", [...gitConfig, ...args], {
    cwd: process.cwd(),
    stdio: "inherit",
  });
}

function gitText(args) {
  return execFileSync("git", args, {
    cwd: process.cwd(),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

const versionText = readFileSync(join(process.cwd(), "src/lib/version.ts"), "utf8");
const match = versionText.match(/APP_VERSION = "(\d+\.\d+\.\d+)"/);
if (!match) {
  console.error("APP_VERSION was not found in src/lib/version.ts");
  process.exit(1);
}
const tag = `v${match[1]}`;

try {
  gitText(["rev-parse", "--is-inside-work-tree"]);
  const existing = gitText(["tag", "-l", tag]);
  if (existing === tag) {
    console.log(`Tag ${tag} already exists`);
  } else {
    git(["add", "--", "src/lib/version.ts", "package.json"]);
    const staged = gitText(["diff", "--cached", "--name-only"]);
    if (staged) git(["commit", "-m", tag]);
    git(["tag", "-a", tag, "-m", tag]);
    console.log(`Tagged ${tag}`);
  }
} catch (error) {
  try {
    gitText(["reset", "HEAD"]);
  } catch {
    // No commit to unstage against.
  }
  const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
  console.warn(`Version tag skipped: ${message}`);
}
