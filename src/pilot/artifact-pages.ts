import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  artifactHref,
  escapeText,
  renderReadable,
  rawDisclosure,
} from "../../public/readable.js";
import type { PilotReport } from "./report";

// Derived presentation only; original evidence bytes and manifests are never rewritten.
export async function writeArtifactPages(folder: string, report: PilotReport) {
  const paths = [
    ...new Set([
      ...report.artifacts.map((a) => a.path),
      "report.json",
      "manifest.json",
    ]),
  ];
  const files = new Set(paths);
  for (const path of paths.filter((p) => p.endsWith(".json"))) {
    const relative = artifactHref(path);
    const value = JSON.parse(await readFile(join(folder, path), "utf8"));
    const title = value?.executable
      ? "Command result"
      : Array.isArray(value?.fence) && Array.isArray(value?.stages)
        ? "Gate decision"
        : Array.isArray(value?.changedFiles)
          ? "Run input"
          : value?.proposal
            ? "Improvement proposal"
            : Array.isArray(value?.records)
              ? "Repository observations"
              : Array.isArray(value?.artifacts) && !value?.events
                ? "Artifact manifest"
                : "Recorded data";
    const base = "../".repeat(relative.split("/").length - 1);
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base href="${base}"><title>${escapeText(title)} — ${escapeText(path)}</title><link rel="stylesheet" href="/product-tokens.css"><link rel="stylesheet" href="/pilot-report.css"><link rel="stylesheet" href="/workspace.css"><link rel="stylesheet" href="/readable.css"><link rel="icon" href="/favicon.svg"></head><body class="artifact-view"><header class="artifact-bar"><a href="index.html">Back to execution report</a><span>${escapeText(report.repository)}</span></header><main><p class="report-type">RECORDED EVIDENCE</p><h1>${escapeText(title)}</h1><p class="artifact-location"><code>${escapeText(path)}</code></p><p class="note">Source revision ${escapeText(report.commit)}. This is a readable presentation of the retained file.</p><article class="readable-document">${renderReadable(value, { files })}</article><section class="developer-download"><h2>Developer access</h2><a href="${escapeText(path)}" download>Download original JSON</a>${rawDisclosure(value)}</section></main></body></html>`;
    await mkdir(dirname(join(folder, relative)), { recursive: true });
    await writeFile(join(folder, relative), html);
  }
}
