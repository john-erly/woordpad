import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const levels = ["major", "minor", "patch"];

export function nextVersion(current, level = "patch") {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(current);
  if (!match) throw new Error(`Not a semantic version: ${current}`);
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (level === "major") return `${major + 1}.0.0`;
  if (level === "minor") return `${major}.${minor + 1}.0`;
  if (level === "patch") return `${major}.${minor}.${patch + 1}`;
  throw new Error(`Unknown level: ${level}`);
}

const level = process.argv[2] ?? "patch";
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  if (!levels.includes(level)) {
    console.error("Use major, minor, or patch");
    process.exit(1);
  }

  const versionPath = new URL("../src/lib/version.ts", import.meta.url);
  const packagePath = new URL("../package.json", import.meta.url);
  const versionText = readFileSync(versionPath, "utf8");
  const versionMatch = versionText.match(/APP_VERSION = "(\d+\.\d+\.\d+)"/);
  if (!versionMatch) {
    console.error("APP_VERSION was not found in src/lib/version.ts");
    process.exit(1);
  }

  const next = nextVersion(versionMatch[1], level);
  writeFileSync(versionPath, versionText.replace(/APP_VERSION = "\d+\.\d+\.\d+"/, `APP_VERSION = "${next}"`));

  const packageText = readFileSync(packagePath, "utf8");
  if (!/"version": "\d+\.\d+\.\d+"/.test(packageText)) {
    console.error('package.json has no "version"');
    process.exit(1);
  }
  writeFileSync(packagePath, packageText.replace(/"version": "\d+\.\d+\.\d+"/, `"version": "${next}"`));
  console.log(`App version ${next}`);
}
