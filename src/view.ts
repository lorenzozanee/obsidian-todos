import { Component, ItemView, MarkdownRenderer, TFile, WorkspaceLeaf, setIcon } from "obsidian";
import { Messages, getMessages } from "./i18n";
import { getAncestorHeadings } from "./parser";
import { CollapsePosition, HeadingItem, TodoFilter, TodoItem } from "./types";

export const VIEW_TYPE_TODOS = "todos-view";

export interface TodosViewHost {
	getTodos(): TodoItem[];
	getHeadings(): HeadingItem[];
	getCurrentFile(): TFile | null;
	isShowOutlineEnabled(): boolean;
	isDoubleClickOutlineEnabled(): boolean;
	getCollapsePosition(): CollapsePosition;
	jumpToLine(line: number): Promise<void>;
}

interface LeafWithTabHeader extends WorkspaceLeaf {
	tabHeaderInnerIconEl?: HTMLElement;
}

export class TodosView extends ItemView {
	private host: TodosViewHost;
	private lastRenderedFilePath: string | null = null;
	private filter: TodoFilter = "incomplete";
	private tabHeaderBound = false;
	private collapsedHeadings = new Set<number>();
	private expandedTodoLines = new Set<number>();
	private renderComponent: Component | null = null;

	constructor(leaf: WorkspaceLeaf, host: TodosViewHost) {
		super(leaf);
		this.host = host;
	}

	getViewType(): string {
		return VIEW_TYPE_TODOS;
	}

	getDisplayText(): string {
		return "Todos";
	}

	getIcon(): string {
		return "check-square";
	}

	async onOpen(): Promise<void> {
		this.bindTabHeaderClick();
		this.render();
	}

	async onClose(): Promise<void> {
		this.renderComponent?.unload();
		this.renderComponent = null;
		const tabHeader = this.getTabHeaderEl();
		if (tabHeader) {
			tabHeader.querySelector(".todos-tab-badge")?.remove();
			tabHeader.removeClass("todos-tab-header");
		}
	}

	private getTabHeaderEl(): HTMLElement | null {
		return (this.leaf as LeafWithTabHeader).tabHeaderInnerIconEl?.parentElement ?? null;
	}

	private bindTabHeaderClick(): void {
		if (this.tabHeaderBound) return;
		const tabHeader = this.getTabHeaderEl();
		if (!tabHeader) return;

		this.tabHeaderBound = true;
		let wasActiveOnPointerDown = false;
		this.registerDomEvent(tabHeader, "pointerdown", () => {
			wasActiveOnPointerDown = tabHeader.classList.contains("is-active");
		});
		this.registerDomEvent(tabHeader, "click", () => {
			if (!wasActiveOnPointerDown) return;
			this.filter = this.filter === "incomplete" ? "all" : "incomplete";
			this.render();
		});
	}

	render(): void {
		this.bindTabHeaderClick();

		const container = this.contentEl;
		const allTodos = this.host.getTodos();
		const incompleteCount = allTodos.filter((t) => !t.completed).length;
		const completedCount = allTodos.length - incompleteCount;
		const totalCount = allTodos.length;

		const visibleTodos =
			this.filter === "incomplete"
				? allTodos.filter((t) => !t.completed)
				: this.filter === "completed"
					? allTodos.filter((t) => t.completed)
					: allTodos;

		const currentFile = this.host.getCurrentFile();
		const currentPath = currentFile?.path ?? null;
		const isSameFile = currentPath === this.lastRenderedFilePath;
		const prevScrollTop = isSameFile ? container.scrollTop : 0;
		if (!isSameFile) {
			this.collapsedHeadings.clear();
			this.expandedTodoLines.clear();
		}
		this.lastRenderedFilePath = currentPath;

		this.renderComponent?.unload();
		this.renderComponent = new Component();
		this.renderComponent.load();

		container.empty();
		container.addClass("todos-view-container");

		this.updateTabBadge(incompleteCount);

		const m = getMessages();
		this.renderHeader(container, incompleteCount, completedCount, totalCount, m);

		if (!currentFile) {
			container.createDiv({ cls: "todos-empty", text: m.noActiveFile });
			return;
		}

		const showOutline = this.host.isShowOutlineEnabled();
		const headings = showOutline ? this.host.getHeadings() : [];

		if (visibleTodos.length === 0 && headings.length === 0) {
			const emptyText =
				this.filter === "completed"
					? m.noCompleted
					: this.filter === "all"
						? m.noTodos
						: m.noIncomplete;
			container.createDiv({ cls: "todos-empty", text: emptyText });
			return;
		}

		const list = container.createDiv({ cls: "todos-list" });
		if (!showOutline) {
			const allHeadings = this.host.getHeadings();
			for (const todo of visibleTodos) {
				if (
					this.host.isDoubleClickOutlineEnabled() &&
					this.expandedTodoLines.has(todo.line)
				) {
					this.renderInlineOutlinePath(list, allHeadings, todo.line);
				}
				this.renderTodoItem(list, todo, currentFile.path, m);
			}
		} else {
			list.addClass("outline");
			this.renderOutlineTree(list, headings, visibleTodos, currentFile.path, m);
		}

		container.scrollTop = prevScrollTop;
	}

	private renderHeader(
		container: HTMLElement,
		incompleteCount: number,
		completedCount: number,
		totalCount: number,
		m: Messages
	): void {
		const header = container.createDiv({ cls: "todos-header" });
		header.createSpan({ cls: "todos-header-title", text: "Todos" });

		const countsEl = header.createDiv({ cls: "todos-header-counts" });

		const addPill = (filterValue: TodoFilter, count: number, label: string, cls: string) => {
			const pill = countsEl.createSpan({
				cls: `todos-header-count ${cls} ${this.filter === filterValue ? "is-selected" : ""}`,
				text: String(count),
			});
			pill.setAttribute("aria-label", label);
			pill.addEventListener("click", () => {
				this.filter = filterValue;
				this.render();
			});
		};

		addPill(
			"incomplete",
			incompleteCount,
			m.incompleteLabel(incompleteCount),
			`is-incomplete ${incompleteCount > 0 ? "has-todos" : "is-zero"}`
		);
		addPill("completed", completedCount, m.completedLabel(completedCount), "is-completed");
		addPill("all", totalCount, m.totalLabel(totalCount), "is-total");
	}

	private renderInlineOutlinePath(
		list: HTMLElement,
		allHeadings: HeadingItem[],
		todoLine: number
	): void {
		const ancestors = getAncestorHeadings(allHeadings, todoLine);
		if (ancestors.length === 0) return;

		const pathEl = list.createDiv({ cls: "todos-inline-outline" });
		ancestors.forEach((h, idx) => {
			if (idx > 0) {
				pathEl.createSpan({ cls: "todos-inline-outline-sep", text: "›" });
			}
			const btn = pathEl.createSpan({ cls: "todos-inline-outline-item", text: h.text });
			btn.addEventListener("click", (e) => {
				e.stopPropagation();
				void this.host.jumpToLine(h.line);
			});
		});
	}

	private renderOutlineTree(
		list: HTMLElement,
		headings: HeadingItem[],
		visibleTodos: TodoItem[],
		filePath: string,
		m: Messages
	): void {
		const stack: { level: number; childrenEl: HTMLElement }[] = [
			{ level: 0, childrenEl: list },
		];
		let headingIdx = 0;
		let todoIdx = 0;
		let collapsedUntilLevel: number | null = null;

		while (headingIdx < headings.length || todoIdx < visibleTodos.length) {
			const nextHeading = headings[headingIdx];
			const nextTodo = visibleTodos[todoIdx];

			if (nextHeading && (!nextTodo || nextHeading.line < nextTodo.line)) {
				if (collapsedUntilLevel !== null) {
					if (nextHeading.level > collapsedUntilLevel) {
						headingIdx++;
						continue;
					}
					collapsedUntilLevel = null;
				}

				while (stack.length > 1 && stack[stack.length - 1].level >= nextHeading.level) {
					stack.pop();
				}

				const parentEl = stack[stack.length - 1].childrenEl;
				const hasChildren = this.headingHasChildren(
					headings,
					headingIdx,
					visibleTodos,
					todoIdx
				);
				const isCollapsed = this.collapsedHeadings.has(nextHeading.line);

				const treeItem = parentEl.createDiv({ cls: "tree-item todos-tree-item" });
				this.renderHeadingItem(treeItem, nextHeading, filePath, hasChildren, isCollapsed, m);

				if (hasChildren && !isCollapsed) {
					const childrenEl = treeItem.createDiv({
						cls: "tree-item-children todos-tree-children",
					});
					stack.push({ level: nextHeading.level, childrenEl });
				} else if (isCollapsed) {
					collapsedUntilLevel = nextHeading.level;
				}

				headingIdx++;
			} else if (nextTodo) {
				if (collapsedUntilLevel !== null) {
					todoIdx++;
					continue;
				}
				const parentEl = stack[stack.length - 1].childrenEl;
				this.renderTodoItem(parentEl, nextTodo, filePath, m);
				todoIdx++;
			}
		}
	}

	private headingHasChildren(
		headings: HeadingItem[],
		headingIdx: number,
		visibleTodos: TodoItem[],
		todoIdx: number
	): boolean {
		const heading = headings[headingIdx];
		const nextHeading = headings[headingIdx + 1];
		const nextTodo = visibleTodos[todoIdx];

		if (nextHeading && nextHeading.level > heading.level) {
			return true;
		}
		if (nextTodo && (!nextHeading || nextTodo.line < nextHeading.line)) {
			return true;
		}
		return false;
	}

	private renderHeadingItem(
		list: HTMLElement,
		heading: HeadingItem,
		filePath: string,
		hasChildren: boolean,
		isCollapsed: boolean,
		m: Messages
	): void {
		const pos = this.host.getCollapsePosition();
		const wrapper = list.createDiv({
			cls: `todos-heading-wrapper is-collapse-${pos}`,
		});

		const item = wrapper.createDiv({
			cls: `tree-item-self is-clickable todos-heading-item todos-heading-level-${heading.level}`,
		});

		let collapseEl: HTMLElement | null = null;
		const createCollapseEl = (parent: HTMLElement, cls: string) => {
			const el = parent.createDiv({
				cls: `${cls} ${isCollapsed ? "is-collapsed" : ""}`,
			});
			el.setAttribute(
				"aria-label",
				isCollapsed ? m.expandSection : m.collapseSection
			);
			const iconEl = el.createSpan({ cls: "todos-heading-collapse-icon" });
			setIcon(iconEl, isCollapsed ? "chevron-right" : "chevron-down");
			el.addEventListener("click", (e) => {
				e.stopPropagation();
				if (this.collapsedHeadings.has(heading.line)) {
					this.collapsedHeadings.delete(heading.line);
				} else {
					this.collapsedHeadings.add(heading.line);
				}
				this.render();
			});
			return el;
		};

		if (pos === "left") {
			if (hasChildren) {
				collapseEl = createCollapseEl(item, "todos-heading-collapse-inline");
			} else {
				item.createSpan({ cls: "todos-heading-collapse-spacer" });
			}
		}

		const textEl = item.createSpan({ cls: "tree-item-inner todos-heading-text" });
		if (this.renderComponent) {
			void MarkdownRenderer.render(
				this.app,
				heading.text,
				textEl,
				filePath,
				this.renderComponent
			);
		}

		if (hasChildren && pos === "right") {
			collapseEl = createCollapseEl(item, "todos-heading-collapse-inline");
		}

		item.addEventListener("click", () => {
			void this.host.jumpToLine(heading.line);
		});

		if (hasChildren && pos === "bottom") {
			collapseEl = createCollapseEl(wrapper, "todos-heading-collapse-bar");
		}

		if (collapseEl) {
			const target = collapseEl;
			let hoverTimer: number | null = null;
			const clearHoverTimer = () => {
				if (hoverTimer !== null) {
					window.clearTimeout(hoverTimer);
					hoverTimer = null;
				}
			};
			this.renderComponent?.register(clearHoverTimer);

			wrapper.addEventListener("mouseenter", () => {
				clearHoverTimer();
				hoverTimer = window.setTimeout(() => {
					hoverTimer = null;
					target.addClass("is-visible");
				}, 300);
			});
			wrapper.addEventListener("mouseleave", () => {
				clearHoverTimer();
				target.removeClass("is-visible");
			});
		}
	}

	private renderTodoItem(
		list: HTMLElement,
		todo: TodoItem,
		filePath: string,
		m: Messages
	): void {
		const item = list.createDiv({
			cls: `todos-item ${todo.completed ? "is-completed" : ""}`,
		});

		const iconEl = item.createSpan({ cls: "todos-item-icon" });
		setIcon(iconEl, todo.completed ? "check-square" : "square");

		const textEl = item.createSpan({ cls: "todos-item-text" });
		const displayText = todo.text || m.emptyTodo;
		if (this.renderComponent) {
			void MarkdownRenderer.render(
				this.app,
				displayText,
				textEl,
				filePath,
				this.renderComponent
			);
		}

		item.createSpan({ cls: "todos-item-line", text: `L${todo.line + 1}` });

		item.setAttribute("aria-label", m.createdAtLabel(todo.createdAt));
		item.setAttribute("data-tooltip-position", "left");

		item.addEventListener("click", () => {
			void this.host.jumpToLine(todo.line);
		});

		item.addEventListener("dblclick", (e) => {
			if (this.host.isShowOutlineEnabled() || !this.host.isDoubleClickOutlineEnabled()) {
				return;
			}
			e.stopPropagation();
			if (this.expandedTodoLines.has(todo.line)) {
				this.expandedTodoLines.delete(todo.line);
			} else {
				this.expandedTodoLines.add(todo.line);
			}
			this.render();
		});
	}

	private updateTabBadge(count: number): void {
		const tabHeader = this.getTabHeaderEl();
		if (!tabHeader) return;

		tabHeader.addClass("todos-tab-header");
		let badge = tabHeader.querySelector<HTMLElement>(".todos-tab-badge");
		if (!badge) {
			badge = tabHeader.createSpan({ cls: "todos-tab-badge" });
		}
		if (count > 0) {
			badge.setText(count > 99 ? "99+" : String(count));
			badge.addClass("is-visible");
		} else {
			badge.setText("");
			badge.removeClass("is-visible");
		}
	}
}
