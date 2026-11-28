import { App, Plugin, PluginSettingTab, Setting } from "obsidian";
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

export class TodosSettingTab extends PluginSettingTab {
	private host: TodosSettingsHost;

	constructor(app: App, plugin: Plugin & TodosSettingsHost) {
		super(app, plugin);
		this.host = plugin;
	}

	display(): void {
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
						this.display();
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
