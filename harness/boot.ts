import { App, MarkdownView } from "obsidian";
import { EditorState, RangeSetBuilder } from "@codemirror/state";
import { EditorView, Decoration, ViewPlugin } from "@codemirror/view";
import Plugin from "../src/main";

const q = new URLSearchParams(location.search);
const NOTE = q.get("note") ?? `# Q4 planning notes\n\nPasted from the finance sheet:\n\n`;

const lineDeco = ViewPlugin.fromClass(class {
	decorations: any;
	constructor(v: EditorView) { this.decorations = this.build(v); }
	update(u: any) { if (u.docChanged) this.decorations = this.build(u.view); }
	build(v: EditorView) {
		const b = new RangeSetBuilder<Decoration>();
		for (let i = 1; i <= v.state.doc.lines; i++) {
			const l = v.state.doc.line(i);
			const m = l.text.match(/^(#{1,6}) /);
			if (m) b.add(l.from, l.from, Decoration.line({ class: `HyperMD-header HyperMD-header-${m[1].length}` }));
			else if (l.text.startsWith("|")) b.add(l.from, l.from, Decoration.line({ class: "pk-table" }));
		}
		return b.finish();
	}
}, { decorations: (v) => v.decorations });

(async () => {
	const app = new App(document.getElementById("right")!);
	(window as any).app = app;
	const note = app.vault.addText("Work/Q4 planning notes.md", NOTE);
	app.workspace.active = note;
	const mv = new MarkdownView(note);
	app.workspace.md = mv;
	const plugin = new (Plugin as any)(app, { dir: ".obsidian/plugins/paste-kit", id: "paste-kit" });
	(window as any).plugin = plugin;
	await plugin.onload();
	if (q.get("key")) { plugin.settings.licenseKey = q.get("key"); plugin.settings.instanceId = q.get("inst") ?? "test"; plugin.settings.licenseEmail = "maya@example.com"; }
	const view = new EditorView({
		parent: document.getElementById("editor")!,
		state: EditorState.create({ doc: NOTE, selection: { anchor: NOTE.length }, extensions: [EditorView.lineWrapping, lineDeco] }),
	});
	mv.editor.cm = view;
	(window as any).view = view;
	// Obsidian fires "editor-paste" before CodeMirror handles the paste.
	view.dom.addEventListener("paste", (evt) => {
		app.workspace.trigger("editor-paste", evt, mv.editor, mv);
		if (evt.defaultPrevented) evt.stopImmediatePropagation();
	}, true);
	(window as any).paste = (text: string, html = "", file?: File) => {
		const dt = new DataTransfer();
		if (text) dt.setData("text/plain", text);
		if (html) dt.setData("text/html", html);
		if (file) dt.items.add(file);
		const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
		view.contentDOM.dispatchEvent(ev);
		if (!ev.defaultPrevented && text) view.dispatch(view.state.replaceSelection(text));
	};
	(window as any).ready = true;
})();
