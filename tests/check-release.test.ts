import assert from "node:assert/strict";
import test from "node:test";
import {
	extractCheckReleaseMessage,
	isAuthUrl,
	parseCookieHeader,
} from "../scripts/check-release.mjs";

test("parseCookieHeader parses standard Cookie header into community.obsidian.md cookies", () => {
	const cookies = parseCookieHeader("session=abc=123; theme=dark; invalid");
	assert.deepEqual(cookies, [
		{
			name: "session",
			value: "abc=123",
			domain: "community.obsidian.md",
			path: "/",
			secure: true,
		},
		{
			name: "theme",
			value: "dark",
			domain: "community.obsidian.md",
			path: "/",
			secure: true,
		},
	]);
});

test("isAuthUrl detects login redirects", () => {
	assert.equal(isAuthUrl("https://community.obsidian.md/auth/login?returnTo=%2Faccount"), true);
	assert.equal(isAuthUrl("https://community.obsidian.md/account/plugins/todos/check-release"), false);
	assert.equal(isAuthUrl("not-a-url"), false);
});

test("extractCheckReleaseMessage extracts manifest sentence or final status line", () => {
	assert.equal(
		extractCheckReleaseMessage(
			"Checking...\nYour manifest points at version 1.0.3. A scan has been queued."
		),
		"Your manifest points at version 1.0.3. A scan has been queued."
	);
	assert.equal(
		extractCheckReleaseMessage("Header\nNo new release found"),
		"No new release found"
	);
	assert.equal(extractCheckReleaseMessage("   "), "");
});
