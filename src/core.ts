// Pure text helpers. No Obsidian imports here so they can be unit tested in Node.

export const TRACKING_PARAMS = [
	"utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "utm_id", "utm_name", "utm_reader", "utm_brand", "utm_social", "utm_social-type",
	"fbclid", "gclid", "gclsrc", "dclid", "gbraid", "wbraid", "msclkid", "yclid", "twclid", "ttclid", "li_fat_id", "igshid", "igsh",
	"mc_cid", "mc_eid", "_hsenc", "_hsmi", "__hssc", "__hstc", "__hsfp", "hsCtaTracking", "mkt_tok", "oly_anon_id", "oly_enc_id",
	"vero_id", "rb_clickid", "s_cid", "ref_src", "ref_url", "spm", "scm", "_ga", "_gl", "trk", "trkCampaign", "sc_campaign", "cmpid",
];
// Only removed on these hosts, because the same name means something real elsewhere.
const HOST_PARAMS: [RegExp, string[]][] = [
	[/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, ["si", "feature", "pp"]],
	[/(^|\.)spotify\.com$/, ["si"]],
	[/(^|\.)twitter\.com$|(^|\.)x\.com$/, ["s", "t", "ref_src"]],
	[/(^|\.)amazon\.[a-z.]+$/, ["ref", "ref_", "pd_rd_r", "pd_rd_w", "pd_rd_wg", "pf_rd_p", "pf_rd_r", "content-id", "psc", "crid", "sprefix", "qid"]],
	[/(^|\.)linkedin\.com$/, ["trackingId", "refId", "lipi", "midToken", "midSig", "trk"]],
	[/(^|\.)instagram\.com$/, ["igshid", "igsh", "img_index"]],
];

export const URL_RE = /^https?:\/\/[^\s<>"']+$/i;

export function isUrl(text: string): boolean {
	return URL_RE.test(text.trim());
}

/** Removes known tracking parameters from a URL. Returns the input unchanged if it is not a URL. */
export function cleanUrl(raw: string, extra: string[] = []): string {
	const input = raw.trim();
	let u: URL;
	try {
		u = new URL(input);
	} catch {
		return raw;
	}
	if (!/^https?:$/.test(u.protocol)) return raw;
	const drop = new Set([...TRACKING_PARAMS, ...extra].map((p) => p.toLowerCase()));
	for (const [host, names] of HOST_PARAMS) if (host.test(u.hostname)) names.forEach((n) => drop.add(n.toLowerCase()));
	const keys = [...u.searchParams.keys()];
	let changed = false;
	for (const k of keys) {
		const lk = k.toLowerCase();
		if (drop.has(lk) || lk.startsWith("utm_") || lk.startsWith("pk_") || lk.startsWith("mtm_")) {
			u.searchParams.delete(k);
			changed = true;
		}
	}
	if (!changed) return raw;
	let out = u.toString();
	if (!u.searchParams.toString()) out = out.replace(/\?(?=#|$)/, "");
	return out;
}

/** Cleans every bare URL inside a block of text. */
export function cleanUrlsInText(text: string, extra: string[] = []): string {
	return text.replace(/https?:\/\/[^\s<>"'\])]+/gi, (m) => cleanUrl(m, extra));
}

// ---------- Tables ----------

/** Excel, Google Sheets, Numbers and LibreOffice put tab separated rows on the clipboard. */
export function isTsv(text: string): boolean {
	const lines = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
	if (lines.length < 2) return false;
	const counts = lines.map((l) => (l.match(/\t/g) ?? []).length);
	return counts[0] > 0 && counts.every((c) => c === counts[0]);
}

/** CSV / TSV parser with quoted fields ("a, b", doubled quotes, newlines inside quotes). */
export function parseDelimited(text: string, delim?: string): string[][] {
	const src = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "");
	const d = delim ?? guessDelimiter(src);
	const rows: string[][] = [];
	let row: string[] = [];
	let cell = "";
	let q = false;
	for (let i = 0; i < src.length; i++) {
		const ch = src[i];
		if (q) {
			if (ch === '"') {
				if (src[i + 1] === '"') {
					cell += '"';
					i++;
				} else q = false;
			} else cell += ch;
		} else if (ch === '"' && cell === "") q = true;
		else if (ch === d) {
			row.push(cell);
			cell = "";
		} else if (ch === "\n") {
			row.push(cell);
			rows.push(row);
			row = [];
			cell = "";
		} else cell += ch;
	}
	row.push(cell);
	rows.push(row);
	return rows;
}

export function guessDelimiter(text: string): string {
	const first = text.split("\n").slice(0, 5).join("\n");
	const score = (c: string) => (first.match(new RegExp(c === "|" ? "\\|" : c, "g")) ?? []).length;
	const options = ["\t", ",", ";", "|"];
	let best = ",";
	let n = 0;
	for (const o of options) {
		const s = score(o);
		if (s > n) {
			n = s;
			best = o;
		}
	}
	return best;
}

export function looksLikeCsv(text: string): boolean {
	const rows = parseDelimited(text);
	if (rows.length < 2) return false;
	const w = rows[0].length;
	return w > 1 && rows.every((r) => r.length === w);
}

const NUM_RE = /^[\s$€£¥₩+-]*[\d.,]+\s*([%kKmMbB]|bn)?\s*$/;

/** Builds a Markdown table. The first row is the header. Numeric columns are right aligned. */
export function toMarkdownTable(rows: string[][]): string {
	const width = Math.max(...rows.map((r) => r.length));
	const norm = rows.map((r) => Array.from({ length: width }, (_, i) => (r[i] ?? "").replace(/\s*\n\s*/g, "<br>").replace(/\|/g, "\\|").trim()));
	const header = norm[0].map((h, i) => h || `Column ${i + 1}`);
	const body = norm.slice(1);
	const numeric = header.map((_, i) => body.length > 0 && body.every((r) => !r[i] || NUM_RE.test(r[i])) && body.some((r) => r[i]));
	const lens = header.map((h, i) => Math.max(3, h.length, ...body.map((r) => r[i].length)));
	const line = (cells: string[]) => "| " + cells.map((c, i) => (numeric[i] ? c.padStart(lens[i]) : c.padEnd(lens[i]))).join(" | ") + " |";
	const sep = "| " + lens.map((l, i) => (numeric[i] ? "-".repeat(l - 1) + ":" : "-".repeat(l))).join(" | ") + " |";
	return [line(header), sep, ...body.map(line)].join("\n");
}

// ---------- Text copied from PDFs ----------

const LIGATURES: Record<string, string> = { "\ufb00": "ff", "\ufb01": "fi", "\ufb02": "fl", "\ufb03": "ffi", "\ufb04": "ffl", "\ufb05": "st", "\ufb06": "st" };
const END_RE = /[.!?:;。！？…"'”’)\]]$/;
const BULLET_RE = /^\s*([•◦▪▫●○■□‣⁃∙·–—*-]|\(?\d{1,3}[.)]|\(?[a-z][.)])\s+/;
const PAGE_RE = /^\s*(page\s+)?\d{1,4}(\s*(\/|of)\s*\d{1,4})?\s*$/i;
const CJK_RE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7a3\uff00-\uffef]/;

/** True for text with hard line breaks in the middle of sentences, the way PDF viewers copy it. */
export function looksLikePdfText(text: string): boolean {
	if (/[\ufb00-\ufb06]/.test(text)) return true;
	const lines = text.replace(/\r\n?/g, "\n").split("\n").map((l) => l.trimEnd());
	const filled = lines.filter((l) => l.trim());
	if (filled.length < 3) return false;
	if (lines.some((l) => /^(#{1,6} |```|\|.*\|$|>)/.test(l.trim()))) return false; // already Markdown
	let soft = 0;
	let pairs = 0;
	for (let i = 0; i < lines.length - 1; i++) {
		const a = lines[i].trim();
		const b = lines[i + 1].trim();
		if (!a || !b) continue;
		pairs++;
		if (/[A-Za-z]-$/.test(a) && /^[a-z]/.test(b)) soft++;
		else if (!END_RE.test(a) && !BULLET_RE.test(b) && (/^[a-z(]/.test(b) || (CJK_RE.test(a.slice(-1)) && CJK_RE.test(b[0])))) soft++;
	}
	return pairs >= 2 && soft / pairs >= 0.3;
}

/** Joins hard-wrapped lines into paragraphs, fixes hyphenation and ligatures, turns bullets into a list and drops lone page numbers. */
export function fixPdfText(text: string): string {
	let t = text.replace(/\r\n?/g, "\n");
	t = t.replace(/[\ufb00-\ufb06]/g, (m) => LIGATURES[m] ?? m).replace(/\u00ad/g, "").replace(/\u00a0/g, " ").replace(/\f/g, "\n\n");
	const lines = t.split("\n").map((l) => l.replace(/[ \t]+$/g, "").replace(/^[ \t]+/, ""));
	const filled = lines.filter((l) => l.trim());
	const maxLen = Math.max(1, ...filled.map((l) => l.length));
	const out: string[] = [];
	let cur = "";
	const flush = () => {
		if (cur) out.push(cur);
		cur = "";
	};
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		if (!line.trim()) {
			flush();
			if (out.length && out[out.length - 1] !== "") out.push("");
			continue;
		}
		if (PAGE_RE.test(line)) continue;
		const bullet = line.match(BULLET_RE);
		if (bullet) {
			flush();
			const num = bullet[1].match(/\d+/);
			cur = (num ? `${num[0]}. ` : "- ") + line.slice(bullet[0].length);
			continue;
		}
		if (!cur) {
			cur = line;
		} else if (/[A-Za-z]-$/.test(cur) && /^[a-z]/.test(line)) {
			cur = cur.slice(0, -1) + line;
		} else if (/^(- |\d+\. )/.test(cur) && /^[A-Z]/.test(line)) {
			// a capital letter after a list item starts a new paragraph
			flush();
			cur = line;
		} else if (END_RE.test(cur) && cur.replace(/^(- |\d+\. )/, "").length < maxLen * 0.6) {
			// short line that ends a sentence: the paragraph ended here
			flush();
			cur = line;
		} else if (CJK_RE.test(cur.slice(-1)) && CJK_RE.test(line[0]) && !/[\uac00-\ud7a3]/.test(cur.slice(-1))) {
			cur += line; // Chinese and Japanese have no spaces between words
		} else {
			cur += " " + line;
		}
	}
	flush();
	while (out.length && out[out.length - 1] === "") out.pop();
	// lists: no blank line between items
	const merged: string[] = [];
	for (let i = 0; i < out.length; i++) {
		if (out[i] === "" && /^(- |\d+\. )/.test(out[i - 1] ?? "") && /^(- |\d+\. )/.test(out[i + 1] ?? "")) continue;
		merged.push(out[i]);
	}
	return merged.join("\n").replace(/ {2,}/g, " ");
}

// ---------- Small formatters ----------

export function toQuote(text: string): string {
	return text.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n").map((l) => (l ? `> ${l}` : ">")).join("\n");
}

export function toList(text: string, checklist = false): string {
	const mark = checklist ? "- [ ] " : "- ";
	return text
		.replace(/\r\n?/g, "\n")
		.split("\n")
		.map((l) => l.trim())
		.filter(Boolean)
		.map((l) => mark + l.replace(BULLET_RE, "").replace(/^\[[ xX]\]\s*/, ""))
		.join("\n");
}

/** Plain text: drops Markdown emphasis and turns links into their text. */
export function toPlain(text: string): string {
	return text
		.replace(/!\[[^\]]*\]\([^)]*\)/g, "")
		.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
		.replace(/(\*\*|__)(.+?)\1/g, "$2")
		.replace(/(^|[^*])\*(?!\s)([^*\n]+?)\*/g, "$1$2")
		.replace(/^#{1,6}\s+/gm, "")
		.replace(/\s+$/g, "");
}

export type AutoAction = "table" | "pdf" | "link" | "url" | null;

export interface AutoOptions {
	tables: boolean;
	pdf: boolean;
	links: boolean;
	linkOnSelection: boolean;
	extraParams: string[];
}

/** Decides what an ordinary paste should turn into. `html` is the text/html flavour if the clipboard has one. */
export function planPaste(text: string, html: string, selection: string, o: AutoOptions): { action: AutoAction; output: string } {
	const none = { action: null as AutoAction, output: text };
	if (!text) return none;
	const trimmed = text.trim();
	if (isUrl(trimmed)) {
		const clean = o.links ? cleanUrl(trimmed, o.extraParams) : trimmed;
		if (o.linkOnSelection && selection && !selection.includes("\n") && !isUrl(selection)) return { action: "link", output: `[${selection}](${clean})` };
		if (clean !== trimmed) return { action: "url", output: clean };
		return none;
	}
	if (o.tables && isTsv(text)) return { action: "table", output: toMarkdownTable(parseDelimited(text, "\t")) };
	// PDF viewers copy plain text only. Web pages and Word also send HTML, which Obsidian converts itself.
	if (o.pdf && !html && looksLikePdfText(text)) {
		const fixed = fixPdfText(text);
		return { action: "pdf", output: o.links ? cleanUrlsInText(fixed, o.extraParams) : fixed };
	}
	return none;
}

// ---------- Pro helpers ----------

export const MAX_AI_CHARS = 8000;
export const IMAGE_EXT = ["png", "jpg", "jpeg", "webp", "gif", "bmp", "heic", "avif"];

/** Fits an image inside a box, keeping the aspect ratio. */
export function fitSize(w: number, h: number, max: number): { w: number; h: number } {
	if (w <= max && h <= max) return { w, h };
	const s = max / Math.max(w, h);
	return { w: Math.round(w * s), h: Math.round(h * s) };
}

/** Finds the image embedded on a line: ![[photo.png]] or ![](path/photo.png). */
export function imageOnLine(line: string): string | null {
	const wiki = line.match(/!\[\[([^\]|#]+\.(?:png|jpe?g|webp|gif|bmp|avif))(?:[|#][^\]]*)?\]\]/i);
	if (wiki) return wiki[1];
	const md = line.match(/!\[[^\]]*\]\(<?([^)>\s]+\.(?:png|jpe?g|webp|gif|bmp|avif))>?(?:\s+"[^"]*")?\)/i);
	if (md && !/^https?:/i.test(md[1])) return decodeURIComponent(md[1]);
	return null;
}
