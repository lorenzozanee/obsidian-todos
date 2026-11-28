import { HeadingItem, TodoItem } from "./types";

const TASK_REGEX = /^\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s*(.*)$/;
const HEADING_REGEX = /^\s{0,3}(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/;
const FENCE_OPEN_REGEX = /^\s{0,3}(`{3,}|~{3,})(.*)$/;

export interface ParseResult {
	todos: TodoItem[];
	headings: HeadingItem[];
	activeKeys: Set<string>;
	createdMapDirty: boolean;
}

export function extractExplicitCreatedDate(text: string): string | null {
	const tasksMatch = /➕\s*(\d{4}-\d{2}-\d{2})/.exec(text);
	if (tasksMatch) return tasksMatch[1];
	const dataviewMatch = /created::\s*(\d{4}-\d{2}-\d{2})/.exec(text);
	if (dataviewMatch) return dataviewMatch[1];
	return null;
}

export function formatTimestamp(ts: number): string {
	const d = new Date(ts);
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function getAncestorHeadings(headings: HeadingItem[], line: number): HeadingItem[] {
	const stack: HeadingItem[] = [];
	for (const h of headings) {
		if (h.line >= line) break;
		while (stack.length > 0 && stack[stack.length - 1].level >= h.level) {
			stack.pop();
		}
		stack.push(h);
	}
	return stack;
}

export function parseContent(
	filePath: string,
	content: string,
	createdMap: Record<string, number>,
	now: number = Date.now()
): ParseResult {
	const lines = content.split(/\r?\n/);
	const todos: TodoItem[] = [];
	const headings: HeadingItem[] = [];
	const activeKeys = new Set<string>();
	let createdMapDirty = false;

	let startIndex = 0;
	if (lines.length > 0 && lines[0].trim() === "---") {
		for (let i = 1; i < lines.length; i++) {
			const trimmed = lines[i].trim();
			if (trimmed === "---" || trimmed === "...") {
				startIndex = i + 1;
				break;
			}
		}
	}

	let fenceChar: "`" | "~" | null = null;
	let fenceLen = 0;

	for (let i = startIndex; i < lines.length; i++) {
		const line = lines[i];

		const fenceMatch = FENCE_OPEN_REGEX.exec(line);
		if (fenceMatch) {
			const marker = fenceMatch[1];
			const ch = marker[0] as "`" | "~";
			const rest = fenceMatch[2];
			if (fenceChar === null) {
				if (ch === "`" && rest.includes("`")) {
					// Inline backtick code on a line starting with ``` is not a fenced block.
				} else {
					fenceChar = ch;
					fenceLen = marker.length;
					continue;
				}
			} else if (ch === fenceChar && marker.length >= fenceLen && rest.trim() === "") {
				fenceChar = null;
				fenceLen = 0;
				continue;
			}
		}
		if (fenceChar !== null) continue;

		const headingMatch = HEADING_REGEX.exec(line);
		if (headingMatch) {
			headings.push({
				line: i,
				level: headingMatch[1].length,
				text: headingMatch[2].trim(),
			});
			continue;
		}

		const taskMatch = TASK_REGEX.exec(line);
		if (taskMatch) {
			const completed = taskMatch[1].toLowerCase() === "x";
			const rawText = taskMatch[2].trim();
			const explicitDate = extractExplicitCreatedDate(rawText);
			let createdAt: string;

			if (explicitDate) {
				createdAt = explicitDate;
			} else {
				const key = `${filePath}::${rawText}`;
				activeKeys.add(key);
				if (!createdMap[key]) {
					createdMap[key] = now;
					createdMapDirty = true;
				}
				createdAt = formatTimestamp(createdMap[key]);
			}

			todos.push({ line: i, text: rawText, completed, createdAt });
		}
	}

	return { todos, headings, activeKeys, createdMapDirty };
}
