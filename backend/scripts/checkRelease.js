#!/usr/bin/env node
// Release check (T53). The version shown by GET /health and in the admin
// footer comes from package.json, so a tag `vX.Y.Z` is only valid when both
// package.json files say X.Y.Z and CHANGELOG.md has a dated `## [X.Y.Z]`
// section. CI runs it on every tag:  node backend/scripts/checkRelease.js "$GITHUB_REF_NAME"
const fs = require("fs");
const path = require("path");

const SEMVER_TAG = /^v(\d+\.\d+\.\d+)$/;
const ROOT = path.resolve(__dirname, "..", "..");

const readVersion = (root, dir) =>
  JSON.parse(fs.readFileSync(path.join(root, dir, "package.json"), "utf8")).version;

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const checkRelease = (tag, { root = ROOT } = {}) => {
  const match = SEMVER_TAG.exec(tag || "");
  if (!match) return [`tag "${tag}" is not vX.Y.Z`];
  const version = match[1];
  const errors = [];

  for (const dir of ["backend", "frontend"]) {
    const found = readVersion(root, dir);
    if (found !== version) errors.push(`${dir}/package.json version is ${found}, tag is ${tag}`);
  }

  const changelog = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf8");
  const heading = new RegExp(`^## \\[${escapeRegExp(version)}\\] - \\d{4}-\\d{2}-\\d{2}$`, "m");
  if (!heading.test(changelog)) {
    errors.push(`CHANGELOG.md has no "## [${version}] - YYYY-MM-DD" section`);
  }
  return errors;
};

if (require.main === module) {
  const tag = process.argv[2];
  const errors = checkRelease(tag);
  if (errors.length) {
    for (const error of errors) console.error(`release check: ${error}`);
    process.exit(1);
  }
  console.log(`release check: ${tag} matches package.json and CHANGELOG.md`);
}

module.exports = { checkRelease };
