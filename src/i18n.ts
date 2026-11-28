import { getLanguage } from "obsidian";

export interface Messages {
	openCommand: string;
	noActiveFile: string;
	noIncomplete: string;
	noCompleted: string;
	noTodos: string;
	emptyTodo: string;
	incompleteLabel: (n: number) => string;
	completedLabel: (n: number) => string;
	totalLabel: (n: number) => string;
	createdAtLabel: (time: string) => string;
	settingShowOutlineName: string;
	settingShowOutlineDesc: string;
	settingDblClickOutlineName: string;
	settingDblClickOutlineDesc: string;
	settingDblClickDisabledDesc: string;
	settingCollapsePosName: string;
	settingCollapsePosDesc: string;
	collapsePosLeft: string;
	collapsePosRight: string;
	collapsePosBottom: string;
	collapseSection: string;
	expandSection: string;
}

export function getMessages(): Messages {
	const isZh = getLanguage().toLowerCase().startsWith("zh");
	if (isZh) {
		return {
			openCommand: "打开 Todos 视图",
			noActiveFile: "当前没有打开的 Markdown 文件",
			noIncomplete: "没有未完成的待办",
			noCompleted: "没有已完成的待办",
			noTodos: "没有待办",
			emptyTodo: "(空白待办)",
			incompleteLabel: (n) => `未完成: ${n}`,
			completedLabel: (n) => `已完成: ${n}`,
			totalLabel: (n) => `全部: ${n}`,
			createdAtLabel: (time) => `创建时间: ${time}`,
			settingShowOutlineName: "在 Todos 中显示大纲 (Outline)",
			settingShowOutlineDesc:
				"开启后，在 Todos 视图中按文章大纲结构显示所有标题，可查看待办所属标题并点击跳转（默认关闭）",
			settingDblClickOutlineName: "双击待办显示所属大纲",
			settingDblClickOutlineDesc:
				"双击某条待办时，显示其所属的大纲标题路径并支持点击跳转（开启上方“显示大纲”时不可用）",
			settingDblClickDisabledDesc: "已开启“在 Todos 中显示大纲”，此项自动禁用",
			settingCollapsePosName: "大纲折叠按钮位置",
			settingCollapsePosDesc: "选择悬停标题时折叠按钮出现的位置（默认左侧）",
			collapsePosLeft: "左侧",
			collapsePosRight: "右侧",
			collapsePosBottom: "下侧",
			collapseSection: "折叠此标题下所有内容",
			expandSection: "展开此标题下所有内容",
		};
	}

	return {
		openCommand: "Open Todos view",
		noActiveFile: "No active Markdown file",
		noIncomplete: "No incomplete todos",
		noCompleted: "No completed todos",
		noTodos: "No todos",
		emptyTodo: "(Empty todo)",
		incompleteLabel: (n) => `Incomplete: ${n}`,
		completedLabel: (n) => `Completed: ${n}`,
		totalLabel: (n) => `All: ${n}`,
		createdAtLabel: (time) => `Created: ${time}`,
		settingShowOutlineName: "Show outline in Todos",
		settingShowOutlineDesc:
			"Display all document headings in the Todos view to see which section each todo belongs to (off by default).",
		settingDblClickOutlineName: "Double-click todo to show its outline",
		settingDblClickOutlineDesc:
			"Double-click a todo to reveal its parent outline headings and jump on click (disabled when Show outline is enabled).",
		settingDblClickDisabledDesc: "Disabled while Show outline in Todos is enabled.",
		settingCollapsePosName: "Outline collapse button position",
		settingCollapsePosDesc:
			"Choose where the collapse button appears when hovering a heading (default: Left).",
		collapsePosLeft: "Left",
		collapsePosRight: "Right",
		collapsePosBottom: "Bottom",
		collapseSection: "Collapse all under this heading",
		expandSection: "Expand all under this heading",
	};
}
