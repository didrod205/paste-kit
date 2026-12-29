import { App, Editor, MarkdownFileInfo, MarkdownView, Menu, Modal, Notice, Plugin, PluginSettingTab, Setting, TAbstractFile, TFile, normalizePath } from "obsidian";
import { AutoAction, IMAGE_EXT, MAX_AI_CHARS, cleanUrlsInText, fitSize, fixPdfText, imageOnLine, isTsv, looksLikeCsv, parseDelimited, planPaste, toList, toMarkdownTable, toPlain, toQuote } from "./core";
import { AiMode, AiResult, Auth, ProError, TRIAL_RUNS, activateLicense, buyUrl, deactivateLicense, imageToText, newTrialId, pasteAi, utcDay } from "./pro";

type ImagePaste = "keep" | "ask";

interface PasteKitSettings {
	tables: boolean;
	pdf: boolean;
	links: boolean;
	linkOnSelection: boolean;
	extraParams: string;
	notice: boolean;
	imagePaste: ImagePaste;
	imageHintShown: boolean;
	licenseKey: string;
	instanceId: string;
	licenseEmail: string;
	licensePlan: string;
	trialId: string;
	trialDay: string;
	trialLeft: number;
}

const DEFAULT_SETTINGS: PasteKitSettings = {
	tables: true,
	pdf: true,
	links: true,
	linkOnSelection: true,
	extraParams: "",
	notice: true,
	imagePaste: "keep",
	imageHintShown: false,
	licenseKey: "",
	instanceId: "",
	licenseEmail: "",
	licensePlan: "",
	trialId: "",
	trialDay: "",
	trialLeft: TRIAL_RUNS,
};

const DONE: Record<Exclude<AutoAction, null>, string> = {
	table: "Pasted as a table",
	pdf: "Cleaned up PDF line breaks",
	link: "Pasted as a link",
	url: "Removed tracking from the link",
};

const AI_MODES: { mode: AiMode; name: string; title: string }[] = [
	{ mode: "tasks", name: "Paste as tasks (Pro)", title: "Tasks" },
	{ mode: "summary", name: "Paste as summary (Pro)", title: "Summary" },
	{ mode: "table", name: "Paste as table, AI (Pro)", title: "Table" },
];

const MAX_SIDE = 1800;

export default class PasteKitPlugin extends Plugin {
	settings: PasteKitSettings = { ...DEFAULT_SETTINGS };

	async onload() {
		await this.loadSettings();
		if (!this.settings.trialId) {
			this.settings.trialId = newTrialId();
			await this.saveData(this.settings);
		}

		this.registerEvent(this.app.workspace.on("editor-paste", (evt, editor, info) => this.onPaste(evt, editor, info)));

		this.addCommand({ id: "paste-plain", name: "Paste as plain text", editorCallback: (e) => void this.withClipboard(e, (t) => toPlain(t)) });
		this.addCommand({ id: "paste-quote", name: "Paste as quote", editorCallback: (e) => void this.withClipboard(e, (t) => toQuote(t)) });
		this.addCommand({ id: "paste-list", name: "Paste as list", editorCallback: (e) => void this.withClipboard(e, (t) => toList(t)) });
		this.addCommand({ id: "paste-checklist", name: "Paste as checklist", editorCallback: (e) => void this.withClipboard(e, (t) => toList(t, true)) });
		this.addCommand({
			id: "paste-table",
			name: "Paste CSV or spreadsheet rows as table",
			editorCallback: (e) =>
				void this.withClipboard(e, (t) => {
					if (!isTsv(t) && !looksLikeCsv(t)) {
						new Notice("The clipboard does not look like CSV or spreadsheet rows.");
						return null;
					}
					return toMarkdownTable(parseDelimited(t));
				}),
		});
		this.addCommand({ id: "paste-pdf", name: "Paste with PDF line breaks fixed", editorCallback: (e) => void this.withClipboard(e, (t) => fixPdfText(t)) });
		this.addCommand({ id: "paste-unchanged", name: "Paste without changes", editorCallback: (e) => void this.withClipboard(e, (t) => t) });
		this.addCommand({
			id: "fix-selection",
			name: "Fix PDF line breaks in selection",
			editorCheckCallback: (checking, e) => {
				if (!e.getSelection()) return false;
				if (!checking) e.replaceSelection(fixPdfText(e.getSelection()));
				return true;
			},
		});
		this.addCommand({
			id: "clean-links-selection",
			name: "Remove tracking from links in selection",
			editorCheckCallback: (checking, e) => {
				if (!e.getSelection()) return false;
				if (!checking) e.replaceSelection(cleanUrlsInText(e.getSelection(), this.extraParams()));
				return true;
			},
		});

		// Pro
		this.addCommand({ id: "paste-image-text", name: "Paste image as text (Pro)", editorCallback: (e) => void this.pasteImageAsText(e) });
		for (const m of AI_MODES) this.addCommand({ id: `ai-${m.mode}`, name: m.name, editorCallback: (e) => void this.aiPaste(e, m.mode) });
		this.addCommand({
			id: "extract-image-line",
			name: "Extract text from image on this line (Pro)",
			editorCheckCallback: (checking, e, ctx) => {
				const file = this.imageAtCursor(e, ctx.file);
				if (!file) return false;
				if (!checking) void this.extractToEditor(e, file);
				return true;
			},
		});

		this.registerEvent(
			this.app.workspace.on("editor-menu", (menu: Menu, editor: Editor, info: MarkdownView | MarkdownFileInfo) => {
				const file = this.imageAtCursor(editor, info.file);
				if (file)
					menu.addItem((i) =>
						i
							.setTitle("Extract text from image (Paste Kit)")
							.setIcon("scan-text")
							.onClick(() => void this.extractToEditor(editor, file)),
					);
			}),
		);
		this.registerEvent(
			this.app.workspace.on("file-menu", (menu: Menu, file: TAbstractFile) => {
				if (file instanceof TFile && IMAGE_EXT.includes(file.extension.toLowerCase()))
					menu.addItem((i) =>
						i
							.setTitle("Extract text to new note (Paste Kit)")
							.setIcon("scan-text")
							.onClick(() => void this.extractToNote(file)),
					);
			}),
		);

		this.addSettingTab(new PasteKitSettingTab(this.app, this));
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, (await this.loadData()) as Partial<PasteKitSettings> | null);
	}
	async saveSettings() {
		await this.saveData(this.settings);
	}

	get isPro(): boolean {
		return !!(this.settings.licenseKey && this.settings.instanceId);
	}
	get trialLeft(): number {
		return this.settings.trialDay === utcDay() ? this.settings.trialLeft : TRIAL_RUNS;
	}
	trialText(): string {
		const n = this.trialLeft;
		return n > 0 ? `Free trial: ${n} AI paste${n === 1 ? "" : "s"} left today` : "Free trial used up for today";
	}
	auth(): Auth {
		const s = this.settings;
		return this.isPro ? { key: s.licenseKey, instanceId: s.instanceId } : { trialId: s.trialId };
	}
	async setTrialLeft(n: number) {
		this.settings.trialDay = utcDay();
		this.settings.trialLeft = Math.max(0, n);
		await this.saveSettings();
	}
	extraParams(): string[] {
		return this.settings.extraParams
			.split(/[\s,]+/)
			.map((s) => s.trim())
			.filter(Boolean);
	}
	openSettings() {
		const setting = (this.app as unknown as { setting?: { open(): void; openTabById(id: string): void } }).setting;
		setting?.open();
		setting?.openTabById(this.manifest.id);
	}

	// ---------- Ordinary paste ----------

	private onPaste(evt: ClipboardEvent, editor: Editor, info: MarkdownView | MarkdownFileInfo) {
		if (evt.defaultPrevented || !evt.clipboardData) return;
		const data = evt.clipboardData;
		const text = data.getData("text/plain");
		const html = data.getData("text/html");
		const image = Array.from(data.files).find((f) => f.type.startsWith("image/"));

		if (image && !text && this.settings.imagePaste === "ask") {
			evt.preventDefault();
			new ImageChoiceModal(this.app, this, image, editor, info.file?.path ?? "").open();
			return;
		}
		if (image && !text && !this.settings.imageHintShown) {
			// Shown once, ever: most people do not know a pasted image can become text.
			this.settings.imageHintShown = true;
			void this.saveSettings();
			new Notice('Paste Kit tip: right-click a pasted image and choose "Extract text from image" to get its text as Markdown. ' + (this.isPro ? "" : `${TRIAL_RUNS} free a day.`), 12000);
		}
		if (!text) return;
		const s = this.settings;
		const plan = planPaste(text, html, editor.getSelection(), { tables: s.tables, pdf: s.pdf, links: s.links, linkOnSelection: s.linkOnSelection, extraParams: this.extraParams() });
		if (!plan.action) return;
		evt.preventDefault();
		editor.replaceSelection(plan.output);
		if (s.notice) new Notice(`${DONE[plan.action]}. Undo to get the original back.`, 2500);
	}

	private async readClipboard(): Promise<string | null> {
		try {
			return await navigator.clipboard.readText();
		} catch {
			new Notice("Could not read the clipboard. Use the normal paste shortcut instead.");
			return null;
		}
	}

	private async withClipboard(editor: Editor, fn: (t: string) => string | null) {
		const t = await this.readClipboard();
		if (t === null) return;
		if (!t) {
			new Notice("The clipboard has no text.");
			return;
		}
		const out = fn(t);
		if (out !== null) editor.replaceSelection(out);
	}

	// ---------- Pro ----------

	upgrade(reason: string, from: string) {
		new UpgradeModal(this.app, this, reason, from).open();
	}

	private gate(): boolean {
		if (this.isPro || this.trialLeft > 0) return true;
		this.upgrade(`You have used today's free trial (${TRIAL_RUNS} AI pastes). It comes back tomorrow (midnight UTC). E:LAB Pro gives you up to 150 AI requests a day. Table, PDF and link clean-up stay free.`, "limit");
		return false;
	}

	private handleError(e: unknown) {
		if (e instanceof ProError && e.status === 429 && (e.limit === "trial" || e.limit === "trial_busy")) {
			if (e.limit === "trial") void this.setTrialLeft(e.trial?.remaining ?? 0);
			this.upgrade(e.message, "limit");
		} else if (e instanceof ProError && e.status === 429) new InfoModal(this.app, "Daily limit reached", e.message + " The free clean-up features keep working.").open();
		else if (e instanceof ProError && e.status === 401) new InfoModal(this.app, "E:LAB Pro needs attention", e.message, () => this.openSettings()).open();
		else new InfoModal(this.app, "Something went wrong", (e as Error).message || String(e)).open();
	}

	private leftText(r: AiResult): string | undefined {
		if (r.trial) return `Free trial: ${r.trial.remaining} AI paste${r.trial.remaining === 1 ? "" : "s"} left today.`;
		if (r.remaining !== undefined) return `${r.remaining} AI requests left today.`;
		return undefined;
	}

	/** Runs a Pro request with a "working" notice and shows the result for review before it goes into the note. */
	async runPro(title: string, job: () => Promise<AiResult>, insert: (text: string) => void, source?: string) {
		if (!this.gate()) return;
		const working = new Notice(`${title}: working…`, 0);
		try {
			const r = await job();
			working.hide();
			if (r.trial) await this.setTrialLeft(r.trial.remaining);
			new ResultModal(this.app, this, title, r.text, this.leftText(r), !!r.trial, insert, source).open();
		} catch (e) {
			working.hide();
			this.handleError(e);
		}
	}

	async aiPaste(editor: Editor, mode: AiMode) {
		if (!this.gate()) return;
		const t = editor.getSelection() || (await this.readClipboard());
		if (t === null) return;
		if (!t.trim()) {
			new Notice("Copy some text first, or select text in the note.");
			return;
		}
		if (t.length > MAX_AI_CHARS) {
			new InfoModal(this.app, "That is a lot of text", `AI pastes work on up to ${MAX_AI_CHARS.toLocaleString()} characters at a time (this is ${t.length.toLocaleString()}).`).open();
			return;
		}
		const m = AI_MODES.find((x) => x.mode === mode);
		await this.runPro(m?.title ?? "AI paste", () => pasteAi(this.auth(), t, mode), (out) => editor.replaceSelection(out));
	}

	private async clipboardImage(): Promise<Blob | null> {
		try {
			const items = await navigator.clipboard.read();
			for (const item of items) {
				const type = item.types.find((ty) => ty.startsWith("image/"));
				if (type) return await item.getType(type);
			}
		} catch {
			// fall through
		}
		return null;
	}

	async pasteImageAsText(editor: Editor) {
		if (!this.gate()) return;
		const blob = await this.clipboardImage();
		if (!blob) {
			new Notice("The clipboard has no image. Copy a screenshot or a photo first.");
			return;
		}
		await this.ocrBlob(blob, (out) => editor.replaceSelection(out));
	}

	async ocrBlob(blob: Blob, insert: (t: string) => void, source?: string) {
		let url: string;
		try {
			url = await shrink(blob);
		} catch {
			new InfoModal(this.app, "Can't read this image", "Paste Kit could not open this image format. Try PNG, JPEG or WebP.").open();
			return;
		}
		await this.runPro("Image to text", () => imageToText(this.auth(), url), insert, source);
	}

	imageAtCursor(editor: Editor, from: TFile | null): TFile | null {
		const link = imageOnLine(editor.getLine(editor.getCursor().line));
		if (!link) return null;
		return this.app.metadataCache.getFirstLinkpathDest(link, from?.path ?? "") ?? this.app.vault.getFileByPath(normalizePath(link));
	}

	private async fileBlob(file: TFile): Promise<Blob> {
		const buf = await this.app.vault.readBinary(file);
		const ext = file.extension.toLowerCase();
		return new Blob([buf], { type: `image/${ext === "jpg" ? "jpeg" : ext}` });
	}

	async extractToEditor(editor: Editor, file: TFile) {
		if (!this.gate()) return;
		const line = editor.getCursor().line;
		await this.ocrBlob(
			await this.fileBlob(file),
			(out) => {
				const end = editor.getLine(line).length;
				editor.replaceRange(`\n\n${out}\n`, { line, ch: end });
			},
			file.name,
		);
	}

	async extractToNote(file: TFile) {
		if (!this.gate()) return;
		await this.ocrBlob(
			await this.fileBlob(file),
			(out) => void this.writeNote(file, out),
			file.name,
		);
	}

	private async writeNote(file: TFile, text: string) {
		const folder = file.parent?.path && file.parent.path !== "/" ? file.parent.path + "/" : "";
		let path = normalizePath(`${folder}${file.basename} (text).md`);
		for (let i = 2; this.app.vault.getAbstractFileByPath(path); i++) path = normalizePath(`${folder}${file.basename} (text ${i}).md`);
		const link = this.app.fileManager.generateMarkdownLink(file, path);
		const note = await this.app.vault.create(path, `!${link}\n\n${text}\n`);
		await this.app.workspace.getLeaf(true).openFile(note);
	}

	async saveImage(blob: File, editor: Editor, sourcePath: string) {
		const ext = (blob.type.split("/")[1] || "png").replace("jpeg", "jpg").replace(/\+.*$/, "");
		const name = `Pasted image ${stamp(new Date())}.${ext}`;
		const path = await this.app.fileManager.getAvailablePathForAttachment(name, sourcePath);
		const file = await this.app.vault.createBinary(path, await blob.arrayBuffer());
		editor.replaceSelection("!" + this.app.fileManager.generateMarkdownLink(file, sourcePath));
	}
}

/** Same file name pattern as Obsidian's own pasted images: YYYYMMDDHHmmss. */
function stamp(d: Date): string {
	const p = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Downscales an image to at most MAX_SIDE px and returns a JPEG data URL (keeps text readable, keeps uploads small). */
async function shrink(blob: Blob): Promise<string> {
	const bmp = await createImageBitmap(blob);
	const { w, h } = fitSize(bmp.width, bmp.height, MAX_SIDE);
	const canvas = createEl("canvas");
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("no canvas");
	ctx.fillStyle = "#ffffff";
	ctx.fillRect(0, 0, w, h);
	ctx.drawImage(bmp, 0, 0, w, h);
	bmp.close();
	return canvas.toDataURL("image/jpeg", 0.88);
}

class ImageChoiceModal extends Modal {
	constructor(app: App, private plugin: PasteKitPlugin, private image: File, private editor: Editor, private sourcePath: string) {
		super(app);
	}
	onOpen() {
		this.titleEl.setText("Paste image");
		this.contentEl.createEl("p", { text: "Insert the image as usual, or turn the text in it into Markdown." });
		if (!this.plugin.isPro) this.contentEl.createEl("p", { cls: "paste-kit-trial", text: this.plugin.trialText() + "." });
		new Setting(this.contentEl)
			.addButton((b) =>
				b.setButtonText("Insert image").onClick(() => {
					this.close();
					void this.plugin.saveImage(this.image, this.editor, this.sourcePath);
				}),
			)
			.addButton((b) =>
				b
					.setButtonText("Paste as text")
					.setCta()
					.onClick(() => {
						this.close();
						void this.plugin.ocrBlob(this.image, (out) => this.editor.replaceSelection(out));
					}),
			);
	}
	onClose() {
		this.contentEl.empty();
	}
}

class ResultModal extends Modal {
	private value: string;
	constructor(
		app: App,
		private plugin: PasteKitPlugin,
		private heading: string,
		text: string,
		private left: string | undefined,
		private trial: boolean,
		private insert: (t: string) => void,
		private source?: string,
	) {
		super(app);
		this.value = text;
	}
	onOpen() {
		const c = this.contentEl;
		this.titleEl.setText(this.source ? `${this.heading}: ${this.source}` : this.heading);
		c.addClass("paste-kit-result");
		c.createEl("p", { cls: "paste-kit-muted", text: "Check and edit the result, then insert it." });
		const ta = c.createEl("textarea", { cls: "paste-kit-text" });
		ta.value = this.value;
		ta.rows = 14;
		ta.addEventListener("input", () => (this.value = ta.value));
		if (this.left) {
			const r = c.createEl("p", { cls: "paste-kit-trial", text: this.left + " " });
			if (this.trial) r.createEl("a", { text: "Get 150 a day with Pro", href: buyUrl("result") });
		}
		new Setting(c)
			.addButton((b) =>
				b.setButtonText("Copy").onClick(() => {
					void navigator.clipboard.writeText(this.value).then(() => new Notice("Copied."));
				}),
			)
			.addButton((b) =>
				b
					.setButtonText("Insert")
					.setCta()
					.onClick(() => {
						this.insert(this.value);
						this.close();
					}),
			);
		window.setTimeout(() => ta.focus(), 0);
	}
	onClose() {
		this.contentEl.empty();
	}
}

class UpgradeModal extends Modal {
	constructor(app: App, private plugin: PasteKitPlugin, private reason: string, private from: string) {
		super(app);
	}
	onOpen() {
		const c = this.contentEl;
		this.titleEl.setText(this.from === "limit" ? "Free trial used up for today" : "This is an E:LAB Pro feature");
		c.addClass("paste-kit-upgrade");
		c.createEl("p", { text: this.reason });
		const ul = c.createEl("ul");
		[
			"Paste a screenshot, photo or handwritten page as editable Markdown, tables included",
			"Turn a pasted email or chat into a task list, a summary or a table",
			"No API key to set up, up to 150 AI requests a day",
			"The same key also unlocks Pro in Vault Tidy, Tapescript, Tighten and Mindline",
		].forEach((t) => ul.createEl("li", { text: t }));
		c.createEl("p", { cls: "paste-kit-muted", text: "$29/year ($2.42 a month) or $4/month. 30-day money-back guarantee, cancel anytime. Your key appears right after checkout." });
		new Setting(c)
			.addButton((b) =>
				b.setButtonText("I have a key").onClick(() => {
					this.close();
					this.plugin.openSettings();
				}),
			)
			.addButton((b) =>
				b
					.setButtonText("See plans")
					.setCta()
					.onClick(() => {
						window.open(buyUrl(this.from));
						this.close();
					}),
			);
	}
	onClose() {
		this.contentEl.empty();
	}
}

class InfoModal extends Modal {
	constructor(app: App, private heading: string, private body: string, private settings?: () => void) {
		super(app);
	}
	onOpen() {
		this.titleEl.setText(this.heading);
		this.contentEl.createEl("p", { text: this.body });
		const s = new Setting(this.contentEl);
		if (this.settings)
			s.addButton((b) =>
				b.setButtonText("Open settings").onClick(() => {
					this.close();
					this.settings?.();
				}),
			);
		s.addButton((b) => b.setButtonText("OK").setCta().onClick(() => this.close()));
	}
	onClose() {
		this.contentEl.empty();
	}
}

class PasteKitSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: PasteKitPlugin) {
		super(app, plugin);
	}

	private async deactivate() {
		const s = this.plugin.settings;
		await deactivateLicense(s.licenseKey, s.instanceId);
		s.licenseKey = s.instanceId = s.licenseEmail = s.licensePlan = "";
		await this.plugin.saveSettings();
		this.display();
	}

	private async activate(key: string, button: { setDisabled(d: boolean): unknown }) {
		const s = this.plugin.settings;
		if (!key) return;
		button.setDisabled(true);
		try {
			const r = await activateLicense(key, `Paste Kit on ${this.app.vault.getName()}`);
			s.licenseKey = key.toUpperCase();
			s.instanceId = r.instanceId;
			s.licenseEmail = r.email ?? "";
			s.licensePlan = r.plan ?? "";
			await this.plugin.saveSettings();
			new Notice("E:LAB Pro activated.");
			this.display();
		} catch (e) {
			new Notice((e as Error).message);
			button.setDisabled(false);
		}
	}

	display() {
		const { containerEl } = this;
		containerEl.empty();
		const s = this.plugin.settings;
		const save = () => void this.plugin.saveSettings();
		const toggle = (name: string, desc: string, key: "tables" | "pdf" | "links" | "linkOnSelection" | "notice") =>
			new Setting(containerEl)
				.setName(name)
				.setDesc(desc)
				.addToggle((t) =>
					t.setValue(s[key]).onChange((v) => {
						s[key] = v;
						save();
					}),
				);

		new Setting(containerEl).setName("When you paste").setHeading();
		toggle("Spreadsheet rows to table", "Rows copied from Excel, Google Sheets, Numbers or LibreOffice become a Markdown table.", "tables");
		toggle("Fix text copied from PDFs", "Joins broken lines into paragraphs, fixes split words and ligatures, turns bullets into a list and drops page numbers.", "pdf");
		toggle("Remove tracking from links", "Strips utm_*, fbclid, gclid, YouTube si= and other trackers from pasted links.", "links");
		toggle("Paste a link over selected text", "Selected text becomes [text](link).", "linkOnSelection");
		toggle("Show a short notice", "Says what changed. Undo always brings back the original paste.", "notice");
		new Setting(containerEl)
			.setName("Extra parameters to remove")
			.setDesc("Comma separated, for example ref, source.")
			.addText((t) =>
				t
					.setPlaceholder("ref, source")
					.setValue(s.extraParams)
					.onChange((v) => {
						s.extraParams = v;
						save();
					}),
			);
		new Setting(containerEl)
			.setName("When you paste an image")
			.setDesc('"Ask" lets you choose between the image and its text (Pro). "Keep" leaves image pastes alone.')
			.addDropdown((d) =>
				d
					.addOption("keep", "Keep as image")
					.addOption("ask", "Ask every time")
					.setValue(s.imagePaste)
					.onChange((v) => {
						s.imagePaste = v === "ask" ? "ask" : "keep";
						save();
					}),
			);

		new Setting(containerEl).setName("E:LAB Pro").setHeading();
		const box = containerEl.createDiv({ cls: "paste-kit-pro-box" });
		if (this.plugin.isPro) {
			box.createEl("p", { text: `Pro is active${s.licenseEmail ? ` for ${s.licenseEmail}` : ""}. Thanks for supporting E:LAB.` });
			new Setting(containerEl)
				.setName("License key")
				.setDesc(s.licenseKey.replace(/^(VT-\w{5})-.*$/, "$1-•••••-•••••-•••••"))
				.addButton((b) => b.setButtonText("Deactivate on this device").onClick(() => void this.deactivate()));
		} else {
			box.createEl("p", {
				text: "Table, PDF and link clean-up are free forever and run on your device. Pro adds image to text (screenshots, photos, handwriting) and AI pastes (tasks, summary, table), which run on our server (Cloudflare). One E:LAB Pro key also unlocks Pro in Vault Tidy, Tapescript, Tighten and Mindline.",
			});
			box.createEl("p", { cls: "paste-kit-trial", text: `${this.plugin.trialText()} (no key needed, resets at midnight UTC).` });
			box.createEl("p", { cls: "paste-kit-muted", text: "$29/year ($2.42 a month) or $4/month · 30-day money-back guarantee · Already have a Vault Tidy Pro key? It works here too." });
			let key = "";
			new Setting(containerEl)
				.setName("License key")
				.setDesc("Paste your E:LAB Pro (Vault Tidy Pro) key.")
				.addText((t) => t.setPlaceholder("VT-XXXXX-XXXXX-XXXXX-XXXXX").onChange((v) => (key = v.trim())))
				.addButton((b) =>
					b
						.setButtonText("Activate")
						.setCta()
						.onClick(() => void this.activate(key, b)),
				);
			new Setting(containerEl).setName("Get E:LAB Pro").addButton((b) => b.setButtonText("See plans").onClick(() => window.open(buyUrl("settings"))));
		}
	}
}
