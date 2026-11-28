import { MarkdownView, Plugin, TFile, WorkspaceLeaf } from "obsidian";
import { getMessages } from "./i18n";
import { parseContent } from "./parser";
import { TodosSettingTab, TodosSettingsHost } from "./settings";
import { CollapsePosition, HeadingItem, TodoItem, TodosPluginData } from "./types";
import { TodosView, TodosViewHost, VIEW_TYPE_TODOS } from "./view";

export default class TodosPlugin
	extends Plugin
	implements TodosViewHost, TodosSettingsHost
{
	private currentFile: TFile | null = null;
	private todos: TodoItem[] = [];
	private headings: HeadingItem[] = [];
	private refreshTimer: number | null = null;
	private saveTimer: number | null = null;
	private createdMap: Record<string, number> = {};
	private showOutline = false;
	private doubleClickTodoToOutline = true;
	private collapsePosition: CollapsePosition = "left";

	getTodos(): TodoItem[] {
		return this.todos;
	}

	getHeadings(): HeadingItem[] {
		return this.headings;
	}

	getCurrentFile(): TFile | null {
		return this.currentFile;
	}

	isShowOutlineEnabled(): boolean {
		return this.showOutline;
	}

	async setShowOutlineEnabled(enabled: boolean): Promise<void> {
		this.showOutline = enabled;
		await this.savePluginData();
		this.renderViews();
	}

	isDoubleClickOutlineEnabled(): boolean {
		return !this.showOutline && this.doubleClickTodoToOutline;
	}

	async setDoubleClickOutlineEnabled(enabled: boolean): Promise<void> {
		this.doubleClickTodoToOutline = enabled;
		await this.savePluginData();
		this.renderViews();
	}

	getCollapsePosition(): CollapsePosition {
		return this.collapsePosition;
	}

	async setCollapsePosition(pos: CollapsePosition): Promise<void> {
		this.collapsePosition = pos;
		await this.savePluginData();
		this.renderViews();
	}

	private async savePluginData(): Promise<void> {
		await this.saveData({
			createdMap: this.createdMap,
			showOutline: this.showOutline,
			doubleClickTodoToOutline: this.doubleClickTodoToOutline,
			collapsePosition: this.collapsePosition,
		});
	}

	private scheduleSaveCreatedMap(filePath: string, activeKeys: Set<string>): void {
		if (this.saveTimer !== null) {
			window.clearTimeout(this.saveTimer);
		}
		this.saveTimer = window.setTimeout(() => {
			this.saveTimer = null;
			const prefix = `${filePath}::`;
			for (const key of Object.keys(this.createdMap)) {
				if (key.startsWith(prefix) && !activeKeys.has(key)) {
					delete this.createdMap[key];
				}
			}
			void this.savePluginData();
		}, 1500);
	}

	async onload(): Promise<void> {
		const data = (await this.loadData()) as TodosPluginData | null;
		this.createdMap = data?.createdMap ?? {};
		this.showOutline = data?.showOutline ?? false;
		this.doubleClickTodoToOutline = data?.doubleClickTodoToOutline ?? true;
		this.collapsePosition = data?.collapsePosition ?? "left";

		this.registerView(VIEW_TYPE_TODOS, (leaf) => new TodosView(leaf, this));
		this.addSettingTab(new TodosSettingTab(this.app, this));

		this.addCommand({
			id: "open-view",
			name: getMessages().openCommand,
			callback: () => {
				void this.activateView();
			},
		});

		this.app.workspace.onLayoutReady(() => {
			void this.ensureViewExists();
			void this.refreshTodos();
		});

		this.registerEvent(
			this.app.workspace.on("active-leaf-change", () => {
				this.scheduleRefresh();
			})
		);

		this.registerEvent(
			this.app.workspace.on("editor-change", () => {
				this.scheduleRefresh();
			})
		);

		this.registerEvent(
			this.app.metadataCache.on("changed", (file) => {
				if (this.currentFile && file.path === this.currentFile.path) {
					this.scheduleRefresh();
				}
			})
		);

		this.registerEvent(
			this.app.vault.on("rename", (file, oldPath) => {
				if (!(file instanceof TFile)) return;
				const oldPrefix = `${oldPath}::`;
				const newPrefix = `${file.path}::`;
				let changed = false;
				for (const key of Object.keys(this.createdMap)) {
					if (key.startsWith(oldPrefix)) {
						const newKey = newPrefix + key.slice(oldPrefix.length);
						this.createdMap[newKey] = this.createdMap[key];
						delete this.createdMap[key];
						changed = true;
					}
				}
				if (changed) {
					void this.savePluginData();
				}
			})
		);

		this.registerEvent(
			this.app.vault.on("delete", (file) => {
				if (!(file instanceof TFile)) return;
				const prefix = `${file.path}::`;
				let changed = false;
				for (const key of Object.keys(this.createdMap)) {
					if (key.startsWith(prefix)) {
						delete this.createdMap[key];
						changed = true;
					}
				}
				if (changed) {
					void this.savePluginData();
				}
			})
		);
	}

	onunload(): void {
		if (this.refreshTimer !== null) {
			window.clearTimeout(this.refreshTimer);
		}
		if (this.saveTimer !== null) {
			window.clearTimeout(this.saveTimer);
		}
	}

	private async ensureViewExists(): Promise<void> {
		if (this.app.workspace.getLeavesOfType(VIEW_TYPE_TODOS).length > 0) {
			return;
		}
		const rightLeaf = this.app.workspace.getRightLeaf(false);
		if (rightLeaf) {
			await rightLeaf.setViewState({
				type: VIEW_TYPE_TODOS,
				active: false,
			});
		}
	}

	private async activateView(): Promise<void> {
		await this.ensureViewExists();
		const leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE_TODOS)[0];
		if (leaf) {
			await this.app.workspace.revealLeaf(leaf);
		}
	}

	private scheduleRefresh(): void {
		if (this.refreshTimer !== null) {
			window.clearTimeout(this.refreshTimer);
		}
		this.refreshTimer = window.setTimeout(() => {
			this.refreshTimer = null;
			void this.refreshTodos();
		}, 100);
	}

	private async refreshTodos(): Promise<void> {
		const activeFile = this.app.workspace.getActiveFile();
		if (!activeFile || activeFile.extension !== "md") {
			this.currentFile = null;
			this.todos = [];
			this.headings = [];
			this.renderViews();
			return;
		}

		this.currentFile = activeFile;

		const markdownLeaf = this.findMarkdownLeaf(activeFile);
		const markdownView = markdownLeaf?.view;
		let content: string;
		if (markdownView instanceof MarkdownView && markdownView.editor) {
			content = markdownView.editor.getValue();
		} else {
			content = await this.app.vault.cachedRead(activeFile);
		}

		const parsed = parseContent(activeFile.path, content, this.createdMap);
		this.todos = parsed.todos;
		this.headings = parsed.headings;

		if (parsed.createdMapDirty) {
			this.scheduleSaveCreatedMap(activeFile.path, parsed.activeKeys);
		}

		this.renderViews();
	}

	private renderViews(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_TODOS)) {
			if (leaf.view instanceof TodosView) {
				leaf.view.render();
			}
		}
	}

	private findMarkdownLeaf(file: TFile): WorkspaceLeaf | null {
		const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (activeView && activeView.file?.path === file.path) {
			return activeView.leaf;
		}
		const leaves = this.app.workspace.getLeavesOfType("markdown");
		for (const leaf of leaves) {
			const view = leaf.view;
			if (view instanceof MarkdownView && view.file?.path === file.path) {
				return leaf;
			}
		}
		return null;
	}

	async jumpToLine(line: number): Promise<void> {
		if (!this.currentFile) return;

		let leaf = this.findMarkdownLeaf(this.currentFile);
		if (!leaf) {
			leaf = this.app.workspace.getLeaf(false);
			await leaf.openFile(this.currentFile);
		}

		this.app.workspace.setActiveLeaf(leaf, { focus: false });

		const view = leaf.view;
		if (view instanceof MarkdownView) {
			if (view.getMode() === "source") {
				const pos = { line, ch: 0 };
				view.editor.scrollIntoView({ from: pos, to: pos }, true);
			} else {
				view.currentMode?.applyScroll?.(line);
			}
		}
	}
}
