import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, SIGN_IN_STORAGE } from "@earendil-works/pi-roam/v1";
import { TEST_MODEL_PROVIDER, testServer } from "@earendil-works/pi-roam/v1/testing";
import { chromium, type Page } from "playwright";
import { localServer, pluginRoot } from "./plugin-root.ts";
import { session } from "./session.ts";

async function ask(page: Page, message: string, reply: string) {
	await page.getByRole("textbox", { name: "Message", exact: true }).fill(message);
	await page.getByRole("button", { name: "Send", exact: true }).click();
	await page.getByText(reply, { exact: true }).waitFor();
}

async function waitForFit(page: Page) {
	await page.waitForFunction(() => {
		const image = document.querySelector<HTMLImageElement>('img[alt="Browser page"]');
		const stage = image?.parentElement?.parentElement?.parentElement;
		return (
			stage &&
			image &&
			stage.clientWidth > 0 &&
			image.naturalWidth === stage.clientWidth &&
			image.naturalHeight === stage.clientHeight
		);
	});
}

it("opens an agent-controlled browser beside chat, suspends control and stages page feedback", async (t) => {
	let probes = 0;
	let loads = 0;
	const site = createServer((request, response) => {
		if (request.url === "/probe") {
			probes++;
			response.end("ok");
			return;
		}
		if (request.url === "/review") loads++;
		response.setHeader("Content-Type", "text/html");
		response.end(
			`<!doctype html><title>Fixture</title><a id="hero" style="position:fixed;inset:0;background:#0ae" href="/review">Review this</a>`,
		);
	});
	site.listen(0, "127.0.0.1");
	await once(site, "listening");
	t.after(() => site[Symbol.asyncDispose]());
	const address = site.address();
	assert(address && typeof address !== "string");
	const url = `http://127.0.0.1:${address.port}`;
	const server = await testServer(
		{ ...localServer, plugins: [await pluginRoot(t), TEST_MODEL_PROVIDER], idleMs: 60_000 },
		context,
	);
	try {
		const origin = `http://127.0.0.1:${server.port}`;
		await using browser = await chromium.launch({ channel: "chromium" });
		const { token, path } = await session(server, url);
		const page = await browser.newPage({
			viewport: { width: 1600, height: 1000 },
			storageState: {
				cookies: [],
				origins: [{ origin, localStorage: [{ name: SIGN_IN_STORAGE, value: token }] }],
			},
		});
		page.setDefaultTimeout(15_000);
		await page.goto(origin + path);

		await ask(page, "Open the fixture", "Navigation complete");
		await page.getByRole("tab", { name: "Browser" }).waitFor();
		const screen = page.getByRole("application", { name: "Interactive browser" });
		await waitForFit(page);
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
		assert.equal(probes, 0);
		await resume.click();
		await resume.waitFor({ state: "hidden" });
		await ask(page, "Evaluate after resume", "Second attempt complete");
		assert.equal(probes, 1);

		await page.getByRole("button", { name: "Developer tools", exact: true }).click();
		await page.getByRole("button", { name: "Network", exact: true }).click();
		await page
			.locator("pre")
			.filter({ hasText: `${url}/probe` })
			.first()
			.waitFor();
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
		assert.equal(probes, 2);
		// The keys reload the page in the pane, never Pi around it.
		await page.evaluate(() => document.body.setAttribute("data-kept", ""));
		await screen.focus();
		for (const keys of ["Control+r", "Control+Shift+R"]) {
			const before = loads;
			await page.keyboard.press(keys);
			for (let i = 0; i < 100 && loads === before; i++) await page.waitForTimeout(100);
			assert.equal(loads, before + 1, keys);
		}
		await page.keyboard.press("Control+l");
		await page.locator('input[aria-label="Address"]:focus').waitFor();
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
		assert.equal(probes, 3);
		assert.equal(browser.contexts()[0].pages().length, 1);
		const tabs = page.locator("[data-browser-pane] li[data-active]");
		await tabs.nth(1).waitFor();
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
		assert.deepEqual(server.errors, []);
		assert.deepEqual(server.pageErrors, []);
	} finally {
		await server.close(context);
	}
});
