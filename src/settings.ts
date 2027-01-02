import { App, PluginSettingTab, Setting } from "obsidian";
import type JournalFeedPlugin from "./main";

export interface JournalFeedSettings {
	journalFolder: string;
	dateFormat: string;
	headerFormat: string;
	templatePath: string;
	daysPerBatch: number;
	/** Chosen in the gallery itself. */
	galleryShowsAll: boolean;
}

export const DEFAULT_SETTINGS: JournalFeedSettings = {
	journalFolder: "Journal",
	dateFormat: "YYYY-MM-DD",
	headerFormat: "dddd, MMMM Do, YYYY",
	templatePath: "",
	daysPerBatch: 7,
	galleryShowsAll: false,
};

export class JournalFeedSettingTab extends PluginSettingTab {
	plugin: JournalFeedPlugin;

	constructor(app: App, plugin: JournalFeedPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	/** Applied on close: a half-typed folder or date format would create stray notes. */
	hide(): void {
		super.hide();
		this.plugin.applySettings();
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName("Journal folder")
			.setDesc("Vault-relative folder where daily notes live. Created automatically if missing.")
			.addText((text) =>
				text
					.setPlaceholder("Journal")
					.setValue(this.plugin.settings.journalFolder)
					.onChange(async (value) => {
						this.plugin.settings.journalFolder = value.trim() || "Journal";
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Date format")
			.setDesc(
				"Moment format for daily note filenames. Changing this only affects new files and which existing files the feed recognizes."
			)
			.addText((text) =>
				text
					.setPlaceholder("YYYY-MM-DD")
					.setValue(this.plugin.settings.dateFormat)
					.onChange(async (value) => {
						this.plugin.settings.dateFormat = value.trim() || "YYYY-MM-DD";
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Header format")
			.setDesc("Moment format for the day header shown in the feed (older than yesterday).")
			.addText((text) =>
				text
					.setPlaceholder("dddd, MMMM Do, YYYY")
					.setValue(this.plugin.settings.headerFormat)
					.onChange(async (value) => {
						this.plugin.settings.headerFormat = value.trim() || "dddd, MMMM Do, YYYY";
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Template file")
			.setDesc(
				"Optional vault-relative path to a markdown file whose content seeds new daily notes (copied verbatim, no Templater processing). If you prefer Templater dynamic commands, leave this blank and configure a Templater folder template for the journal folder instead — using both would duplicate content."
			)
			.addText((text) =>
				text
					.setPlaceholder("50 Reference/templates/Daily Note.md")
					.setValue(this.plugin.settings.templatePath)
					.onChange(async (value) => {
						this.plugin.settings.templatePath = value.trim();
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Days per batch")
			.setDesc("How many day sections the feed loads at a time while scrolling.")
			.addSlider((slider) =>
				slider
					.setLimits(3, 30, 1)
					.setValue(this.plugin.settings.daysPerBatch)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.daysPerBatch = value;
						await this.plugin.saveSettings();
					})
			);
	}
}
