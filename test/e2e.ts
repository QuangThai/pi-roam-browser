import assert from "node:assert/strict";
import { browserVersion } from "../plugin.ts";
import { ask, scenario, validateSelection, waitForFit } from "./e2e-fixture.ts";
import "./scenarios.ts";

scenario("journey", async ({ page, browser, site, url }) => {
	const screen = page.getByRole("application", { name: "Interactive browser" });
	const before = await screen.boundingBox();
	await page.setViewportSize({ width: 1330, height: 800 });
	await waitForFit(page);
	const after = await screen.boundingBox();
	assert.notEqual(before?.height, after?.height);
	await page.getByRole("button", { name: "Take over" }).waitFor();
	await screen.click();
	const address = `${url}/review`.replace("http://", "");
	await page.locator(`input[aria-label="Address"][value="${address}"]`).waitFor();

	// Run the same script before and after Resume; the fixture records the real side effect.
	const resume = page.getByRole("button", { name: "Resume" });
	await resume.waitFor();
	await ask(page, "Evaluate while paused", "First attempt complete");
	assert.equal(site.probes, 0);
	await resume.click();
	await resume.waitFor({ state: "hidden" });
	await ask(page, "Evaluate after resume", "Second attempt complete");
	assert.equal(site.probes, 1);

	await page.getByRole("button", { name: "Developer tools", exact: true }).click();
	await page.getByRole("button", { name: "Network", exact: true }).click();
	await page
		.locator("pre")
		.filter({ hasText: `${url}/probe` })
		.first()
		.waitFor();
	await page.getByLabel("Filter by method").selectOption("GET");
	await page.getByLabel("Filter by type").selectOption("fetch");
	await page.getByLabel("Filter by status").selectOption("200");
	await page.getByLabel("Filter by domain").selectOption(new URL(url).host);
	const probe = page
		.locator("pre button")
		.filter({ hasText: `${url}/probe` })
		.first();
	await probe.locator('[title^="Start +"]').waitFor();
	await probe.click();
	const network = page.getByRole("dialog", { name: "Diagnostics" });
	await network.getByText("Total", { exact: true }).waitFor();
	await network.getByText(/redacted/).waitFor();
	assert.doesNotMatch(await network.innerText(), /hidden-value/);
	await network.getByLabel("Search Response body").fill("READY");
	await network.getByText(/"ready"/).waitFor();
	assert.doesNotMatch(await network.innerText(), /password/);
	await network.getByRole("button", { name: "Close diagnostics" }).click();
	await page.getByRole("button", { name: "Developer tools", exact: true }).click();
	const responsive = page.getByRole("button", { name: "Responsive mode" });
	await responsive.click();
	await page.getByRole("button", { name: "Mobile 390 × 844", exact: true }).click();
	await responsive.filter({ hasText: "390 × 844" }).waitFor();
	await responsive.click();
	await page.waitForFunction(
		() => document.querySelector<HTMLImageElement>('img[alt="Browser page"]')?.naturalWidth === 390,
	);
	await page.getByRole("button", { name: "Annotate" }).click();
	await screen.click();
	const comment = "Improve the hero contrast";
	await page.getByRole("textbox", { name: "Comment", exact: true }).fill(comment);
	await page.getByRole("button", { name: "Save comment" }).click();
	const transcript = page.getByRole("region", { name: "Conversation" });
	assert.equal(await transcript.getByText(comment).count(), 0);
	await page.getByRole("button", { name: "Send to Pi" }).click();
	await transcript.getByText("Feedback received", { exact: true }).waitFor();
	const sent = transcript.getByRole("article", { name: "You" }).filter({ hasText: comment });
	assert.match(await sent.innerText(), /#hero/);
	assert.match(await sent.innerText(), /"width":390,"height":844/);
	await sent.getByRole("button", { name: /browser-1\.jpg/ }).waitFor();
	// A question lends the browser to the person while it is written. Pi has it back by the time it reads it.
	await resume.click();
	await page.getByRole("button", { name: "Take over" }).waitFor();
	await screen.click({ button: "right" });
	await page.getByRole("menuitem", { name: "Ask Pi about this…" }).click();
	await page.getByRole("textbox", { name: "Message about this element" }).fill("Does the probe answer?");
	await resume.waitFor();
	await page.keyboard.press("Enter");
	await transcript.getByText("Question answered", { exact: true }).waitFor();
	assert.equal(site.probes, 2);
	// The keys reload the page in the pane, never Pi around it.
	await page.evaluate(() => document.body.setAttribute("data-kept", ""));
	await screen.focus();
	for (const keys of ["Control+r", "Control+Shift+R"]) {
		const before = site.loads;
		await Promise.all([site.nextReview(), page.keyboard.press(keys)]);
		assert.equal(site.loads, before + 1, keys);
	}
	await page.keyboard.press("Control+l");
	const addressField = page.locator('input[aria-label="Address"]:focus');
	await addressField.waitFor();
	assert.ok(
		await addressField.evaluate((input) => {
			const style = getComputedStyle(input);
			return style.outlineStyle !== "none" || style.boxShadow !== "none";
		}),
		"Ctrl+L must leave a visible focus indicator on the address field",
	);
	await page.keyboard.press("Escape");
	assert.ok(await screen.evaluate((el) => document.activeElement === el), "Escape returns to the preview");
	assert.equal(await page.locator("body[data-kept]").count(), 1);
	await responsive.click();
	await page.getByRole("button", { name: "Fit pane" }).click();
	await responsive.click();
	await waitForFit(page);

	// Mirror Pi 1.11 terminal markup without starting a platform-specific shell in CI.
	// One URL across a colour change and a soft wrap, after unrelated text.
	await page
		.locator("[data-coding-session]")
		.first()
		.evaluate((frame, url) => {
			const terminal = document.createElement("div");
			terminal.dataset.terminalScreen = "";
			terminal.style.cssText = "position:fixed;top:100px;left:100px;z-index:99999;background:white";
			terminal.innerHTML =
				"<div><div data-wrapped><span>Local: </span><span></span></div><div><span>/probe</span></div></div>";
			terminal.querySelectorAll("span")[1].textContent = url;
			frame.append(terminal);
		}, url);

	const target = page.locator("[data-terminal-screen] span").filter({ hasText: "/probe" });
	await target.click();
	await target.click({ modifiers: ["Control"] });
	await page.waitForFunction(() =>
		document.querySelector<HTMLInputElement>('input[aria-label="Address"]')?.value.includes("/probe"),
	);
	assert.equal(site.probes, 3);
	assert.equal(browser.contexts()[0].pages().length, 1);
	const tabs = page.locator("[data-browser-pane] li[data-active]");
	await tabs.nth(1).waitFor();
	await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
	try {
		const current = tabs.locator('button[aria-current="true"] span');
		assert.ok(await current.evaluate((el) => getComputedStyle(el).textDecorationLine.includes("underline")));
		assert.equal(
			await page.locator("[data-browser-view]").evaluate((el) => getComputedStyle(el).transitionDuration),
			"0s",
		);
		await screen.focus();
		await page.keyboard.press("Control+l");
		await page.getByRole("listbox", { name: "Suggestions" }).getByRole("option").first().waitFor();
		await page.keyboard.press("ArrowDown");
		const selected = page.getByRole("listbox", { name: "Suggestions" }).getByRole("option", { selected: true });
		await selected.waitFor();
		assert.equal(await selected.evaluate((el) => getComputedStyle(el).outlineStyle), "solid");
		await page.keyboard.press("Escape");
	} finally {
		await page.emulateMedia({ forcedColors: "none", reducedMotion: "no-preference" });
	}
	await screen.focus();
	await page.keyboard.press("Control+k");
	const palette = page.getByRole("combobox", { name: "Command palette" });
	await palette.fill("zzzz-no-such-command");
	await page.getByText("No matches. Try a shorter search.", { exact: true }).waitFor();
	assert.equal(await palette.getAttribute("aria-expanded"), "false");
	assert.equal(await palette.getAttribute("aria-activedescendant"), null);
	await page.keyboard.press("Enter");
	assert.ok(await palette.isVisible());
	await palette.fill("hr");
	await page.getByRole("option", { name: /Hard reload/ }).waitFor();
	await page.keyboard.press("Escape");
	await palette.waitFor({ state: "detached" });
	assert.ok(await screen.evaluate((el) => document.activeElement === el));
	await screen.focus();
	await page.keyboard.press("Alt+q");
	await page.getByRole("combobox", { name: "Switch tabs" }).waitFor();
	await page.keyboard.press("Escape");
	await screen.focus();
	await page.keyboard.press("Control+k");
	await palette.fill("split view");
	await page.keyboard.press("Enter");
	await page.getByRole("img", { name: "Reference page" }).waitFor();
	const browserPane = page.locator("[data-browser-pane]");
	const savedStyle = await browserPane.evaluate((el) => {
		const previous = el.style.cssText;
		Object.assign(el.style, {
			position: "fixed",
			inset: "52px auto auto 8px",
			width: "320px",
			height: "320px",
			zIndex: "1000",
		});
		return previous;
	});
	const swap = browserPane.getByRole("button", { name: "Swap", exact: true });
	await swap.click();
	await swap.click();
	await page.getByRole("button", { name: "Compare", exact: true }).click();
	const comparison = page.getByRole("dialog", { name: "Compare tabs" });
	await comparison.getByRole("button", { name: "Slider", exact: true }).click();
	await comparison.getByRole("button", { name: "Side by side" }).click();
	await page.keyboard.press("Escape");
	await comparison.waitFor({ state: "detached" });
	await page.getByRole("button", { name: "Exit split view" }).click();
	await browserPane.evaluate((el, previous) => {
		el.style.cssText = previous;
	}, savedStyle);
	await page.getByRole("img", { name: "Reference page" }).waitFor({ state: "detached" });
	await screen.focus();
	await page.keyboard.press("Control+k");
	await palette.fill("New tab group");
	await page.keyboard.press("Enter");
	const groupEditor = page.getByRole("dialog", { name: "New tab group" });
	await groupEditor.getByLabel("Group name").fill("Web QA");
	await groupEditor.getByRole("button", { name: "purple" }).click();
	await groupEditor.getByRole("button", { name: "Select all" }).click();
	await groupEditor.getByRole("button", { name: "Create group" }).click();
	await page.getByRole("button", { name: "Collapse Web QA 2 tabs", exact: true }).click();
	await tabs.nth(1).waitFor({ state: "detached" });
	await page.getByRole("button", { name: "Expand Web QA" }).click();
	await tabs.nth(1).waitFor();
	await page.getByRole("button", { name: "Edit group Web QA" }).click();
	await page.getByLabel("Group name", { exact: true }).fill("Web review");
	await page.getByRole("button", { name: "Save changes", exact: true }).click();
	await page.getByRole("button", { name: "Edit group Web review" }).click();
	await page.getByRole("button", { name: "Ungroup tabs" }).click();
	await page.getByRole("button", { name: "Collapse Web review" }).waitFor({ state: "detached" });
	await tabs.first().dragTo(tabs.nth(1));
	await page.locator('[data-browser-pane] li[data-active="true"]:first-child').waitFor();
	await tabs.last().click({ button: "middle" });
	await tabs.first().waitFor({ state: "detached" });
	await screen.focus();
	await page.keyboard.press("Alt+Shift+t");
	await tabs.nth(1).waitFor();
	await page.waitForFunction(() =>
		document.querySelector<HTMLInputElement>('input[aria-label="Address"]')?.value.includes("/review"),
	);
	await ask(page, "Show links", "Local preview");
	const link = transcript.getByRole("link", { name: "Local preview" });
	await link.click();
	await tabs.nth(2).waitFor();
	await page.waitForFunction(() =>
		document
			.querySelector<HTMLInputElement>('input[aria-label="Address"]')
			?.value.includes("/preview?q=test#section"),
	);
	const plain = transcript.getByText(`${url}/plain`, { exact: true });
	await plain.scrollIntoViewIfNeeded();
	await plain.hover();
	await page.getByRole("button", { name: "Open in Browser" }).waitFor();
	// Scrolling a sibling pane must not dismiss the hovered transcript action.
	await tabs.first().evaluate((el) => el.dispatchEvent(new Event("scroll")));
	await page.getByRole("button", { name: "Open in Browser" }).click();
	await tabs.nth(3).waitFor();
	assert.equal(browser.contexts()[0].pages().length, 1);
	await page.getByRole("button", { name: "More browser actions" }).click();
	await page.getByRole("menuitem", { name: "Take screenshot" }).click();
	const dialog = page.getByRole("dialog", { name: "Screenshot" });
	const preview = dialog.getByRole("img", { name: "Screenshot preview" });
	await preview.waitFor();
	await dialog.evaluate((el) => {
		el.style.width = "280px";
	});
	const retake = await dialog.getByRole("button", { name: "Retake screenshot" }).boundingBox();
	const closeCapture = await dialog.getByRole("button", { name: "Close screenshot" }).boundingBox();
	assert.ok(retake && closeCapture && Math.abs(retake.y - closeCapture.y) < 2 && closeCapture.x > retake.x);
	await dialog.evaluate((el) => el.style.removeProperty("width"));
	await dialog.getByRole("button", { name: "Keep as before" }).click();
	await dialog.getByRole("button", { name: "Edit screenshot" }).click();
	const editor = dialog.getByLabel("Edit screenshot", { exact: true });
	await page.waitForFunction(() => document.querySelector<HTMLCanvasElement>("dialog canvas")?.width !== 300);
	const editTool = async (name: string) => dialog.getByRole("button", { name, exact: true }).click();
	async function mark(name: string, from: number, to: number) {
		await editTool(name);
		const bounds = await editor.boundingBox();
		assert.ok(bounds);
		await page.mouse.move(bounds.x + bounds.width * from, bounds.y + bounds.height * from);
		await page.mouse.down();
		await page.mouse.move(bounds.x + bounds.width * to, bounds.y + bounds.height * to);
		await page.mouse.up();
	}
	await mark("Arrow", 0.1, 0.3);
	await mark("Box", 0.6, 0.8);
	await mark("Pen", 0.15, 0.24);
	await mark("Highlight", 0.65, 0.8);
	await mark("Number", 0.2, 0.2);
	await editTool("Text");
	await dialog.getByLabel("Text label").fill("Check");
	await mark("Text", 0.65, 0.65);
	await mark("Redact", 0.55, 0.45);
	const center = () =>
		editor.evaluate((el: HTMLCanvasElement) =>
			Array.from(el.getContext("2d")!.getImageData(el.width / 2, el.height / 2, 1, 1).data),
		);
	assert.deepEqual(await center(), [17, 19, 24, 255]);
	await editTool("Undo");
	assert.notDeepEqual(await center(), [17, 19, 24, 255]);
	await editTool("Redo");
	await page.keyboard.press("Control+z");
	assert.notDeepEqual(await center(), [17, 19, 24, 255]);
	await page.keyboard.press("Control+Shift+z");
	assert.deepEqual(await center(), [17, 19, 24, 255]);
	await dialog.getByLabel("Image zoom").selectOption("200");
	await mark("Pan", 0.2, 0.1);
	assert.ok(await editor.evaluate((el) => el.parentElement!.scrollTop > 0));
	await dialog.getByLabel("Image zoom").selectOption("0");
	const initialWidth = await editor.evaluate((el: HTMLCanvasElement) => el.width);
	await mark("Crop", 0.05, 0.95);
	assert.ok(Math.abs((await editor.evaluate((el: HTMLCanvasElement) => el.width)) - 0.9 * initialWidth) < 4);
	if (process.env.EDITOR_SHOT) await dialog.screenshot({ path: process.env.EDITOR_SHOT });
	await dialog.evaluate((el) => {
		el.style.width = "360px";
	});
	await editTool("Text");
	assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
	const cancelEdit = await dialog.getByRole("button", { name: "Cancel", exact: true }).boundingBox();
	const applyEdit = await dialog.getByRole("button", { name: "Apply edits" }).boundingBox();
	assert.ok(cancelEdit && applyEdit && Math.abs(cancelEdit.y - applyEdit.y) < 2);
	if (process.env.EDITOR_SHOT) await dialog.screenshot({ path: `${process.env.EDITOR_SHOT}.narrow.png` });
	await dialog.evaluate((el) => el.style.removeProperty("width"));
	const croppedWidth = await editor.evaluate((el: HTMLCanvasElement) => el.width);
	await editTool("Cancel");
	const keep = dialog.getByRole("button", { name: "Keep editing" });
	await keep.waitFor();
	assert.ok(await keep.evaluate((el) => el === document.activeElement));
	await page.keyboard.press("Escape");
	await dialog.getByRole("button", { name: "Apply edits" }).waitFor();
	assert.equal(await editor.evaluate((el: HTMLCanvasElement) => el.width), croppedWidth, "crop survives Escape");
	await editTool("Cancel");
	await editTool("Keep editing");
	await editTool("Apply edits");
	await dialog.getByText("Edits applied").waitFor();
	await preview.waitFor();
	assert.deepEqual(
		await preview.evaluate(async (img: HTMLImageElement) => {
			await img.decode();
			const ctx = document.createElement("canvas").getContext("2d")!;
			ctx.drawImage(img, -Math.floor(img.naturalWidth / 2), -Math.floor(img.naturalHeight / 2));
			return Array.from(ctx.getImageData(0, 0, 1, 1).data);
		}),
		[17, 19, 24, 255],
	);
	// Keep the OS clipboard untouched while checking the PNG passed to the Clipboard API.
	await page.evaluate(() =>
		Object.defineProperty(navigator, "clipboard", {
			configurable: true,
			value: {
				async write(items: ClipboardItem[]) {
					const png = await items[0].getType("image/png");
					if (png.type !== "image/png" || png.size === 0) throw new Error("Empty clipboard image");
				},
			},
		}),
	);
	await dialog.getByRole("button", { name: "Copy", exact: true }).click();
	await dialog.getByText("Copied to clipboard").waitFor();
	const download = page.waitForEvent("download");
	await dialog.getByRole("button", { name: "Save PNG" }).click();
	const saved = await download;
	assert.equal(saved.suggestedFilename(), "browser.png");
	assert.equal(await saved.failure(), null);
	await dialog.getByRole("button", { name: "Full page" }).click();
	await preview.waitFor();
	await dialog.getByRole("button", { name: "Region" }).click();
	await dialog.getByText(/Drag over/).waitFor();
	await preview.waitFor();
	const original = await preview.evaluate(async (el: HTMLImageElement) => {
		await el.decode();
		return el.naturalWidth;
	});
	const box = await preview.boundingBox();
	assert.ok(box);
	await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.25);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.75);
	await page.mouse.up();
	await page.waitForFunction((width) => {
		const image = document.querySelector<HTMLImageElement>('dialog img[alt="Screenshot preview"]');
		return image && Math.abs(image.naturalWidth - width / 2) < 4;
	}, original);
	await dialog.getByRole("textbox", { name: "Screenshot message" }).fill("Review this crop");
	await dialog.getByRole("button", { name: "Send to Chat" }).click();
	await transcript.getByText("Screenshot received", { exact: true }).waitFor();
	await transcript
		.getByRole("article", { name: "You" })
		.filter({ hasText: "Review this crop" })
		.getByRole("button", { name: /browser.png/ })
		.waitFor();
	// The inspector works on the streamed page, without clicking through to the link.
	await page.evaluate(() =>
		Object.defineProperty(navigator, "clipboard", {
			configurable: true,
			value: {
				writeText: async (text: string) => {
					document.body.dataset.copied = text;
				},
			},
		}),
	);
	await screen.click({ button: "right" });
	await page.getByRole("menuitem", { name: "Inspect", exact: true }).click();
	const panel = page.getByRole("region", { name: "Developer tools panel" });
	await panel.getByRole("button", { name: "Copy selector" }).click();
	await page.locator('body[data-copied="#hero"]').waitFor();
	await panel.getByRole("button", { name: "Box model" }).click();
	const inspectorStyle = await browserPane.evaluate((el) => {
		const previous = el.style.cssText;
		el.style.minWidth = "540px";
		return previous;
	});
	await panel.getByTitle("Content width × height").waitFor();
	const dimensions = await panel.getByTitle("Content width × height").innerText();
	await browserPane.evaluate((el) => {
		el.style.minWidth = "0";
		el.style.maxWidth = "280px";
	});
	const measurements = panel.getByRole("region", { name: "Box measurements" });
	await measurements.getByRole("table", { name: `Content ${dimensions}` }).waitFor();
	assert.ok(await measurements.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
	await browserPane.evaluate((el, style) => {
		el.style.cssText = style;
	}, inspectorStyle);
	await panel.getByRole("button", { name: "DOM", exact: true }).click();
	await panel.getByText(/› .*#hero/).waitFor();
	await panel.getByRole("button", { name: "Computed" }).click();
	await panel.getByLabel("Filter computed styles").fill("background-color");
	await panel.getByTitle("Copy background-color", { exact: true }).click();
	await page.waitForFunction(() => document.body.dataset.copied === "background-color: rgb(0, 170, 238);");
	await panel.getByRole("button", { name: "Summary" }).click();
	await panel.getByRole("button", { name: "Copy CSS" }).click();
	await page.waitForFunction(() => document.body.dataset.copied?.includes("background-color: rgb(0, 170, 238)"));
	await panel.getByRole("button", { name: "Copy HTML" }).click();
	await page.waitForFunction(() => document.body.dataset.copied?.includes('id="hero"'));
	await panel.getByRole("button", { name: "Edit CSS" }).click();
	const radius = panel.getByRole("textbox", { name: "Radius", exact: true });
	await radius.fill("bad");
	await panel.getByText(/Invalid border-radius/).waitFor();
	assert.equal(await panel.getByRole("button", { name: "Apply via Pi" }).isDisabled(), true);
	await radius.fill("20px");
	await panel.getByText(/1 changed/).waitFor();
	await panel.getByRole("button", { name: "Reset" }).click();
	await panel.getByText(/Done discards/).waitFor();
	assert.equal(await radius.inputValue(), "0px");
	await radius.fill("12px");
	await panel.getByRole("textbox", { name: "Background", exact: true }).fill("#ff8800");
	await panel.getByText(/2 changed/).waitFor();
	await panel.getByRole("button", { name: "Copy CSS" }).click();
	await page.waitForFunction(() => document.body.dataset.copied?.includes("border-radius: 12px"));
	assert.doesNotMatch((await page.locator("body").getAttribute("data-copied")) ?? "", /font-size/);
	assert.equal(await transcript.getByText("CSS request received").count(), 0);
	await panel.getByRole("button", { name: "Apply via Pi" }).click();
	await transcript.getByText("CSS request received", { exact: true }).waitFor();
	const request = transcript
		.getByRole("article", { name: "You" })
		.filter({ hasText: "Apply these previewed CSS changes" });
	assert.match(await request.innerText(), /#hero/);
	assert.match(await request.innerText(), /#ff8800/);
	assert.match(await request.innerText(), /rgb\(0, 170, 238\)/);
	await panel.getByRole("button", { name: "Done", exact: true }).click();
	await panel.getByRole("button", { name: "Ask Pi" }).click();
	await page.getByRole("textbox", { name: "Message about this element" }).waitFor();
	await page.getByRole("button", { name: "Cancel", exact: true }).click();
	const more = page.getByRole("button", { name: "More browser actions" });
	await more.click();
	await page.getByRole("menuitem", { name: "Take screenshot" }).click();
	await dialog.getByRole("button", { name: "Compare" }).click();
	await dialog.getByRole("button", { name: "Slider" }).click();
	await dialog.getByRole("img", { name: "Before changes" }).waitFor();
	await dialog.getByText(/% changed|No change/).waitFor();
	await dialog.getByRole("button", { name: "Side by side" }).click();
	await dialog.getByRole("img", { name: "After changes" }).waitFor();
	const comparisonDownload = page.waitForEvent("download");
	await dialog.getByRole("button", { name: "Save PNG" }).click();
	assert.equal((await comparisonDownload).suggestedFilename(), "comparison.png");
	await dialog.getByRole("button", { name: "Send comparison" }).click();
	await transcript.getByText("Comparison received", { exact: true }).waitFor();
	await more.click();
	await page.getByRole("menuitem", { name: "Responsive preview" }).click();
	const multi = page.getByRole("dialog", { name: "Responsive preview" });
	await multi.getByRole("button", { name: "Run preview" }).click();
	await multi.getByRole("button", { name: "Refresh previews" }).waitFor();
	assert.equal(await multi.getByRole("img").count(), 3);
	await multi.evaluate((el) => {
		el.style.width = "320px";
	});
	assert.ok(
		await multi.getByRole("img").evaluateAll((images) => {
			const sizes = images.map((image) => image.getBoundingClientRect());
			return sizes[1].top >= sizes[0].bottom && sizes[2].top >= sizes[1].bottom;
		}),
	);
	await multi.evaluate((el) => el.style.removeProperty("width"));
	await multi.getByRole("img").first().click();
	assert.equal(await multi.getByRole("img").count(), 1);
	await page.keyboard.press("Escape");
	await multi.getByRole("img").nth(2).waitFor();
	assert.equal(await multi.getByRole("img").count(), 3);
	await multi.getByRole("button", { name: "Analyze with Pi" }).click();
	await transcript.getByText("Responsive check received", { exact: true }).waitFor();
	// Verify a change: capture, change the site, then run the same steps again.
	await more.click();
	await page.getByRole("menuitem", { name: "Verify changes" }).click();
	const verification = page.getByRole("dialog", { name: "Visual verification" });
	await verification.getByRole("button", { name: "Capture before" }).click();
	// Chromium closes a dialog on the second Escape even when the first was refused. A run brings it back.
	await verification.getByText(/^Capturing/).waitFor();
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await verification.getByText("Before captured").nth(2).waitFor({ timeout: 40_000 });
	await verification.locator("button:focus", { hasText: "Verify changes" }).waitFor();
	await verification.getByRole("button", { name: "Close verification" }).click();
	site.broken = true;
	await more.click();
	await page.getByRole("menuitem", { name: "Verify changes" }).click();
	await verification.getByRole("button", { name: "Verify changes" }).click();
	await verification.getByRole("button", { name: "Run again" }).waitFor({ timeout: 40_000 });
	const mobile = verification.getByRole("button", { name: /^Mobile/ });
	assert.match(await mobile.innerText(), /390 × 844[\s\S]*\b5\.\d% changed/);
	assert.match(await verification.innerText(), /New console errors\s*1\s*menu failed/);
	assert.match(await verification.innerText(), /New failed requests\s*0/);
	await verification.locator("dl dd pre").filter({ hasText: "menu failed" }).waitFor();
	await mobile.click();
	await verification.getByRole("button", { name: "Slider" }).click();
	const position = verification.getByRole("slider", { name: "Comparison position" });
	await position.focus();
	await page.keyboard.press("ArrowRight");
	assert.equal(await position.inputValue(), "51");
	await verification.getByRole("button", { name: "Highlight" }).click();
	await verification.locator("canvas").waitFor();
	await verification.getByRole("button", { name: "Ignore area" }).click();
	const picture = verification.locator("canvas");
	// The picture is taller than the dialog: bring its top into view.
	await picture.hover({ position: { x: 2, y: 2 } });
	const area = await picture.boundingBox();
	assert.ok(area);
	// The page's changed bar, 50 of 844 pixels high, and a little more.
	await page.mouse.move(area.x + 1, area.y + 1);
	await page.mouse.down();
	await page.mouse.move(area.x + area.width - 1, area.y + (area.height * 60) / 844);
	await page.mouse.up();
	await verification.getByRole("button", { name: "Clear ignored (1)" }).waitFor();
	assert.doesNotMatch(await mobile.innerText(), /5\.\d% changed/);
	await verification.getByRole("button", { name: "Clear ignored (1)" }).click();
	// The same without a pointer. Escape leaves the marking and keeps the dialog.
	const ignoreArea = verification.getByRole("button", { name: "Ignore area" });
	await page.keyboard.press("Enter");
	const areas = verification.getByRole("group", { name: "Changed areas to ignore" });
	await areas.waitFor();
	await page.keyboard.press("Escape");
	await areas.waitFor({ state: "detached" });
	await ignoreArea.press("Enter");
	await areas.getByRole("button", { name: "390 × 50 at 0, 0" }).press("Enter");
	await verification.getByRole("button", { name: "Clear ignored (1)" }).waitFor();
	assert.match(await mobile.innerText(), /No change/);
	await verification.getByRole("button", { name: "Analyze with Pi" }).click();
	await transcript.getByText("Verification received", { exact: true }).waitFor();
	const report = transcript.getByRole("article", { name: "You" }).filter({ hasText: "visual verification" });
	assert.match(await report.innerText(), /"newConsoleErrors": \[\s*"menu failed"/);
	await report.getByRole("button", { name: /comparison\.png/ }).waitFor();
	site.broken = false;
	await page.getByRole("button", { name: "Developer tools", exact: true }).click();
	await page.getByRole("button", { name: "Performance", exact: true }).click();
	await panel.getByRole("button", { name: "Snapshot", exact: true }).click();
	await panel.getByText("First contentful paint").waitFor();
	const metrics = panel.getByRole("region", { name: "Performance metrics" });
	await metrics.focus();
	assert.ok(await metrics.evaluate((el) => el === document.activeElement));
	await panel.getByRole("button", { name: "Record 5s" }).click();
	await panel.getByText(/Recording for 5 seconds/).waitFor();
	await screen.hover();
	await page.mouse.wheel(0, 80);
	await panel.getByText("Animation frames per second").waitFor();
	await panel.getByRole("button", { name: "Copy JSON" }).click();
	await page.waitForFunction(() => document.body.dataset.copied?.includes("framesPerSecond"));
	await panel.getByRole("button", { name: "Analyze with Pi" }).click();
	const profileDraft = page.getByLabel("Diagnostics to share");
	assert.match(await profileDraft.inputValue(), /longTasks/);
	await page.keyboard.press("Escape");
	await panel.getByRole("button", { name: "Clear profile" }).click();
	await panel.getByText(/Take a snapshot/).waitFor();
	await panel.getByRole("button", { name: "Storage", exact: true }).click();
	if (await page.getByRole("button", { name: "Take over", exact: true }).isVisible())
		await page.getByRole("button", { name: "Take over", exact: true }).click();
	await panel.getByRole("button", { name: "Add key" }).click();
	const storageDialog = page.getByRole("dialog", { name: /Add key|Edit value|Delete item/ });
	await storageDialog.getByLabel("Key").fill("theme");
	await storageDialog.getByLabel("Value").fill("blue");
	await storageDialog.getByRole("button", { name: "Save" }).click();
	await panel.getByText('"theme"').waitFor();
	await panel.getByRole("button", { name: "Edit", exact: true }).click();
	assert.equal(await storageDialog.getByLabel("Value").inputValue(), "blue");
	await storageDialog.getByLabel("Value").fill("green");
	await storageDialog.getByRole("button", { name: "Save" }).click();
	await panel.getByText("5 characters").waitFor();
	await panel.getByRole("button", { name: "Delete", exact: true }).click();
	await storageDialog.getByRole("button", { name: "Cancel" }).click();
	await panel.getByRole("button", { name: "Delete", exact: true }).click();
	await storageDialog.getByRole("button", { name: "Confirm deletion" }).click();
	await panel.getByText("No items for this page.").waitFor();
	await panel.getByRole("button", { name: "Cookies", exact: true }).click();
	await panel.getByPlaceholder("Name, domain or path").waitFor();
	await panel.getByRole("button", { name: "Recorder", exact: true }).click();
	await panel.getByRole("button", { name: "Record", exact: true }).click();
	await screen.hover();
	await page.mouse.wheel(0, 60);
	await panel
		.getByText(/Scroll 0, 60 px/)
		.first()
		.waitFor();
	await panel.getByRole("button", { name: "Stop", exact: true }).click();
	await panel.getByRole("button", { name: "Copy JSON" }).click();
	await page.waitForFunction(() => document.body.dataset.copied?.includes('"kind": "scroll"'));
	await panel.getByRole("button", { name: "Replay", exact: true }).click();
	await panel.getByRole("button", { name: "Run steps" }).click();
	await panel.getByText("Playback complete.").waitFor();
	await panel.getByRole("button", { name: "Test suite" }).click();
	const suite = page.getByRole("dialog", { name: "Test suite" });
	await suite.getByLabel("Test name").fill("Review hero");
	await suite.getByLabel("Add assertion").selectOption("visible");
	await suite.getByPlaceholder("CSS selector").fill("#hero");
	await suite.getByRole("button", { name: "Save test" }).click();
	await suite.getByText("Saved to this project.").waitFor();
	if (process.env.SUITE_SHOT) await suite.screenshot({ path: process.env.SUITE_SHOT });
	await suite.evaluate((el) => {
		el.style.width = "360px";
	});
	assert.ok(
		await suite.evaluate((el) =>
			[el, ...el.querySelectorAll("aside,section,footer")].every((node) => node.scrollWidth <= node.clientWidth + 1),
		),
	);
	if (process.env.SUITE_SHOT) await suite.screenshot({ path: `${process.env.SUITE_SHOT}.narrow.png` });
	await suite.evaluate((el) => el.style.removeProperty("width"));
	await suite.getByRole("button", { name: "Copy Playwright" }).click();
	await page.waitForFunction(() => document.body.dataset.copied?.includes("toBeVisible()"));
	await suite.getByRole("button", { name: "+ New" }).click();
	await suite.getByLabel("Test name").fill("Missing heading");
	await suite.getByLabel("Add assertion").selectOption("text");
	await suite.getByLabel("Selector 1").fill("#hero");
	await suite.getByLabel("Expected 1").fill("This heading is missing");
	await suite.getByRole("button", { name: "Save test" }).click();
	await suite.getByRole("button", { name: "Run selected (2)" }).click();
	await suite.getByRole("button", { name: "Run tests" }).click();
	await suite.getByText("Pass", { exact: true }).waitFor();
	await suite.getByText("Fail", { exact: true }).waitFor();
	await suite.getByRole("button", { name: "Analyze failures" }).click();
	const reportField = suite.getByLabel("Failure report");
	assert.match(await reportField.inputValue(), /Expected text not found/);
	await reportField.fill("Check the missing heading");
	await suite.getByRole("button", { name: "Send to Pi" }).click();
	await transcript.getByText("Failure report received", { exact: true }).waitFor();
	await suite.getByRole("button", { name: "Back to tests" }).click();
	await suite.getByLabel("Include Missing heading").uncheck();
	await suite.getByRole("button", { name: "Run selected (1)" }).click();
	await suite.getByRole("button", { name: "Phone + tablet + desktop" }).click();
	await suite.getByText(/3 runs/).waitFor();
	await suite.getByLabel(/Fail on horizontal overflow/).check();
	if (process.env.SUITE_SHOT) await suite.screenshot({ path: `${process.env.SUITE_SHOT}.sizes.png` });
	await suite.evaluate((el) => {
		el.style.width = "360px";
	});
	assert.ok(await suite.locator("section").evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
	await suite.evaluate((el) => el.style.removeProperty("width"));
	const started = Date.now();
	await suite.getByRole("button", { name: "Run tests" }).click();
	try {
		await suite.getByText(/^(Test results|Run stopped)$/).waitFor({ timeout: 30000 });
		assert.ok(await suite.getByText("Test results", { exact: true }).isVisible());
		assert.ok(await suite.getByText(/3 passed · 0 failed · 0 remaining/).isVisible());
		console.info("Responsive suite completed in", Date.now() - started, "ms");
	} catch (error) {
		// Surface the fixture's per-device results when the expected total never appears.
		console.error("Responsive suite state", await suite.innerText({ timeout: 1000 }).catch(() => "Unavailable"));
		throw error;
	}
	await suite.getByText(/Mobile · 390 × 844/).waitFor();
	await suite.getByRole("button", { name: /Mobile 390/ }).click();
	assert.equal(await suite.getByText("Pass", { exact: true }).count(), 1);
	await suite.getByRole("button", { name: "Copy report" }).click();
	await page.waitForFunction(() => document.body.dataset.copied?.includes('"Desktop"'));
	await suite.getByRole("button", { name: "Back to tests" }).click();
	await suite.getByRole("button", { name: "+ New" }).click();
	const startField = suite.getByLabel("Start URL");
	const originalStart = await startField.inputValue();
	await startField.fill(`${originalStart}review`);
	await page.keyboard.press("Escape");
	await suite.getByText("Discard unsaved changes?").waitFor();
	await suite.getByRole("button", { name: "Cancel" }).click();
	assert.equal(await startField.inputValue(), `${originalStart}review`);
	await startField.fill(originalStart);
	await suite.getByRole("button", { name: "Close test suite" }).click();
	await page.getByRole("button", { name: "Network", exact: true }).click();
	await page.locator("pre button").first().click();
	const details = page.getByRole("dialog", { name: "Diagnostics" });
	await details.getByText("Response headers").waitFor();
	await details.getByRole("button", { name: "Copy as cURL" }).click();
	await page.waitForFunction(() => document.body.dataset.copied?.startsWith("curl -q --globoff"));
	await details.getByRole("button", { name: "Review for Pi" }).click();
	await details.getByRole("textbox").fill("Only share this diagnostic");
	await details.getByRole("button", { name: "Send for analysis" }).click();
	await transcript.getByText("Analysis received", { exact: true }).waitFor();
	await transcript
		.getByText(/Only share this diagnostic/)
		.first()
		.waitFor();
	await panel.getByRole("button", { name: "Debug", exact: true }).click();
	await page.getByRole("button", { name: "Resume", exact: true }).click();
	await panel.getByText("Initial scan").waitFor();
	const scan = panel.getByRole("region", { name: "Debug scan" });
	await scan.focus();
	await page.keyboard.press("End");
	await page.waitForFunction(() => (document.activeElement?.scrollTop ?? 0) > 0);
	await panel.getByRole("button", { name: "Debug with Pi" }).click();
	const debug = page.getByRole("dialog", { name: "Debug with Pi" });
	await debug.getByLabel("Observed behavior").fill("Check for layout regressions");
	await debug.getByRole("button", { name: "Start diagnosis" }).click();
	await transcript.getByText("Debug scan received", { exact: true }).waitFor();
	await panel.getByText("Pi rechecked").waitFor();
	await transcript
		.getByText(/Check for layout regressions/)
		.first()
		.waitFor();
	await panel.getByRole("button", { name: "Agent", exact: true }).click();
	const lock = panel.getByLabel("Read-only", { exact: true });
	await lock.click();
	await panel.getByText(/Read-only browser tools for this project/).waitFor();
	assert.equal(await lock.isChecked(), true);
	await panel.getByRole("button", { name: "Review page" }).click();
	assert.match(await panel.getByLabel("Browser task").inputValue(), /accessibility/);
	if (process.env.AGENT_SHOT) await panel.screenshot({ path: process.env.AGENT_SHOT });
	await panel.getByRole("button", { name: "Send task" }).click();
	await transcript.getByText("Agent review received", { exact: true }).waitFor();
	await panel.getByText("wait + read", { exact: true }).waitFor();
	await panel.getByRole("button", { name: "Checks", exact: true }).click();
	await panel.getByRole("button", { name: /Select all|First 8/ }).click();
	const chosen = (await panel.getByRole("checkbox", { checked: true }).count()) - 1;
	assert.ok(chosen >= 2 && chosen <= 8);
	const activeAddress = await page.getByLabel("Address", { exact: true }).inputValue();
	await panel.getByRole("button", { name: "Run checks" }).click();
	await panel.getByText(new RegExp(`of ${chosen} passed`)).waitFor();
	await panel
		.getByText(/Broken images/)
		.first()
		.waitFor();
	assert.equal(await page.getByLabel("Address", { exact: true }).inputValue(), activeAddress);
	await panel.getByRole("button", { name: "Recheck", exact: true }).click();
	await panel.getByRole("button", { name: "Analyze with Pi", exact: true }).click();
	await transcript.getByText("Tab checks received", { exact: true }).waitFor();
	await panel.getByRole("button", { name: /Activity \(/ }).click();
	await panel.getByText("checks", { exact: true }).locator("..").getByText("Done", { exact: true }).waitFor();
	assert.equal(await panel.getByRole("region", { name: "Agent activity" }).getAttribute("tabindex"), "0");
	await panel.getByRole("button", { name: "Checks", exact: true }).click();
	await panel.getByText(new RegExp(`of ${chosen} passed`)).waitFor();
	await panel.getByRole("button", { name: /Activity \(/ }).click();
	await panel.getByRole("button", { name: "Clear activity" }).click();
	await panel.getByText(/No browser actions/).waitFor();
	await lock.click();
	await panel.getByText(/Last 30 calls/).waitFor();
	assert.equal(await lock.isChecked(), false);
	await page.getByRole("button", { name: "Developer tools", exact: true }).click();
	await screen.focus();
	await page.keyboard.press("Control+k");
	await palette.fill("Accessibility audit");
	await page.keyboard.press("Enter");
	const audit = page.getByRole("dialog", { name: "Accessibility audit" });
	const impact = audit.getByRole("combobox", { name: "Impact" });
	await impact.selectOption("serious");
	const finding = audit.locator("summary").filter({ hasText: "lang attribute" }).first();
	await finding.focus();
	await page.keyboard.press("Enter");
	await audit
		.getByText(/html-has-lang/)
		.first()
		.waitFor();
	await audit.getByRole("button", { name: /Manual review/ }).click();
	await audit.getByText(/need a person/).waitFor();
	await audit.getByRole("button", { name: /Violations/ }).click();
	await audit.getByRole("button", { name: "Recheck" }).click();
	await audit.getByText(/Rechecked/).waitFor();
	await audit.getByRole("button", { name: "Copy summary" }).click();
	await page.waitForFunction(() => document.body.dataset.copied?.includes("html-has-lang"));
	await audit.getByRole("button", { name: "Review with Pi" }).click();
	const requestText = await audit.getByLabel("Audit request").inputValue();
	assert.match(requestText, /html-has-lang/);
	assert.doesNotMatch(requestText, /127\.0\.0\.1|#hero|<html>/);
	await audit.getByRole("button", { name: "Send to Pi" }).click();
	await transcript.getByText("Accessibility report received", { exact: true }).waitFor();
	await audit.waitFor({ state: "detached" });
	await more.click();
	await page.getByRole("menuitem", { name: "Pin tab", exact: true }).click();
	await page.locator("li[data-pinned=true][data-active=true]:first-child").waitFor();
	await more.click();
	await page.getByRole("menuitem", { name: "New tab group" }).click();
	await groupEditor.getByLabel("Group name").fill("Release");
	await groupEditor.getByRole("button", { name: "Create group" }).click();
	await page.getByRole("button", { name: "Collapse Release" }).waitFor();
	await more.click();
	await page.getByRole("menuitem", { name: "Bookmarks and history" }).click();
	const library = page.getByRole("dialog", { name: "Browser library" });
	await library.getByRole("button", { name: "Bookmark page" }).click();
	await library.getByRole("button", { name: "Remove bookmark", exact: true }).waitFor();
	await library.getByRole("button", { name: "Workspaces", exact: true }).click();
	await library.getByRole("button", { name: "Save tabs" }).click();
	await library.getByRole("button", { name: "Select Release" }).click();
	await library.getByLabel("Workspace name").fill("QA tabs");
	await library.getByRole("button", { name: "Save workspace", exact: true }).click();
	await library.getByText("Workspace saved.").waitFor();
	await library.getByLabel("Search workspaces").fill("QA");
	await library.getByRole("button", { name: "Review", exact: true }).click();
	if (process.env.WORKSPACE_SHOT) await library.screenshot({ path: process.env.WORKSPACE_SHOT });
	await library.evaluate((el) => {
		el.style.width = "360px";
	});
	assert.ok(
		await library.evaluate((el) =>
			[el, ...el.querySelectorAll("section,section>div")].every((node) => node.scrollWidth <= node.clientWidth + 1),
		),
	);
	if (process.env.WORKSPACE_SHOT) await library.screenshot({ path: `${process.env.WORKSPACE_SHOT}.narrow.png` });
	await library.evaluate((el) => el.style.removeProperty("width"));
	await library.getByRole("button", { name: "Rename", exact: true }).click();
	await library.getByLabel("Workspace name").fill("QA review");
	await library.getByRole("button", { name: "Save name" }).click();
	await library.getByText("QA review", { exact: true }).waitFor();
	await library.getByRole("button", { name: "History", exact: true }).click();
	await library.getByRole("searchbox").fill("preview");
	await library.locator('button[title$="/preview"]').waitFor();
	await library.getByRole("button", { name: "Close browser library" }).click();
	const count = await tabs.count();
	await more.click();
	await page.getByRole("menuitem", { name: "Workspaces" }).click();
	await library.getByRole("button", { name: "Review", exact: true }).click();
	await library.getByRole("button", { name: "Open workspace" }).click();
	await tabs.nth(count).waitFor();
	await page.getByRole("button", { name: "Collapse Release" }).nth(1).waitFor();
	await more.click();
	await page.getByRole("menuitem", { name: "Workspaces" }).click();
	await library.getByRole("button", { name: "Review", exact: true }).click();
	await library.getByRole("button", { name: "Delete", exact: true }).click();
	await library.getByRole("button", { name: "Confirm deletion" }).click();
	await library.getByText(/Workspace deleted/).waitFor();
	await library.getByRole("button", { name: "Close browser library" }).click();
	await responsive.click();
	await page.getByRole("button", { name: "Manage devices" }).click();
	await library.getByLabel("Device name").fill("Custom phone");
	await library.getByLabel("Device width").fill("411");
	await library.getByRole("button", { name: "Save device" }).click();
	await library.getByText("Device saved").waitFor();
	await library.getByRole("button", { name: "Settings" }).click();
	await library.getByText(`Pi Roam Browser v${browserVersion}`, { exact: true }).waitFor();
	const restoreTabs = library.getByLabel("Restore open tabs");
	await restoreTabs.uncheck();
	await library.getByRole("button", { name: "Save settings" }).click();
	await library.getByRole("alert").waitFor();
	const cancelRestore = library.getByRole("button", { name: "Cancel", exact: true });
	assert.ok(await cancelRestore.evaluate((el) => el === document.activeElement));
	await page.keyboard.press("Escape");
	await library.getByRole("button", { name: "Save settings" }).waitFor();
	assert.ok(await restoreTabs.isChecked());
	assert.ok(await restoreTabs.evaluate((el) => el === document.activeElement));
	await restoreTabs.uncheck();
	await library.getByRole("button", { name: "Save settings" }).click();
	await library.getByRole("button", { name: "Cancel", exact: true }).click();
	assert.ok(await restoreTabs.isChecked());
	await restoreTabs.uncheck();
	await library.getByRole("button", { name: "Save settings" }).click();
	await library.getByRole("button", { name: "Turn off restore" }).click();
	await library.getByText("Settings saved").waitFor();
	await library.getByRole("button", { name: "Close browser library" }).click();
	await more.click();
	await page.getByRole("menuitem", { name: "Browser settings" }).click();
	assert.equal(await restoreTabs.isChecked(), false);
	assert.ok(
		await library
			.getByRole("button", { name: "Settings", exact: true })
			.evaluate((el) => el === document.activeElement),
	);
	await page.keyboard.press("Escape");
	await library.waitFor({ state: "detached" });
	assert.ok(await more.evaluate((el) => el === document.activeElement));
	await more.click();
	await page.getByRole("menuitem", { name: "Browser settings" }).click();
	await restoreTabs.check();
	await library.getByLabel("New tab size").selectOption("411 × 844");
	await library.getByLabel("Fit pane zoom").selectOption("125");
	await library.getByRole("button", { name: "Save settings" }).click();
	await library.getByText("Settings saved").waitFor();
	await library.getByRole("button", { name: "Close browser library" }).click();
	await page.keyboard.press("Escape");
	await page.getByRole("button", { name: "New tab", exact: true }).click();
	await responsive.filter({ hasText: "411 × 844" }).waitFor();
});
validateSelection();
