import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanUrl, cleanUrlsInText, fixPdfText, imageOnLine, isTsv, looksLikeCsv, looksLikePdfText, parseDelimited, planPaste, toList, toMarkdownTable, toQuote, fitSize } from "../src/core";

const O = { tables: true, pdf: true, links: true, linkOnSelection: true, extraParams: [] };

test("cleanUrl drops tracking parameters and keeps real ones", () => {
	assert.equal(cleanUrl("https://example.com/a?id=7&utm_source=x&utm_medium=y&fbclid=abc#top"), "https://example.com/a?id=7#top");
	assert.equal(cleanUrl("https://example.com/a?utm_campaign=z"), "https://example.com/a");
	assert.equal(cleanUrl("https://youtu.be/dQw4w9WgXcQ?si=AbC123"), "https://youtu.be/dQw4w9WgXcQ");
	assert.equal(cleanUrl("https://www.youtube.com/watch?v=abc&t=42&si=zz"), "https://www.youtube.com/watch?v=abc&t=42");
	// "si" is only a tracker on some sites
	assert.equal(cleanUrl("https://shop.example.com/p?si=large"), "https://shop.example.com/p?si=large");
	assert.equal(cleanUrl("https://example.com/p?ref=abc&x=1", ["ref"]), "https://example.com/p?x=1");
	assert.equal(cleanUrl("not a url"), "not a url");
	assert.equal(cleanUrlsInText("see https://a.com/?gclid=1 and (https://b.com/x?utm_term=q)"), "see https://a.com/ and (https://b.com/x)");
});

test("spreadsheet rows become a Markdown table with numbers right aligned", () => {
	const tsv = "Region\tRevenue\tGrowth\nNorth\t$1.2M\t8%\nSouth\t860\t-3%\n";
	assert.ok(isTsv(tsv));
	assert.ok(!isTsv("just one\tline"));
	assert.ok(!isTsv("a\tb\nc"));
	const md = toMarkdownTable(parseDelimited(tsv, "\t"));
	assert.equal(md.split("\n")[0], "| Region | Revenue | Growth |");
	assert.equal(md.split("\n")[1], "| ------ | ------: | -----: |");
	assert.equal(md.split("\n")[3], "| South  |     860 |    -3% |");
});

test("CSV parsing handles quotes, commas and pipes", () => {
	const rows = parseDelimited('name,note\n"Lee, Mina","said ""hi"""\nBo,a|b\n');
	assert.deepEqual(rows, [["name", "note"], ["Lee, Mina", 'said "hi"'], ["Bo", "a|b"]]);
	assert.ok(looksLikeCsv('name,note\n"Lee, Mina",x\n'));
	assert.ok(toMarkdownTable(rows).includes("a\\|b"));
	assert.ok(toMarkdownTable([["", "b"], ["1", "2"]]).startsWith("| Column 1 |"));
});

test("PDF text: lines join into paragraphs, hyphens and ligatures are fixed", () => {
	const pdf = [
		"The quarterly review showed that the new onboarding ﬂow reduced",
		"support tickets by a third. Teams that adopted it early saw the",
		"largest gains, especially in the ﬁrst two weeks after sign-",
		"up.",
		"",
		"12",
		"• Keep the checklist short",
		"• Send the welcome email within",
		"one hour",
		"Next steps are listed below and owners will be confirmed on",
		"Friday.",
	].join("\n");
	assert.ok(looksLikePdfText(pdf));
	const out = fixPdfText(pdf);
	assert.equal(
		out,
		[
			"The quarterly review showed that the new onboarding flow reduced support tickets by a third. Teams that adopted it early saw the largest gains, especially in the first two weeks after signup.",
			"",
			"- Keep the checklist short",
			"- Send the welcome email within one hour",
			"Next steps are listed below and owners will be confirmed on Friday.",
		].join("\n"),
	);
});

test("normal text and Markdown are not treated as PDF text", () => {
	assert.ok(!looksLikePdfText("First line.\nSecond line.\nThird line."));
	assert.ok(!looksLikePdfText("# Title\nsome words that go on\nand on without end"));
	assert.ok(!looksLikePdfText("short"));
});

test("planPaste picks the right action", () => {
	assert.equal(planPaste("https://x.com/a?utm_source=t", "", "", O).output, "https://x.com/a");
	assert.deepEqual(planPaste("https://x.com/a", "", "the docs", O), { action: "link", output: "[the docs](https://x.com/a)" });
	assert.equal(planPaste("https://x.com/a", "", "", O).action, null);
	assert.equal(planPaste("a\tb\n1\t2", "<table>", "", O).action, "table");
	const pdf = "one two three four five six seven\neight nine ten eleven twelve\nthirteen fourteen fifteen.";
	assert.equal(planPaste(pdf, "", "", O).action, "pdf");
	assert.equal(planPaste(pdf, "<p>x</p>", "", O).action, null, "HTML pastes are left to Obsidian");
	assert.equal(planPaste(pdf, "", "", { ...O, pdf: false }).action, null);
});

test("small formatters", () => {
	assert.equal(toQuote("a\n\nb\n"), "> a\n>\n> b");
	assert.equal(toList("• milk\n2) eggs\n\nbread"), "- milk\n- eggs\n- bread");
	assert.equal(toList("milk\n[x] eggs", true), "- [ ] milk\n- [ ] eggs");
	assert.deepEqual(fitSize(4000, 3000, 1600), { w: 1600, h: 1200 });
	assert.deepEqual(fitSize(800, 600, 1600), { w: 800, h: 600 });
});

test("finds the image embedded on a line", () => {
	assert.equal(imageOnLine("see ![[Scan 2026-12-16.jpg|300]] here"), "Scan 2026-12-16.jpg");
	assert.equal(imageOnLine("![receipt](attachments/My%20receipt.png)"), "attachments/My receipt.png");
	assert.equal(imageOnLine("![x](https://example.com/a.png)"), null);
	assert.equal(imageOnLine("no image"), null);
});
