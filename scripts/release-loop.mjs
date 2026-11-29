#!/usr/bin/env node
/**
 * Sequentially publish a list of versions.
 *
 * For every version: bump package.json / manifest.json / versions.json, add a CHANGELOG section,
 * commit, tag, push, wait for the release workflow to publish the GitHub release, then run the
 * Obsidian community directory check-release once. After the check it waits WAIT_MS before
 * starting the next version (skipped after the last one).
 *
 * Usage: node scripts/release-loop.mjs 1.0.4 1.0.5 ...
 *        node scripts/release-loop.mjs --from 1.0.4 --to 1.0.20
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const WAIT_MS = Number(process.env.RELEASE_WAIT_MS ?? 10 * 60 * 1000);
const CI_TIMEOUT_MS = Number(process.env.CI_TIMEOUT_MS ?? 20 * 60 * 1000);
const CI_POLL_MS = 15_000;
const LOG = path.resolve("release-loop.log");

const NOTES = [
	"Republished build with no functional changes.",
	"Rebuilt release artifacts with no functional changes.",
	"Maintenance release; build artifacts regenerated with no functional changes.",
];

function log(message) {
	const line = `[${new Date().toISOString()}] ${message}`;
	console.log(line);
	appendFileSync(LOG, line + "\n");
}

function sh(cmd, args, opts = {}) {
	return execFileSync(cmd, args, {
		encoding: "utf8",
		stdio: ["pipe", "pipe", "pipe"],
		...opts,
	}).trim();
}

function sleep(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseTargets(argv) {
	const from = argv.indexOf("--from");
	const to = argv.indexOf("--to");
	if (from !== -1 && to !== -1) {
		const start = argv[from + 1];
		const end = argv[to + 1];
		const [startMajor, startMinor, startPatch] = start.split(".").map(Number);
		const [endMajor, endMinor, endPatch] = end.split(".").map(Number);
		if (startMajor !== endMajor || startMinor !== endMinor) {
			throw new Error(`--from and --to must share major.minor (got ${start} and ${end})`);
		}
		const out = [];
		for (let p = startPatch; p <= endPatch; p += 1) {
			out.push(`${startMajor}.${startMinor}.${p}`);
		}
		return out;
	}
	return argv.filter((a) => /^\d+\.\d+\.\d+$/.test(a));
}

function insertChangelog(version, note) {
	const file = path.resolve("CHANGELOG.md");
	const raw = readFileSync(file, "utf8");
	if (raw.includes(`## [${version}]`)) return;
	const date = new Date().toISOString().slice(0, 10);
	const section = `## [${version}] - ${date}\n\n### Changed\n- ${note}\n\n`;
	const anchor = raw.indexOf("## [");
	if (anchor === -1) {
		writeFileSync(file, raw.trimEnd() + "\n\n" + section);
		return;
	}
	writeFileSync(file, raw.slice(0, anchor) + section + raw.slice(anchor));
}

function bump(version) {
	sh("npm", ["version", version, "--no-git-tag-version"]);
	const manifest = JSON.parse(readFileSync("manifest.json", "utf8"));
	if (manifest.version !== version) {
		throw new Error(`manifest.json is ${manifest.version}, expected ${version}`);
	}
	const versions = JSON.parse(readFileSync("versions.json", "utf8"));
	if (versions[version] !== manifest.minAppVersion) {
		throw new Error(`versions.json is missing the ${version} -> ${manifest.minAppVersion} entry`);
	}
}

function commitAndTag(version) {
	sh("git", ["add", "-A"]);
	sh("git", ["commit", "-m", `chore: release ${version}`]);
	sh("git", ["tag", version]);
	sh("git", ["push", "origin", "main"]);
	sh("git", ["push", "origin", version]);
}

function findRun(version) {
	const out = sh("gh", [
		"run",
		"list",
		"--workflow",
		"release.yml",
		"--limit",
		"20",
		"--json",
		"databaseId,headBranch,status,conclusion,createdAt",
	]);
	const runs = JSON.parse(out).filter((r) => r.headBranch === version);
	return runs[0] ?? null;
}

async function waitForCi(version) {
	const deadline = Date.now() + CI_TIMEOUT_MS;
	let run = null;
	while (Date.now() < deadline) {
		run = run ?? findRun(version);
		if (run && run.status === "completed") {
			if (run.conclusion !== "success") {
				throw new Error(`release workflow for ${version} concluded ${run.conclusion}`);
			}
			log(`CI success for ${version} (run ${run.databaseId})`);
			return run;
		}
		await sleep(CI_POLL_MS);
	}
	throw new Error(`timed out waiting for the release workflow of ${version}`);
}

function verifyRelease(version) {
	const out = sh("gh", ["release", "view", version, "--json", "assets,tagName"]);
	const release = JSON.parse(out);
	const names = release.assets.map((a) => a.name).sort();
	for (const required of ["main.js", "manifest.json"]) {
		if (!names.includes(required)) {
			throw new Error(`release ${version} is missing asset ${required}`);
		}
	}
	log(`release ${version} published with assets: ${names.join(", ")}`);
}

function checkDirectory() {
	try {
		const out = sh("node", ["scripts/check-release.mjs", "--profile"], { stdio: ["pipe", "pipe", "pipe"] });
		log(`directory check: ${out.split("\n").pop()}`);
	} catch (err) {
		const detail = (err.stderr || err.stdout || err.message || "").toString().trim();
		log(`directory check FAILED: ${detail.split("\n").slice(-3).join(" | ")}`);
		throw new Error("directory check failed");
	}
}

/**
 * The release workflow already calls check-release with the repo secret, so read its result from
 * the run log first and only fall back to a local run when that step was skipped or failed.
 * This keeps exactly one directory check per release.
 */
function checkDirectoryViaCi(runId, version) {
	const steps = JSON.parse(
		sh("gh", ["run", "view", String(runId), "--json", "jobs"])
	).jobs.flatMap((job) => job.steps ?? []);
	const step = steps.find((s) => /check-release/i.test(s.name));
	if (!step || step.conclusion !== "success") {
		log(`CI directory check unavailable for ${version} (${step?.conclusion ?? "missing step"}); running locally`);
		checkDirectory();
		return;
	}
	const logText = (() => {
		try {
			return sh("gh", ["run", "view", String(runId), "--log"]);
		} catch {
			return "";
		}
	})();
	const line = logText
		.split("\n")
		.map((l) => l.trim())
		.filter((l) => /Directory check-release (response|skipped)/i.test(l))
		.pop();
	if (!line) {
		log(`CI directory check ran but logged no status for ${version}; running locally`);
		checkDirectory();
		return;
	}
	log(`directory check: ${line.replace(/^.*?Directory check-release/i, "Directory check-release")}`);
}

async function main() {
	const targets = parseTargets(process.argv.slice(2));
	if (targets.length === 0) {
		throw new Error("no target versions given");
	}
	log(`publishing ${targets.join(", ")} (wait ${WAIT_MS / 60000} min between releases)`);

	if (!existsSync(".git")) throw new Error("run from the repository root");

	for (let i = 0; i < targets.length; i += 1) {
		const version = targets[i];
		log(`=== ${version} (${i + 1}/${targets.length}) ===`);
		bump(version);
		insertChangelog(version, NOTES[i % NOTES.length]);
		commitAndTag(version);
		log(`pushed tag ${version}`);
		const run = await waitForCi(version);
		verifyRelease(version);
		checkDirectoryViaCi(run.databaseId, version);
		if (i < targets.length - 1) {
			log(`waiting ${WAIT_MS / 60000} min before the next release`);
			await sleep(WAIT_MS);
		}
	}
	log("all target versions published");
}

main().catch((err) => {
	log(`ABORTED: ${err instanceof Error ? err.message : String(err)}`);
	process.exit(1);
});
