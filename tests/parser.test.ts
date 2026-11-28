import assert from "node:assert/strict";
import test from "node:test";
import { getAncestorHeadings, parseContent } from "../src/parser";

test("parses incomplete and completed tasks in document order", () => {
	const md = [
		"# Section A",
		"- [ ] First task",
		"- [x] Done task",
		"- [X] Uppercase done",
		"1. [ ] Numbered task",
		"> - [ ] Blockquote task",
	].join("\n");

	const result = parseContent("note.md", md, {}, 1700000000000);
	assert.equal(result.headings.length, 1);
	assert.deepEqual(result.headings[0], { line: 0, level: 1, text: "Section A" });
	assert.equal(result.todos.length, 5);
	assert.deepEqual(
		result.todos.map((t) => ({ line: t.line, text: t.text, completed: t.completed })),
		[
			{ line: 1, text: "First task", completed: false },
			{ line: 2, text: "Done task", completed: true },
			{ line: 3, text: "Uppercase done", completed: true },
			{ line: 4, text: "Numbered task", completed: false },
			{ line: 5, text: "Blockquote task", completed: false },
		]
	);
});

test("skips YAML frontmatter and fenced code blocks accurately", () => {
	const md = [
		"---",
		"title: Test",
		"# not a heading",
		"- [ ] not a task in frontmatter",
		"---",
		"# Real Heading",
		"````markdown",
		"```",
		"- [ ] inside 4-backtick block",
		"# fake heading inside code block",
		"````",
		"- [ ] real task",
		"```ts",
		"const x = 1; // ``` not closing",
		"- [ ] still inside code block",
		"```",
		"- [ ] after code block",
	].join("\n");

	const result = parseContent("note.md", md, {}, 1700000000000);
	assert.deepEqual(
		result.headings.map((h) => h.text),
		["Real Heading"]
	);
	assert.deepEqual(
		result.todos.map((t) => t.text),
		["real task", "after code block"]
	);
});

test("preserves trailing # in heading text unless separated by whitespace", () => {
	const md = [
		"# C#",
		"## F# Major ##",
		"### Plain",
	].join("\n");

	const result = parseContent("note.md", md, {}, 1700000000000);
	assert.deepEqual(
		result.headings.map((h) => h.text),
		["C#", "F# Major", "Plain"]
	);
});

test("uses explicit created dates when present and caches others", () => {
	const md = [
		"- [ ] Task with tasks emoji ➕ 2026-01-15",
		"- [ ] Task with dataview created:: 2026-02-20",
		"- [ ] Plain task",
	].join("\n");

	const map: Record<string, number> = {};
	const result = parseContent("note.md", md, map, 1700000000000);
	assert.equal(result.todos[0].createdAt, "2026-01-15");
	assert.equal(result.todos[1].createdAt, "2026-02-20");
	assert.ok(result.createdMapDirty);
	assert.ok(map["note.md::Plain task"] === 1700000000000);
});

test("getAncestorHeadings resolves hierarchical parent path", () => {
	const headings = [
		{ line: 0, level: 1, text: "H1" },
		{ line: 2, level: 2, text: "H2-a" },
		{ line: 4, level: 3, text: "H3" },
		{ line: 8, level: 2, text: "H2-b" },
	];

	assert.deepEqual(
		getAncestorHeadings(headings, 6).map((h) => h.text),
		["H1", "H2-a", "H3"]
	);
	assert.deepEqual(
		getAncestorHeadings(headings, 10).map((h) => h.text),
		["H1", "H2-b"]
	);
});
