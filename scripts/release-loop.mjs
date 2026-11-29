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
// The directory rejects a refresh that happened "in the last few minutes"; retry a bit past that.
const CHECK_RETRY_MS = Number(process.env.CHECK_RETRY_MS ?? 3 * 60 * 1000);
const LOG = path.resolve("release-loop.log");
// Durable record of when each version's directory check landed, so a restart keeps the spacing.
const STATE_FILE = path.resolve("release-loop-state.json");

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

/**
 * `gh` occasionally fails with a transient network or API hiccup. Retry those, but never retry a
 * command that mutates state (git push / commit / tag) so a retry cannot duplicate a release.
 */
async function shRetry(cmd, args, opts = {}) {
	const attempts = Number(process.env.SH_ATTEMPTS ?? 5);
	let lastError = null;
	for (let attempt = 1; attempt <= attempts; attempt += 1) {
		try {
			return sh(cmd, args, opts);
		} catch (err) {
			lastError = err;
			const detail = (err.stderr || err.stdout || err.message || "").toString().trim();
			if (attempt === attempts) break;
			log(`${cmd} ${args[0]} failed (attempt ${attempt}/${attempts}): ${detail.split("\n")[0]}`);
			await new Promise((resolve) => setTimeout(resolve, 5_000 * attempt));
		}
	}
	throw lastError;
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

function tagExists(version) {
	try {
		sh("git", ["rev-parse", "--verify", `refs/tags/${version}`]);
		return true;
	} catch {
		return false;
	}
}

async function findRun(version) {
	const out = await shRetry("gh", [
		"run",
		"list",
		"--workflow",
		"release.yml",
		"--limit",
		"30",
		"--json",
		"databaseId,headBranch,status,conclusion,createdAt",
	]);
	const runs = JSON.parse(out).filter((r) => r.headBranch === version);
	return runs[0] ?? null;
}

async function waitForCi(version) {
	const deadline = Date.now() + CI_TIMEOUT_MS;
	let runId = null;
	while (Date.now() < deadline) {
		// Always re-query: a cached run object never leaves the queued state it was created in.
		const run = await findRun(version);
		if (run) {
			runId = run.databaseId;
			if (run.status === "completed") {
				if (run.conclusion !== "success") {
					throw new Error(`release workflow for ${version} concluded ${run.conclusion}`);
				}
				log(`CI success for ${version} (run ${runId})`);
				return { databaseId: runId };
			}
			log(`${version} CI status: ${run.status}`);
		} else {
			log(`${version} CI run not visible yet`);
		}
		await sleep(CI_POLL_MS);
	}
	throw new Error(`timed out waiting for the release workflow of ${version} (run ${runId ?? "unknown"})`);
}

async function verifyRelease(version) {
	const out = await shRetry("gh", ["release", "view", version, "--json", "assets,tagName,createdAt"]);
	const release = JSON.parse(out);
	const names = release.assets.map((a) => a.name).sort();
	for (const required of ["main.js", "manifest.json"]) {
		if (!names.includes(required)) {
			throw new Error(`release ${version} is missing asset ${required}`);
		}
	}
	log(`release ${version} published with assets: ${names.join(", ")}`);
	return release;
}

function readState() {
	try {
		return JSON.parse(readFileSync(STATE_FILE, "utf8"));
	} catch {
		return {};
	}
}

function writeState(state) {
	writeFileSync(STATE_FILE, JSON.stringify(state, null, "\t") + "\n");
}

function recordCheck(version) {
	const state = readState();
	state[version] = { checkedAt: new Date().toISOString() };
	writeState(state);
}

/**
 * The requested spacing is ten minutes after the directory check, not after the publish. Resume
 * from the recorded check time so a restarted loop waits only what is left of that window.
 */
async function waitAfterCheck(version) {
	const checkedAt = Date.parse(readState()[version]?.checkedAt ?? "");
	if (Number.isNaN(checkedAt)) {
		log(`no recorded check time for ${version}; waiting a full ${WAIT_MS / 60000} min`);
		await sleep(WAIT_MS);
		return;
	}
	const remaining = checkedAt + WAIT_MS - Date.now();
	if (remaining <= 0) {
		log(`check for ${version} was ${Math.round((Date.now() - checkedAt) / 60000)} min ago; continuing`);
		return;
	}
	log(`waiting ${Math.ceil(remaining / 60000)} min after the ${version} check before the next release`);
	await sleep(remaining);
}

function checkDirectory() {
	try {
		const out = sh("node", ["scripts/check-release.mjs", "--profile"], { stdio: ["pipe", "pipe", "pipe"] });
		return out.split("\n").pop() ?? "";
	} catch (err) {
		const detail = (err.stderr || err.stdout || err.message || "").toString().trim();
		log(`local directory check failed: ${detail.split("\n").slice(-3).join(" | ")}`);
		return "";
	}
}

/**
 * The release workflow calls check-release with the repo secret, so reuse its outcome and only run
 * locally when that step failed or was skipped. Either way the directory refuses a second refresh
 * within a few minutes, so a rate-limited attempt is retried until a real check is queued.
 */
async function readCiCheckResult(runId) {
	let steps;
	try {
		steps = JSON.parse(
			await shRetry("gh", ["run", "view", String(runId), "--json", "jobs"])
		).jobs.flatMap((job) => job.steps ?? []);
	} catch {
		return null;
	}
	const step = steps.find((s) => /check-release|community directory check/i.test(s.name));
	if (!step || step.conclusion !== "success") return null;
	let logText = "";
	try {
		logText = await shRetry("gh", ["run", "view", String(runId), "--log"], {
			maxBuffer: 64 * 1024 * 1024,
		});
	} catch {
		return null;
	}
	const line = logText
		.split("\n")
		.map((l) => l.trim())
		.filter((l) => /Directory check-release (response|skipped)/i.test(l))
		.pop();
	if (!line) return null;
	return line.replace(/^.*?Directory check-release/i, "Directory check-release");
}

/**
 * CI finishes the check a few seconds after the job goes green, and its logs lag behind that, so
 * give the run a short window to become readable before spending a local (rate-limited) attempt.
 */
async function readCiCheckResultWithRetry(runId, version) {
	const attempts = Number(process.env.CI_READ_ATTEMPTS ?? 6);
	for (let attempt = 1; attempt <= attempts; attempt += 1) {
		const line = await readCiCheckResult(runId);
		if (line) return line;
		if (attempt < attempts) {
			log(`${version} CI check-release log not readable yet (attempt ${attempt}/${attempts})`);
			await sleep(20_000);
		}
	}
	return null;
}

function isRateLimitedLine(line) {
	return /refreshed in the last few minutes|please wait before trying again/i.test(line ?? "");
}

async function ensureDirectoryCheck(runId, version) {
	const ciLine = await readCiCheckResultWithRetry(runId, version);
	if (ciLine && !isRateLimitedLine(ciLine)) {
		log(`${version} directory check OK via CI: ${ciLine}`);
		recordCheck(version);
		return;
	}
	if (ciLine) {
		log(`${version} CI check-release was rate-limited: ${ciLine}`);
	}

	// The directory refuses another refresh for several minutes after any successful check, so the
	// window has to outlast that throttle rather than give up inside it.
	const attempts = Number(process.env.CHECK_ATTEMPTS ?? 8);
	for (let attempt = 1; attempt <= attempts; attempt += 1) {
		const line = checkDirectory();
		if (!line) {
			log(`${version} directory check attempt ${attempt}/${attempts}: no status returned`);
		} else if (isRateLimitedLine(line)) {
			log(`${version} directory check attempt ${attempt}/${attempts} rate-limited: ${line}`);
		} else {
			log(`${version} directory check OK (attempt ${attempt}): ${line}`);
			recordCheck(version);
			return;
		}
		if (attempt < attempts) {
			log(`${version} retrying directory check in ${CHECK_RETRY_MS / 60000} min`);
			await sleep(CHECK_RETRY_MS);
		}
	}
	throw new Error(`directory check for ${version} never reached the site`);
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

		if (tagExists(version)) {
			log(`${version} tag already exists; resuming after publish, no new commit`);
		} else {
			bump(version);
			insertChangelog(version, NOTES[i % NOTES.length]);
			commitAndTag(version);
			log(`pushed tag ${version}`);
		}

		const run = await waitForCi(version);
		await verifyRelease(version);
		await ensureDirectoryCheck(run.databaseId, version);
		if (i < targets.length - 1) {
			await waitAfterCheck(version);
		}
	}
	log("all target versions published");
}

main().catch((err) => {
	log(`ABORTED: ${err instanceof Error ? err.message : String(err)}`);
	process.exit(1);
});
