/**
 * `tutti-ai update` — self-update the CLI and core packages to latest.
 *
 * Detects npm or yarn, runs the appropriate install command to pull
 * the latest versions of @tuttiai/* packages, and prints a before/after
 * version comparison.
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import chalk from "chalk";
import ora from "ora";
import { runPackageManager } from "../package-manager.js";
import type { PackageManager } from "../package-manager.js";

const TUTTI_PACKAGES = [
  "@tuttiai/core",
  "@tuttiai/cli",
  "@tuttiai/types",
  "@tuttiai/server",
  "@tuttiai/filesystem",
  "@tuttiai/github",
  "@tuttiai/playwright",
  "@tuttiai/mcp",
  "@tuttiai/web",
  "@tuttiai/sandbox",
  "@tuttiai/rag",
];

function getInstalledVersion(pkg: string): string | null {
  try {
    const result = runPackageManager("npm", ["list", pkg, "--depth=0", "--json"], { capture: true });
    if (!result.ok) return null;
    const out = result.stdout;
    const data = JSON.parse(out) as { dependencies?: Record<string, { version?: string }> };
    const deps = data.dependencies;
    if (!deps) return null;
    for (const [name, info] of Object.entries(deps)) {
      if (name === pkg && info.version) return info.version;
    }
    return null;
  } catch {
    return null;
  }
}

function getLatestVersion(pkg: string): string | null {
  const result = runPackageManager("npm", ["view", pkg, "version"], { capture: true });
  if (!result.ok) return null;
  const version = result.stdout.trim();
  return version === "" ? null : version;
}

function detectPackageManager(): PackageManager {
  const cwd = process.cwd();
  if (existsSync(resolve(cwd, "yarn.lock"))) return "yarn";
  if (existsSync(resolve(cwd, "pnpm-lock.yaml"))) return "pnpm";
  return "npm";
}

function isGlobalInstall(): boolean {
  const result = runPackageManager("npm", ["prefix", "-g"], { capture: true });
  if (!result.ok) return false;
  const globalPrefix = result.stdout.trim();
  return globalPrefix !== "" && (process.argv[1]?.startsWith(globalPrefix) ?? false);
}

export function updateCommand(): void {
  console.log();
  console.log(chalk.cyan.bold("  Tutti Update"));
  console.log();

  // 1. Check for CLI update (global install)
  const spinner = ora("Checking for updates...").start();

  const cliCurrent = getInstalledVersion("@tuttiai/cli") ?? "unknown";
  const cliLatest = getLatestVersion("@tuttiai/cli");

  spinner.stop();

  if (cliLatest && cliCurrent !== cliLatest) {
    console.log(
      chalk.yellow("  CLI update available: ") +
        chalk.dim(cliCurrent) + " → " + chalk.green(cliLatest),
    );

    if (isGlobalInstall()) {
      const updateSpinner = ora("Updating global CLI...").start();
      const globalResult = runPackageManager("npm", ["install", "-g", "tutti-ai@latest"], { capture: true });
      if (globalResult.ok) {
        updateSpinner.succeed("CLI updated to " + cliLatest);
      } else {
        updateSpinner.fail("Failed to update global CLI");
        console.log(chalk.dim("  Run manually: npm install -g tutti-ai@latest"));
      }
    } else {
      console.log(chalk.dim("  Global: npm install -g tutti-ai@latest"));
    }
  } else {
    console.log(chalk.green("  CLI is up to date") + chalk.dim(" (" + cliCurrent + ")"));
  }

  // 2. Check local project packages
  const pkgPath = resolve(process.cwd(), "package.json");
  if (!existsSync(pkgPath)) {
    console.log();
    console.log(chalk.dim("  No package.json found — skipping project dependency check."));
    console.log();
    return;
  }

  let pkg: { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  try {
    pkg = JSON.parse(readFileSync(pkgPath, "utf-8")) as typeof pkg;
  } catch {
    console.log(chalk.dim("  Could not read package.json"));
    return;
  }

  const allDeps = new Map<string, string>();
  if (pkg.dependencies) {
    for (const [name, version] of Object.entries(pkg.dependencies)) {
      allDeps.set(name, version);
    }
  }
  if (pkg.devDependencies) {
    for (const [name, version] of Object.entries(pkg.devDependencies)) {
      allDeps.set(name, version);
    }
  }

  const installed = TUTTI_PACKAGES.filter((p) => allDeps.has(p));
  if (installed.length === 0) {
    console.log();
    console.log(chalk.dim("  No @tuttiai packages found in this project."));
    console.log();
    return;
  }

  console.log();
  console.log("  " + chalk.bold("Project packages:"));

  const toUpdate: string[] = [];
  for (const name of installed) {
    const current = allDeps.get(name) ?? "?";
    const latest = getLatestVersion(name);
    if (!latest) {
      console.log("  " + chalk.dim(name) + " " + current + chalk.dim(" (could not check)"));
      continue;
    }
    const cleanCurrent = current.replace(/^[\^~]/, "");
    if (cleanCurrent === latest) {
      console.log("  " + chalk.green("✔") + " " + name + " " + chalk.dim(latest));
    } else {
      console.log(
        "  " + chalk.yellow("↑") + " " + name + " " +
          chalk.dim(cleanCurrent) + " → " + chalk.green(latest),
      );
      toUpdate.push(name + "@latest");
    }
  }

  if (toUpdate.length === 0) {
    console.log();
    console.log(chalk.green("  All packages are up to date."));
    console.log();
    return;
  }

  console.log();
  const pm = detectPackageManager();
  const installArgs = [pm === "npm" ? "install" : "add", ...toUpdate];
  const installCmd = [pm, ...installArgs].join(" ");

  const updateSpinner = ora("Updating " + toUpdate.length + " package(s)...").start();
  const updated = runPackageManager(pm, installArgs, { capture: true });
  if (updated.ok) {
    updateSpinner.succeed("Updated " + toUpdate.length + " package(s)");
  } else {
    updateSpinner.fail("Update failed");
    console.log(chalk.dim("  Run manually: " + installCmd));
  }
  console.log();
}
