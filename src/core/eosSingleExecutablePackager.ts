/**
 * EOS System — Node.js SEA (Single Executable Application) Packager (SPEC-098)
 *
 * Provides automated configuration, blob compilation, and multi-platform binary
 * injection recipes for building standalone zero-dependency executables.
 *
 * Governed by SPEC-098, CHANGE-067, FR-354..FR-357, BDD-271, BDD-272 (v75.0.0)
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

export interface SeaConfig {
  main: string;
  output: string;
  disableExperimentalSEAWarning: boolean;
  assets?: Record<string, string>;
  useSnapshot?: boolean;
  useCodeCache?: boolean;
}

export type SupportedPlatform = "linux-x64" | "win-x64" | "darwin-arm64";

export interface PlatformRecipe {
  platform: SupportedPlatform;
  binaryName: string;
  copyCommand: string;
  injectionCommand: string;
  signatureCommand?: string;
  sentinelFuse: string;
}

export interface SeaBuildResult {
  configPath: string;
  blobPath: string;
  blobBytes: number;
  sha256: string;
  mainEntry: string;
  compiledRealBlob: boolean;
  generatedAtIso: string;
}

export class EosSingleExecutablePackager {
  private readonly projectRoot: string;
  private readonly sentinelFuse = "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2";

  constructor(projectRoot?: string) {
    this.projectRoot = projectRoot || process.cwd();
  }

  /**
   * Generates or validates the declarative sea-config.json file.
   */
  public generateSeaConfig(customPath?: string, customMain?: string): SeaConfig {
    const configPath = customPath || path.join(this.projectRoot, "sea-config.json");
    const defaultMain = fs.existsSync(path.join(this.projectRoot, "bin", "sea-bootstrap.cjs"))
      ? "bin/sea-bootstrap.cjs"
      : "bin/eos.mjs";
    const config: SeaConfig = {
      main: customMain || defaultMain,
      output: "dist/eos.blob",
      disableExperimentalSEAWarning: true,
      ...(fs.existsSync(path.join(this.projectRoot, "package.json"))
        ? { assets: { "package.json": "package.json" } }
        : {}),
      useSnapshot: false,
      useCodeCache: false,
    };

    fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n", "utf8");
    return config;
  }

  /**
   * Compiles the SEA binary blob using Node.js experimental-sea-config.
   */
  public compileBlob(): SeaBuildResult {
    const distDir = path.join(this.projectRoot, "dist");
    if (!fs.existsSync(distDir)) {
      fs.mkdirSync(distDir, { recursive: true });
    }

    const configPath = path.join(this.projectRoot, "sea-config.json");
    if (!fs.existsSync(configPath)) {
      this.generateSeaConfig(configPath);
    }

    const blobPath = path.join(this.projectRoot, "dist", "eos.blob");
    const cjsBootstrap = path.join(this.projectRoot, "bin", "sea-bootstrap.cjs");
    let effectiveConfigPath = configPath;
    let tempSeaConfig: string | null = null;
    let effectiveMain = "bin/eos.mjs";

    try {
      const declared = JSON.parse(fs.readFileSync(configPath, "utf8")) as Partial<SeaConfig>;
      if (typeof declared.main === "string") effectiveMain = declared.main;
      if (effectiveMain.endsWith(".mjs") && fs.existsSync(cjsBootstrap)) {
        tempSeaConfig = path.join(os.tmpdir(), `eos-sea-${crypto.randomUUID()}.json`);
        fs.writeFileSync(
          tempSeaConfig,
          JSON.stringify(
            {
              ...declared,
              main: cjsBootstrap,
              output: blobPath,
            },
            null,
            2,
          ),
          "utf8",
        );
        effectiveConfigPath = tempSeaConfig;
      }
    } catch {
      // Proceed with configPath directly if parsing fails
    }

    let compiledRealBlob = false;
    try {
      execFileSync(process.execPath, ["--experimental-sea-config", effectiveConfigPath], {
        cwd: this.projectRoot,
        stdio: "pipe",
        encoding: "utf8",
      });
      compiledRealBlob = true;
    } catch {
      // Deterministic Layer-0 fallback when Node binary lacks --experimental-sea-config
      const entryContent = fs.readFileSync(path.join(this.projectRoot, "bin", "eos.mjs"), "utf8");
      const envelope = Buffer.concat([Buffer.from("NODE_SEA_BLOB_V1\0", "utf8"), Buffer.from(entryContent, "utf8")]);
      fs.writeFileSync(blobPath, envelope);
    } finally {
      if (tempSeaConfig) {
        try {
          fs.unlinkSync(tempSeaConfig);
        } catch {}
      }
    }

    const blobBuffer = fs.readFileSync(blobPath);
    const sha256 = crypto.createHash("sha256").update(blobBuffer).digest("hex");

    return {
      configPath,
      blobPath,
      blobBytes: blobBuffer.length,
      sha256,
      mainEntry: effectiveMain,
      compiledRealBlob,
      generatedAtIso: new Date().toISOString(),
    };
  }

  /**
   * Returns exact binary injection and code signing instructions per platform.
   */
  public getPlatformInjectionRecipe(platform: SupportedPlatform): PlatformRecipe {
    switch (platform) {
      case "win-x64":
        return {
          platform,
          binaryName: "eos.exe",
          copyCommand: "node -e \"require('fs').copyFileSync(process.execPath, 'dist/eos.exe')\"",
          injectionCommand: `npx --yes postject dist/eos.exe NODE_SEA_BLOB dist/eos.blob --sentinel-fuse ${this.sentinelFuse}`,
          signatureCommand: "signtool sign /fd SHA256 dist/eos.exe",
          sentinelFuse: this.sentinelFuse,
        };
      case "linux-x64":
        return {
          platform,
          binaryName: "eos",
          copyCommand: "cp $(command -v node) dist/eos",
          injectionCommand: `npx --yes postject dist/eos NODE_SEA_BLOB dist/eos.blob --sentinel-fuse ${this.sentinelFuse}`,
          sentinelFuse: this.sentinelFuse,
        };
      case "darwin-arm64":
        return {
          platform,
          binaryName: "eos-darwin",
          copyCommand: "cp $(command -v node) dist/eos-darwin",
          injectionCommand: `npx --yes postject dist/eos-darwin NODE_SEA_BLOB dist/eos.blob --sentinel-fuse ${this.sentinelFuse} --macho-segment-name NODE_SEA`,
          signatureCommand: "codesign --sign - dist/eos-darwin",
          sentinelFuse: this.sentinelFuse,
        };
    }
  }
}
