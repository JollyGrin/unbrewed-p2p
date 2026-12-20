/**
 * Writes `out/build-info.json` = {"sha": "<40 hex>", "builtAt": "<ISO time>"}
 * so a deploy check can ask https://unbrewed.xyz/build-info.json which commit
 * is live (issue #1760). Run by the Pages workflow after `next export` and
 * before the upload. Nothing in the app reads the file.
 *
 *   node lib/buildTools/writeBuildInfo.js [outDir]    (outDir defaults to ./out)
 *
 * The sha is GITHUB_SHA, falling back to `git rev-parse HEAD`. If neither
 * gives a full 40-hex sha the script exits non-zero and writes nothing: a
 * missing file is easier to spot than a wrong sha.
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const SHA_PATTERN = /^[0-9a-f]{40}$/;

const gitHead = () =>
  execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });

/** GITHUB_SHA, else git HEAD. Throws unless the result is 40 lowercase hex. */
const resolveSha = ({ env = process.env, git = gitHead } = {}) => {
  let source = "GITHUB_SHA";
  let sha = (env.GITHUB_SHA || "").trim();
  if (!sha) {
    source = "git rev-parse HEAD";
    try {
      sha = String(git()).trim();
    } catch (err) {
      throw new Error(
        `build-info: GITHUB_SHA is not set and \`git rev-parse HEAD\` failed (${err.message.split("\n")[0]})`
      );
    }
  }
  if (!SHA_PATTERN.test(sha)) {
    throw new Error(`build-info: ${source} gave "${sha}", not a 40-hex commit sha`);
  }
  return sha;
};

/** Writes <outDir>/build-info.json and returns the object written. */
const writeBuildInfo = ({ outDir = "out", env = process.env, git = gitHead, now = () => new Date() } = {}) => {
  const sha = resolveSha({ env, git });
  if (!fs.existsSync(outDir) || !fs.statSync(outDir).isDirectory()) {
    throw new Error(`build-info: ${outDir} is not a directory (did \`next export\` run?)`);
  }
  const info = { sha, builtAt: now().toISOString() };
  fs.writeFileSync(path.join(outDir, "build-info.json"), `${JSON.stringify(info)}\n`);
  return info;
};

module.exports = { resolveSha, writeBuildInfo };

if (require.main === module) {
  try {
    const outDir = process.argv[2] || "out";
    const info = writeBuildInfo({ outDir });
    console.info(`build-info: wrote ${path.join(outDir, "build-info.json")} ${JSON.stringify(info)}`);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
