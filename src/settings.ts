import {
	App,
	Plugin,
	PluginSettingTab,
	Setting,
	SettingDefinitionItem,
	requireApiVersion,
} from "obsidian";
import { getMessages } from "./i18n";
import { CollapsePosition } from "./types";

export interface TodosSettingsHost {
	isShowOutlineEnabled(): boolean;
	setShowOutlineEnabled(enabled: boolean): Promise<void>;
	isDoubleClickOutlineEnabled(): boolean;
	setDoubleClickOutlineEnabled(enabled: boolean): Promise<void>;
	getCollapsePosition(): CollapsePosition;
	setCollapsePosition(pos: CollapsePosition): Promise<void>;
}

type SettingKey = "showOutline" | "collapsePosition" | "doubleClickTodoToOutline";

export class TodosSettingTab extends PluginSettingTab {
	private host: TodosSettingsHost;

	constructor(app: App, plugin: Plugin & TodosSettingsHost) {
		super(app, plugin);
		this.host = plugin;
	}

	getSettingDefinitions(): SettingDefinitionItem<SettingKey>[] {
		const m = getMessages();
		const showOutlineOn = this.host.isShowOutlineEnabled();

		return [
			{
				name: m.settingShowOutlineName,
				desc: m.settingShowOutlineDesc,
				control: {
					type: "toggle",
					key: "showOutline",
					defaultValue: false,
				},
			},
			{
				name: m.settingCollapsePosName,
				desc: m.settingCollapsePosDesc,
				control: {
					type: "dropdown",
					key: "collapsePosition",
					defaultValue: "left",
					options: {
						left: m.collapsePosLeft,
						right: m.collapsePosRight,
						bottom: m.collapsePosBottom,
					},
					disabled: () => !this.host.isShowOutlineEnabled(),
				},
			},
			{
				name: m.settingDblClickOutlineName,
				desc: showOutlineOn ? m.settingDblClickDisabledDesc : m.settingDblClickOutlineDesc,
				control: {
					type: "toggle",
					key: "doubleClickTodoToOutline",
					defaultValue: true,
					disabled: () => this.host.isShowOutlineEnabled(),
				},
			},
		];
	}

	getControlValue(key: SettingKey): unknown {
		switch (key) {
			case "showOutline":
				return this.host.isShowOutlineEnabled();
			case "collapsePosition":
				return this.host.getCollapsePosition();
			case "doubleClickTodoToOutline":
				return this.host.isShowOutlineEnabled()
					? false
					: this.host.isDoubleClickOutlineEnabled();
		}
	}

	async setControlValue(key: SettingKey, value: unknown): Promise<void> {
		switch (key) {
			case "showOutline":
				await this.host.setShowOutlineEnabled(Boolean(value));
				if (requireApiVersion("1.13.0")) {
					this.update();
				}
				break;
			case "collapsePosition":
				if (value === "left" || value === "right" || value === "bottom") {
					await this.host.setCollapsePosition(value);
				}
				break;
			case "doubleClickTodoToOutline":
				await this.host.setDoubleClickOutlineEnabled(Boolean(value));
				break;
		}
	}

	// Fallback for Obsidian versions older than 1.13.0.
	display(): void {
		this.renderSettings();
	}

	private renderSettings(): void {
		const { containerEl } = this;
		const m = getMessages();
		containerEl.empty();

		new Setting(containerEl)
			.setName(m.settingShowOutlineName)
			.setDesc(m.settingShowOutlineDesc)
			.addToggle((toggle) =>
				toggle
					.setValue(this.host.isShowOutlineEnabled())
					.onChange(async (value) => {
						await this.host.setShowOutlineEnabled(value);
						this.renderSettings();
					})
			);

		const showOutlineOn = this.host.isShowOutlineEnabled();

		const collapsePosSetting = new Setting(containerEl)
			.setName(m.settingCollapsePosName)
			.setDesc(m.settingCollapsePosDesc)
			.addDropdown((dropdown) =>
				dropdown
					.addOption("left", m.collapsePosLeft)
					.addOption("right", m.collapsePosRight)
					.addOption("bottom", m.collapsePosBottom)
					.setValue(this.host.getCollapsePosition())
					.setDisabled(!showOutlineOn)
					.onChange(async (value) => {
						await this.host.setCollapsePosition(value as CollapsePosition);
					})
			);
		collapsePosSetting.settingEl.addClass("todos-sub-setting");
		if (!showOutlineOn) {
			collapsePosSetting.settingEl.addClass("is-disabled");
		}

		new Setting(containerEl)
			.setName(m.settingDblClickOutlineName)
			.setDesc(showOutlineOn ? m.settingDblClickDisabledDesc : m.settingDblClickOutlineDesc)
			.addToggle((toggle) => {
				toggle
					.setValue(showOutlineOn ? false : this.host.isDoubleClickOutlineEnabled())
					.setDisabled(showOutlineOn)
					.onChange(async (value) => {
						await this.host.setDoubleClickOutlineEnabled(value);
					});
			});
	}
}
