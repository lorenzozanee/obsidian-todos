export type TodoFilter = "incomplete" | "completed" | "all";
export type CollapsePosition = "left" | "right" | "bottom";

export interface TodoItem {
	line: number;
	text: string;
	completed: boolean;
	createdAt: string;
}

export interface HeadingItem {
	line: number;
	level: number;
	text: string;
}

export interface TodosPluginData {
	createdMap?: Record<string, number>;
	showOutline?: boolean;
	doubleClickTodoToOutline?: boolean;
	collapsePosition?: CollapsePosition;
}
