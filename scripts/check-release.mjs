import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SITE = "https://community.obsidian.md";

/**
 * Parse an HTTP Cookie header string into Playwright cookie objects for community.obsidian.md.
 */
export function parseCookieHeader(cookieHeader) {
	return cookieHeader
		.split(/;\s*/)
		.filter(Boolean)
		.map((pair) => {
			const eq = pair.indexOf("=");
			if (eq <= 0) return null;
			return {
				name: pair.slice(0, eq).trim(),
				value: pair.slice(eq + 1).trim(),
				domain: "community.obsidian.md",
				path: "/",
				secure: true,
			};
		})
		.filter(Boolean);
}

/**
 * Return true when the URL path indicates an unauthenticated redirect to login.
 */
export function isAuthUrl(rawUrl) {
	try {
		return new URL(rawUrl).pathname.startsWith("/auth/");
	} catch {
		return false;
	}
}

/**
 * Extract the status message displayed by the /check-release page.
 */
export function extractCheckReleaseMessage(bodyText) {
	const trimmed = (bodyText ?? "").trim();
	if (!trimmed) return "";
	const manifestMatch = /Your manifest points at version[^\n]*/i.exec(trimmed);
	if (manifestMatch) return manifestMatch[0].trim();
	const queuedMatch = /[^\n]*(?:scan has been queued|no new release|already up to date)[^\n]*/i.exec(
		trimmed
	);
	if (queuedMatch) return queuedMatch[0].trim();
	const rateLimitMatch =
		/This entry was refreshed in the last few minutes\.\s*Please wait before trying again\./i.exec(
			trimmed
		);
	if (rateLimitMatch) return rateLimitMatch[0].trim();
	const lines = trimmed
		.split(/\n+/)
		.map((line) => line.trim())
		.filter(Boolean);
	return lines[lines.length - 1] ?? "";
}

/**
 * True when the directory refused the request because it refreshed very recently.
 */
export function isRateLimited(message) {
	return /refreshed in the last few minutes|please wait before trying again/i.test(message ?? "");
}

function readManifest() {
	const raw = readFileSync(path.resolve("manifest.json"), "utf8");
	const manifest = JSON.parse(raw);
	if (!manifest.id || !manifest.version) {
		throw new Error("manifest.json must define id and version.");
	}
	return manifest;
}

async function loadPlaywright() {
	try {
		return await import("playwright-core");
	} catch {
		throw new Error(
			"playwright-core is not installed. Run `npm install --no-save playwright-core` first."
		);
	}
}

async function launchChrome(chromium, headless) {
	try {
		return await chromium.launch({ channel: "chrome", headless });
	} catch {
		return await chromium.launch({ headless });
	}
}

async function triggerCheckReleaseOnPage(page, pluginId, version) {
	const url = `${SITE}/account/plugins/${pluginId}/check-release`;
	await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120_000 });

	if (isAuthUrl(page.url())) {
		const err = new Error(
			"Session expired or not signed in. Run `npm run check-release:setup` locally to refresh OBSIDIAN_COMMUNITY_COOKIE."
		);
		err.exitCode = 3;
		throw err;
	}

	const rawText = await page
		.waitForFunction(
			() =>
				/manifest points at version|scan has been queued|no new release|already up to date|refreshed in the last few minutes|please wait before trying again/i.test(
					document.body.innerText
				) && document.body.innerText,
			null,
			{ timeout: 120_000 }
		)
		.then((handle) => handle.jsonValue())
		.catch(() => null);

	const message = extractCheckReleaseMessage(rawText);
	if (!message) {
		throw new Error(`Timed out waiting for check-release status on ${url}.`);
	}

	if (isRateLimited(message)) {
		console.log(`Directory check-release skipped (${version}): ${message}`);
		return;
	}

	console.log(`Directory check-release response (${version}): ${message}`);
}

async function runWithCookie(cookieHeader, pluginId, version) {
	const cookies = parseCookieHeader(cookieHeader);
	if (cookies.length === 0) {
		const err = new Error("OBSIDIAN_COMMUNITY_COOKIE is empty or malformed.");
		err.exitCode = 2;
		throw err;
	}

	const { chromium } = await loadPlaywright();
	const browser = await launchChrome(chromium, true);
	try {
		const context = await browser.newContext();
		await context.addCookies(cookies);
		const page = await context.newPage();
		await triggerCheckReleaseOnPage(page, pluginId, version);
	} finally {
		await browser.close();
	}
}

/**
 * Reuse the Chrome profile written by `npm run check-release:setup` so the directory check can
 * run without exporting the session cookie. Headless by default; pass --headed to watch it.
 */
async function runWithProfile(pluginId, version, { headless }) {
	const { chromium } = await loadPlaywright();
	const profileDir = path.join(os.homedir(), ".cache", "obsidian-todos-directory");
	const context = await chromium.launchPersistentContext(profileDir, {
		channel: "chrome",
		headless,
	});

	try {
		const page = context.pages()[0] ?? (await context.newPage());
		await triggerCheckReleaseOnPage(page, pluginId, version);
	} finally {
		await context.close();
	}
}

async function runInteractiveLogin(pluginId, version, { saveSecret, skipTrigger }) {
	const { chromium } = await loadPlaywright();
	const profileDir = path.join(os.homedir(), ".cache", "obsidian-todos-directory");
	const context = await chromium.launchPersistentContext(profileDir, {
		channel: "chrome",
		headless: false,
	});

	try {
		const page = context.pages()[0] ?? (await context.newPage());
		const adminUrl = `${SITE}/account/plugins/${pluginId}`;
		await page.goto(adminUrl, { waitUntil: "domcontentloaded" });

		if (isAuthUrl(page.url())) {
			console.log("Please sign in to your Obsidian account in the opened Chrome window...");
			await page.waitForURL(
				(url) => url.origin === SITE && !url.pathname.startsWith("/auth/"),
				{ timeout: 600_000 }
			);
		}

		const cookies = await context.cookies(SITE);
		const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
		if (!cookieHeader) {
			throw new Error("Failed to capture session cookies from community.obsidian.md.");
		}

		if (saveSecret) {
			execFileSync("gh", ["secret", "set", "OBSIDIAN_COMMUNITY_COOKIE"], {
				input: cookieHeader,
				stdio: ["pipe", "inherit", "inherit"],
			});
			console.log("Updated GitHub repository secret OBSIDIAN_COMMUNITY_COOKIE.");
		}

		if (!skipTrigger) {
			await triggerCheckReleaseOnPage(page, pluginId, version);
		}
	} finally {
		await context.close();
	}
}

async function main() {
	const args = process.argv.slice(2);
	const saveSecret = args.includes("--save-secret");
	const login = saveSecret || args.includes("--login");
	const skipTrigger = args.includes("--no-trigger");
	const useProfile = args.includes("--profile");
	const headed = args.includes("--headed");
	const manifest = readManifest();

	if (login) {
		await runInteractiveLogin(manifest.id, manifest.version, { saveSecret, skipTrigger });
		return;
	}

	if (useProfile) {
		await runWithProfile(manifest.id, manifest.version, { headless: !headed });
		return;
	}

	const cookieHeader = process.env.OBSIDIAN_COMMUNITY_COOKIE ?? "";
	if (!cookieHeader.trim()) {
		const err = new Error(
			"OBSIDIAN_COMMUNITY_COOKIE is not set. Run `npm run check-release:setup` to authenticate and save the secret."
		);
		err.exitCode = 2;
		throw err;
	}

	await runWithCookie(cookieHeader, manifest.id, manifest.version);
}

const isEntrypoint =
	Boolean(process.argv[1]) &&
	import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
	main().catch((err) => {
		console.error(err instanceof Error ? err.message : String(err));
		process.exit(typeof err?.exitCode === "number" ? err.exitCode : 1);
	});
}
