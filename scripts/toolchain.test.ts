import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

// Keeps formatting, linting, tests and scripts on the pinned Bun. See
// "Toolchain" in AGENTS.md for the reasons behind each rule.

const ROOT = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, ROOT), "utf8");

const RETIRED_PACKAGE =
  /^(oxlint|oxfmt|tsx|ts-node|eslint|prettier|dprint|lint-staged)($|-)|^@(biomejs|eslint|typescript-eslint|oxlint|oxfmt)\/|(^|\/)(eslint|prettier)-(plugin|config)/;
const RETIRED_COMMAND =
  /(?:^|[\s;&|"'(/])(oxlint|oxfmt|tsx|ts-node|eslint|prettier|biome|dprint|lint-staged)(?=$|[\s;&|"')@])/;
const RETIRED_CONFIG =
  /^(\.eslintrc|eslint\.config\.|\.eslintignore|\.prettierrc|prettier\.config\.|\.prettierignore|biome\.jsonc?$|\.?dprint\.jsonc?$|\.lintstagedrc|lint-staged\.config\.)/;

const pkg = JSON.parse(read("package.json")) as {
  scripts: Record<string, string>;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  devEngines: { runtime: { name: string; version: string; onFail: string }[] };
};

const filesIn = (dir: string) =>
  existsSync(new URL(dir, ROOT))
    ? readdirSync(new URL(dir, ROOT), { withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => `${dir}${entry.name}`)
    : [];

const workflows = filesIn(".github/workflows/");

/** Every place that can run a command: [where, command line]. */
const commands: [string, string][] = [
  ...Object.entries(pkg.scripts).map(([name, command]): [string, string] => [
    `package.json "${name}"`,
    command,
  ]),
  ...[...workflows, ...filesIn(".husky/"), "prisma.config.ts"].flatMap((file) =>
    read(file)
      .split("\n")
      .map((line, index): [string, string] => [`${file}:${index + 1}`, line])
      .filter(([, line]) => !/^\s*(#|\/\/)/.test(line)),
  ),
];

/** The commands that run `bun <name>`, one entry for each call. */
const bunCalls = (name: string) =>
  commands.flatMap(([where, line]) =>
    line
      .split(/&&|\|\||;/)
      .filter((part) => new RegExp(`\\bbunx? ${name}\\b`).test(part))
      .map((part) => ({ where, part })),
  );

describe("toolchain", () => {
  it("pins one exact Bun version, 1.5 or later", () => {
    const runtimes = pkg.devEngines.runtime;
    const bun = runtimes.find(({ name }) => name === "bun");
    const version = bun?.version ?? "";
    const [, major, minor] = /^(\d+)\.(\d+)\.\d+$/.exec(version) ?? [];
    assert.ok(major && minor, `Bun needs an exact version: "${version}"`);
    assert.equal(bun?.onFail, "download");
    assert.ok(read("pnpm-lock.yaml").includes(`bun@runtime:${version}:`));
    // npm and npx refuse to run in this repo if only Bun is listed
    assert.ok(runtimes.some(({ name }) => name === "node"));
    assert.ok(Number(major) > 1 || Number(minor) >= 5, version);

    for (const file of workflows) {
      // One chunk for each step, so a pin can't come from a neighbour
      for (const step of read(file).split(/^\s*- /m)) {
        if (!step.includes("oven-sh/setup-bun")) continue;
        const pinned = /bun-version:\s*["']?([^\s"']+)/.exec(step)?.[1];
        assert.equal(pinned, version, `${file}: setup-bun must pin Bun`);
      }
    }
  });

  it("has no retired packages, configs or commands", () => {
    const packages = Object.keys({
      ...pkg.dependencies,
      ...pkg.devDependencies,
    });
    assert.deepEqual(
      packages.filter((name) => RETIRED_PACKAGE.test(name)),
      [],
    );
    assert.deepEqual(
      readdirSync(ROOT).filter((name) => RETIRED_CONFIG.test(name)),
      [],
    );
    assert.deepEqual(
      commands.filter(([, line]) => RETIRED_COMMAND.test(line)),
      [],
    );
  });

  it("runs the built-in linter with a thread cap, and the formatter", () => {
    const lint = bunCalls("lint");
    const fmt = bunCalls("fmt");
    assert.ok(lint.length > 0 && fmt.length > 0);
    for (const { where, part } of lint) {
      assert.match(part, /--threads=\d+/, where);
    }
    for (const { where, part } of [...lint, ...fmt]) {
      assert.match(part, /--no-script\b/, where);
    }
  });

  it("isolates Bun from .env and from parent directories", () => {
    const bunfig = read("bunfig.toml");
    assert.match(bunfig, /^env = false$/m);
    assert.match(bunfig, /^\[lint\]$/m);
    assert.match(bunfig, /^\[fmt\]$/m);
    assert.ok(existsSync(new URL(".oxlintrc.json", ROOT)));
    assert.ok(existsSync(new URL(".oxfmtrc.json", ROOT)));
  });
});
