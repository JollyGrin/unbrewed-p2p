const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { resolveSha, writeBuildInfo } = require("./writeBuildInfo");

const SCRIPT = path.join(__dirname, "writeBuildInfo.js");
const SHA = "0123456789abcdef0123456789abcdef01234567";
const noGit = () => {
  throw new Error("git: not a git repository");
};

describe("writeBuildInfo", () => {
  let dir;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "build-info-"));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const read = () => JSON.parse(fs.readFileSync(path.join(dir, "build-info.json"), "utf8"));

  it("writes exactly the env sha and an ISO builtAt", () => {
    const now = () => new Date("2026-12-20T10:00:00.000Z");
    const info = writeBuildInfo({ outDir: dir, env: { GITHUB_SHA: SHA }, git: noGit, now });
    expect(info).toEqual({ sha: SHA, builtAt: "2026-12-20T10:00:00.000Z" });
    expect(read()).toEqual(info);
    expect(Object.keys(read()).sort()).toEqual(["builtAt", "sha"]);
  });

  it("falls back to git HEAD when GITHUB_SHA is unset", () => {
    expect(resolveSha({ env: {}, git: () => `${SHA}\n` })).toBe(SHA);
  });

  it("prefers GITHUB_SHA over git", () => {
    expect(resolveSha({ env: { GITHUB_SHA: SHA }, git: () => "f".repeat(40) })).toBe(SHA);
  });

  it("fails loudly, writing nothing, with no env and no git", () => {
    expect(() => writeBuildInfo({ outDir: dir, env: {}, git: noGit })).toThrow(/GITHUB_SHA is not set/);
    expect(fs.existsSync(path.join(dir, "build-info.json"))).toBe(false);
  });

  it.each(["abc123", "g".repeat(40), "A".repeat(40), SHA + "0"])("rejects a malformed sha %p", (bad) => {
    expect(() => writeBuildInfo({ outDir: dir, env: { GITHUB_SHA: bad }, git: noGit })).toThrow(/40-hex/);
    expect(fs.existsSync(path.join(dir, "build-info.json"))).toBe(false);
  });

  it("fails when the out dir is missing", () => {
    expect(() => writeBuildInfo({ outDir: path.join(dir, "nope"), env: { GITHUB_SHA: SHA } })).toThrow(/not a directory/);
  });

  describe("as a script", () => {
    // No GITHUB_SHA, and git pointed at a directory that is not a repo.
    const run = (env) =>
      spawnSync(process.execPath, [SCRIPT, dir], {
        encoding: "utf8",
        env: { PATH: process.env.PATH, ...env },
      });

    it("writes the env sha and exits 0", () => {
      const res = run({ GITHUB_SHA: SHA });
      expect(res.status).toBe(0);
      expect(read().sha).toBe(SHA);
    });

    it("exits non-zero and writes nothing with no sha source", () => {
      const res = run({ GIT_DIR: path.join(dir, "no-such-git-dir") });
      expect(res.status).toBe(1);
      expect(res.stderr).toMatch(/build-info:/);
      expect(fs.existsSync(path.join(dir, "build-info.json"))).toBe(false);
    });
  });
});
