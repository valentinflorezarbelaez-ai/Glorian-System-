#!/usr/bin/env node
/* global __dirname */

const fs = require("node:fs");
const path = require("node:path");
const sea = require("node:sea");

function packageVersion() {
  const json = sea.isSea()
    ? sea.getAsset("package.json", "utf8")
    : fs.readFileSync(path.join(__dirname, "../package.json"), "utf8");
  const { version } = JSON.parse(json);
  if (typeof version !== "string" || !version.trim()) throw new Error("Missing Glorian package version");
  return version;
}

const args = process.argv.slice(2);
if (args.includes("--version") || args.includes("-v")) {
  console.log(`Glorian System Control Plane v${packageVersion()} (Standalone SEA Binary)`);
} else if (!args.length || args.includes("--help") || args.includes("-h")) {
  console.log("Glorian System Control Plane — Standalone SEA Binary");
  console.log("Usage: glorian --version | --help");
  console.log("For the engineering pilot, download the source archive and run node bin/eos.mjs flow help.");
} else if (sea.isSea()) {
  console.error("For this command, run node bin/eos.mjs from the Glorian source distribution.");
  process.exitCode = 2;
} else {
  import(require("node:url").pathToFileURL(path.join(__dirname, "eos.mjs")).href).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
