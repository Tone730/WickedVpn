#!/usr/bin/env node
// Scaffold validator for residential node operator config.
// Design: docs/RESIDENTIAL_NODE_OPERATOR.md
//
// Enforces the safety defaults in code, not just in prose:
//  - operator mode OFF unless consent is fully completed
//  - caps always present, positive, and bounded (no silent "unlimited")
//  - mail ports + scanning patterns always blocked in v1
//  - no earnings rate may be set without a funded, published rate
//
// Usage: node validate-config.mjs [path-to-config.json]
// Exit 0 = valid (including validly OFF), exit 1 = invalid/unsafe.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const path = process.argv[2] ?? join(here, "config.example.json");

let cfg;
try {
  cfg = JSON.parse(readFileSync(path, "utf8"));
} catch (err) {
  console.error(`FAIL: cannot read/parse ${path}: ${err.message}`);
  process.exit(1);
}

const errors = [];
const op = cfg.operatorMode;
if (!op || typeof op !== "object") {
  console.error("FAIL: missing operatorMode object");
  process.exit(1);
}

const caps = op.caps ?? {};
const consent = op.consent ?? {};
const ack = consent.disclosuresAcknowledged ?? {};
const cats = op.trafficCategories ?? {};

// Caps must exist and be sane even while OFF, so enabling later can never
// fall through to unlimited.
for (const [key, max] of [
  ["maxUploadMbps", 1000],
  ["maxDownloadMbps", 1000],
  ["monthlyDataCapGb", 100000],
  ["dailyDataCapGb", 10000],
  ["maxConcurrentSessions", 100],
]) {
  const v = caps[key];
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > max) {
    errors.push(`caps.${key} must be a number in (0, ${max}], got ${JSON.stringify(v)}`);
  }
}
if (
  typeof caps.dailyDataCapGb === "number" &&
  typeof caps.monthlyDataCapGb === "number" &&
  caps.dailyDataCapGb > caps.monthlyDataCapGb
) {
  errors.push("caps.dailyDataCapGb must not exceed caps.monthlyDataCapGb");
}
if (caps.pauseOnMeteredConnection !== true) {
  errors.push("caps.pauseOnMeteredConnection must be true (never burn a metered link)");
}

// v1 hard blocks: no operator override.
if (cats.blockMailPorts !== true) errors.push("trafficCategories.blockMailPorts must be true in v1");
if (cats.blockPortScanningPatterns !== true) {
  errors.push("trafficCategories.blockPortScanningPatterns must be true in v1");
}

if (op.enabled === true) {
  // Enabling requires the full consent flow, recorded.
  if (consent.completed !== true) errors.push("operatorMode.enabled requires consent.completed === true");
  if (!consent.consentVersion) errors.push("operatorMode.enabled requires consent.consentVersion");
  if (!consent.consentedAt) errors.push("operatorMode.enabled requires consent.consentedAt timestamp");
  for (const key of [
    "homeIpVisibleAsExit",
    "accountHolderAndIspPermission",
    "noEarningsOrReputationGuarantee",
  ]) {
    if (ack[key] !== true) errors.push(`consent disclosure not acknowledged: ${key}`);
  }
  if (cats.allowTorrentPeers === true && ack.torrentCopyrightNoticeRisk !== true) {
    errors.push("allowTorrentPeers requires separate torrentCopyrightNoticeRisk acknowledgement");
  }
} else if (op.enabled !== false) {
  errors.push("operatorMode.enabled must be explicitly true or false (default: false)");
}

const rate = op.earnings?.rateUsdPerGb;
if (rate !== null && rate !== undefined && (typeof rate !== "number" || rate <= 0)) {
  errors.push("earnings.rateUsdPerGb must be null (no funded rate yet) or a positive number");
}

if (errors.length > 0) {
  console.error(`FAIL: ${path} is not a safe operator config:`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(
  op.enabled
    ? `OK: operator mode ENABLED with recorded consent v${consent.consentVersion}, caps enforced.`
    : "OK: operator mode OFF (default), caps present and bounded. No traffic will be forwarded."
);
