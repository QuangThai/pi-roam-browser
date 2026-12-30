import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, defineFacet } from "@earendil-works/pi-roam/v1";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { command } from "@earendil-works/pi-roam/v1/web";
import { fireEvent, waitFor } from "@testing-library/dom";
import { AgentPanel } from "../agent-panel.tsx";
import { comparison, DebugPanel } from "../debug-panel.tsx";
import { Inspector } from "../inspector.tsx";
import { LibraryDialog } from "../library-dialog.tsx";
import { RequestInspector } from "../network-inspector.tsx";
import { BrowserPane } from "../pane.tsx";
import { PerformancePanel } from "../performance-panel.tsx";
import type { Annotation, BrowserState, Command, Reply } from "../protocol.ts";
import { shortcuts } from "../shortcuts.ts";
import { StoragePanel } from "../storage-panel.tsx";
import { Suite } from "../suite.tsx";

const facet = defineFacet((_host, self) => {
	for (const shortcut of Object.values(shortcuts)) command(self, shortcut);
});

let page: PageStandIns;
beforeEach(async () => {
	page = await pageStandIns({ facets: [{ name: "quangthai.browser", facet }] }, context);
});
afterEach(async () => {
	await page.close(context);
	assert.deepEqual(page.errors, []);
});

const viewport = { width: 800, height: 400 };
const url = "http://localhost:3000/";
const initial: BrowserState = {
	tabs: [{ id: "1", title: "Example", url }],
	active: "1",
	fitPane: true,
	viewport,
	control: "agent",
	frame: "AA==",
	revision: 7,
};

it("retains tab labels on frame-only updates and accepts a replacement tab list", async () => {
	const other = { id: "2", title: "Other", url };
	const tabs = [...initial.tabs, other];
	let replace = false;
	page.render(
		<BrowserPane
			run={async (command) => {
				if (command.action !== "state") return {};
				if (!command.knownTabs) return { state: { ...initial, tabs, tabsVersion: "first" } };
				return {
					state: !replace
						? { ...initial, tabsVersion: "first", reuseTabs: true, tabs: [], revision: 8, frame: "AQ==" }
						: { ...initial, tabsVersion: "next", tabs: [{ ...initial.tabs[0], title: "Second title" }, other] },
				};
			}}
			send={async () => {}}
		/>,
	);
	await waitFor(() => assert.match(page.screen.getByAltText("Browser page").getAttribute("src") ?? "", /AQ==/));
	assert.ok(page.screen.getByRole("button", { name: "Example" }));
	replace = true;
	await page.screen.findByRole("button", { name: "Second title" });
});
async function render(logs?: string[], saved?: Reply) {
	const commands: Command[] = [];
	const polls: Command[] = [];
	const batches: { notes: Annotation[]; message: string }[] = [];
	const state = { ...initial };
	async function run(command: Command): Promise<Reply> {
		if (command.action === "state")
			return { state: { ...state, frame: command.since === state.revision ? undefined : state.frame } };
		if (command.action === "servers") return { servers: [{ url: "http://localhost:5173/", title: "Shop" }] };
		if (command.action !== "diagnostics") commands.push(command);
		if (saved && (command.action === "library" || command.action === "workspaces")) return saved;
		switch (command.action) {
			case "takeover":
				state.control = "human";
				break;
			case "resume":
				state.control = "idle";
				break;
			case "resize":
				state.fitPane = false;
				state.viewport = { width: command.width, height: command.height };
				break;
			case "diagnostics":
				polls.push(command);
				return { result: logs ?? [`entry: ${command.panel}`] };
			case "inspect":
				return { result: "<h1>Title</h1>" };
			case "recorder":
				return command.replay ? {} : { recorded: { tag: "input", signature: "sample" } };
			case "annotate": {
				const { x, y, width = 10, height = 10 } = command;
				return { annotation: { url, viewport, screenshot: "AAAA", comment: "", region: { x, y, width, height } } };
			}
		}
		return {};
	}
	page.render(
		<BrowserPane
			run={run}
			send={async (notes, message) => {
				batches.push({ notes, message });
			}}
		/>,
	);
	const surface = await page.screen.findByRole("application");
	surface.getBoundingClientRect = () => new DOMRect(10, 20, 400, 200);
	function select(x: number, y: number, x2 = x, y2 = y) {
		fireEvent.pointerDown(surface, { clientX: x, clientY: y });
		fireEvent.pointerUp(surface, { clientX: x2, clientY: y2 });
	}
	return { commands, batches, surface, select, state, polls };
}

async function click(name: string) {
	await page.user.click(await page.screen.findByRole("button", { name }));
}

it("leaves Pi in control when tabbing through the preview or pasting non-text", async () => {
	const { commands, surface } = await render();
	surface.focus();
	assert.ok(fireEvent.keyDown(surface, { key: "Tab" }));
	assert.ok(fireEvent.keyDown(surface, { key: "Tab", shiftKey: true }));
	fireEvent.paste(surface, { clipboardData: { getData: () => "" } });
	fireEvent.keyDown(surface, { key: "Escape" });
	assert.ok(document.activeElement !== surface);
	assert.deepEqual(commands, []);
});

it("releases a cancelled drag at its last position with the original button", async () => {
	const { commands, surface } = await render();
	fireEvent.pointerDown(surface, { pointerId: 1, button: 1, clientX: 50, clientY: 90 });
	fireEvent.pointerMove(surface, { pointerId: 1, clientX: 75, clientY: 87 });
	fireEvent.pointerCancel(surface, { pointerId: 1, button: -1 });
	await waitFor(() =>
		assert.deepEqual(commands.at(-1), { action: "mouse", event: "up", x: 130, y: 134, button: "middle" }),
	);
});

it("records only with takeover, pauses for private text and waits for confirmation before replay", async () => {
	const { surface, select, commands } = await render();
	await click("Developer tools");
	await click("Recorder");
	await page.screen.findByText(/Choose Take over/);
	await click("Take over");
	await click("Record");
	select(50, 90);
	fireEvent.paste(surface, { clipboardData: { getData: () => "private-content" } });
	fireEvent.keyDown(surface, { key: "x" });
	fireEvent.keyDown(surface, { key: "Tab" });
	await page.screen.findByText("Tab · input");
	await click("Stop");
	assert.equal(page.screen.getAllByText("Manual input").length, 1);
	const recorded = () => commands.filter((c) => c.action === "recorder");
	assert.equal(recorded().length, 2);
	assert.doesNotMatch(JSON.stringify(recorded()), /private-content/);
	await click("Replay");
	await click("Cancel");
	assert.equal(recorded().length, 2);
	await click("Replay");
	await click("Run steps");
	await page.screen.findByText(/Perform this input/);
	assert.equal(recorded().length, 3);
	await click("Continue");
	await page.screen.findByText("Playback complete.");
	assert.equal(recorded().length, 4);
	await click("Remove step 2");
	assert.equal(page.screen.queryByText("Playback complete."), null);
	assert.ok(!page.screen.queryByText("Manual input"));
	await click("Move step 2 up");
	assert.match(page.screen.getAllByRole("listitem").find((item) => item.closest("ol"))?.textContent ?? "", /Tab/);
	await click("Clear");
	assert.ok(!page.screen.queryByText("Tab · input"));
});

it("lets a slow Agent read finish before polling again and preserves a failed task", async (t) => {
	let tick: (() => void) | undefined;
	const schedule = globalThis.setInterval;
	t.mock.method(globalThis, "setInterval", (callback: () => void, ms: number, ...args: unknown[]) => {
		if (ms === 1500) tick = callback;
		return schedule(callback, ms, ...args);
	});
	const request = Promise.withResolvers<Reply>();
	let reads = 0;
	page.render(
		<AgentPanel
			tabs={initial.tabs}
			active="1"
			human={false}
			run={async () => {
				reads++;
				return request.promise;
			}}
			onSend={async () => false}
		/>,
	);
	await page.screen.findByLabelText("Browser task");
	await waitFor(() => assert.ok(tick));
	const initialReads = reads;
	assert.ok(initialReads > 0);
	assert.ok(tick);
	tick();
	tick();
	assert.equal(reads, initialReads);
	request.resolve({ agentReadOnly: true });
	await page.screen.findByText(/Read-only browser tools for this project/);
	await click("Review page");
	await click("Send task");
	await page.screen.findByText(/Could not send the task/);
	assert.match((page.screen.getByLabelText("Browser task") as HTMLTextAreaElement).value, /accessibility/);
});

it("protects a start-only edit and blocks editor changes while saving", async () => {
	stubDialogs();
	const save = Promise.withResolvers<Reply>();
	page.render(
		<Suite
			tab="1"
			url={url}
			recording={[]}
			devices={[]}
			close={() => assert.fail("unexpected close")}
			onSend={async () => true}
			waitForInput={async () => {}}
			run={async (command) => (command.action === "workflows" && command.save ? save.promise : { workflows: [] })}
		/>,
	);
	await waitFor(() =>
		assert.equal((page.screen.getByLabelText("Close test suite") as HTMLButtonElement).disabled, false),
	);
	await page.user.type(page.screen.getByLabelText("Start URL"), "routes");
	await click("Close test suite");
	await page.screen.findByText("Discard unsaved changes?");
	await click("Cancel");
	assert.equal((page.screen.getByLabelText("Start URL") as HTMLInputElement).value, `${url}routes`);
	await page.user.type(page.screen.getByLabelText("Test name"), "Routes");
	await page.user.selectOptions(page.screen.getByLabelText("Add assertion"), "url");
	await click("Save test");
	assert.ok(page.screen.getByLabelText("Start URL").closest("[inert]"));
	save.reject(new Error("Save unavailable"));
	await page.screen.findByText(/Save unavailable/);
	assert.equal(page.screen.getByLabelText("Start URL").closest("[inert]"), null);
	assert.equal((page.screen.getByLabelText("Test name") as HTMLInputElement).value, "Routes");
});

it("stops subsequent steps on Stop and when leaving the recorder", async () => {
	const { select, commands } = await render();
	await click("Take over");
	await page.screen.findByText("You have control");
	await click("Developer tools");
	await click("Recorder");
	await click("Record");
	select(50, 90);
	select(80, 70);
	await page.screen.findByText("Click input · 140, 100");
	await click("Stop");
	const count = () => commands.filter((c) => c.action === "recorder" && c.replay).length;
	for (const [i, label] of ["Stop", "Console"].entries()) {
		await click("Replay");
		await click("Run steps");
		await waitFor(() => assert.equal(count(), i + 1));
		await click(label);
		await new Promise((resolve) => setTimeout(resolve, 420));
		assert.equal(count(), i + 1);
	}
});

it("keeps a sleeping tab's title readable and exposes both states to assistive technology", async () => {
	const { commands, state } = await render();
	state.tabs = [...state.tabs, { id: "2", title: "Project notes", url, pinned: true, sleeping: true }];
	const tab = await page.screen.findByRole("button", { name: "Project notes" });
	assert.equal(tab.getAttribute("aria-description"), "Pinned, Sleeping");
	assert.equal(tab.textContent, "Project notes");
	await page.user.click(tab);
	assert.deepEqual(commands.at(-1), { action: "switch", tab: "2" });
});

it("moves focus across browser tabs without switching until Enter", async () => {
	const { commands, state } = await render();
	state.tabs = [...state.tabs, { id: "2", title: "Other", url: "https://example.com" }];
	const other = await page.screen.findByRole("button", { name: "Other" });
	const first = page.screen.getByRole("button", { name: "Example" });
	other.focus();
	await page.user.keyboard("{ArrowRight}");
	assert.ok(document.activeElement === first);
	await page.user.keyboard("{ArrowLeft}");
	assert.ok(document.activeElement === other);
	assert.deepEqual(commands, []);
	await page.user.keyboard("{Enter}");
	assert.deepEqual(commands.at(-1), { action: "switch", tab: "2" });
	state.active = "2";
	await waitFor(() => assert.equal(other.getAttribute("aria-current"), "true"));
	assert.equal(first.getAttribute("aria-current"), "false");
	assert.ok(document.activeElement === other);
});

it("does not take over on hover; forwards scaled clicks, text, keys and scroll before explicit resume", async () => {
	const { commands, surface, select } = await render();
	fireEvent.pointerMove(surface, { clientX: 30, clientY: 40 });
	await page.screen.findByText("Pi is browsing");
	assert.equal(commands.length, 0);
	select(50, 90);
	await page.screen.findByText("You have control");
	assert.equal(commands[0].action, "takeover");
	assert.equal(page.screen.getByAltText("Browser page").getAttribute("src"), "data:image/jpeg;base64,AA==");
	fireEvent.pointerMove(surface, { clientX: 75, clientY: 87 });
	fireEvent.pointerMove(surface, { clientX: 78, clientY: 89 });
	fireEvent.keyDown(surface, { key: "x" });
	fireEvent.keyDown(surface, { key: "Enter" });
	fireEvent.wheel(surface, { clientX: 60, clientY: 120, deltaY: 40 });
	await click("Resume");
	await page.screen.findByText("Ready");
	assert.deepEqual(
		commands.filter((c) => c.action !== "takeover"),
		[
			{ action: "mouse", event: "down", x: 80, y: 140, button: "left" },
			{ action: "mouse", event: "up", x: 80, y: 140, button: "left" },
			{ action: "mouse", event: "move", x: 136, y: 138, button: "left" },
			{ action: "type", text: "x" },
			{ action: "key", key: "Enter" },
			{ action: "scroll", x: 100, y: 200, dx: 0, dy: 40 },
			{ action: "resume" },
		],
	);
});

it("stages, edits and removes notes, then sends one batch with the selected region and screenshot", async () => {
	const { select, batches, commands } = await render();
	await click("Annotate");
	select(30, 40);
	const draft = await page.screen.findByLabelText<HTMLTextAreaElement>("Comment");
	await page.user.type(draft, "Remove this");
	fireEvent.keyDown(draft, { key: "Escape", isComposing: true });
	fireEvent.keyDown(draft, { key: "Enter", isComposing: true });
	assert.equal(page.screen.getByLabelText("Comment"), draft);
	assert.equal(draft.value, "Remove this");
	await click("Save comment");
	select(100, 110, 40, 60);
	await page.user.type(await page.screen.findByLabelText("Comment"), "Update");
	await click("Save comment");
	await click("Delete comment 1");
	await click("Edit comment 1");
	await page.user.type(await page.screen.findByLabelText("Comment"), " colors");
	await click("Save comment");
	await page.user.type(await page.screen.findByLabelText("Message to Pi"), "Please fix");
	assert.equal(batches.length, 0);
	assert.deepEqual(
		commands.filter((c) => c.action === "annotate"),
		[
			{ action: "annotate", x: 40, y: 40 },
			{ action: "annotate", x: 60, y: 80, width: 120, height: 100 },
		],
	);
	await click("Send to Pi");
	assert.deepEqual(batches, [
		{
			notes: [
				{
					url,
					viewport,
					screenshot: "AAAA",
					comment: "Update colors",
					region: { x: 60, y: 80, width: 120, height: 100 },
				},
			],
			message: "Please fix",
		},
	]);
	assert.equal(
		commands.some((c) => c.action === "mouse" || c.action === "resume"),
		false,
	);
});

it("navigates local sites, rotates a mobile viewport and inspects without clicking", async () => {
	const { commands, select } = await render();
	const address = page.screen.getByLabelText("Address");
	await page.user.clear(address);
	await page.user.type(address, "localhost:4000/path{Enter}");
	await waitFor(() =>
		assert.ok(commands.some((c) => c.action === "navigate" && c.url === "http://localhost:4000/path")),
	);
	const size = await page.screen.findByRole("button", { name: /^Responsive mode, \d+ × \d+/ });
	await page.user.click(size);
	await click("Mobile 390 × 844");
	await waitFor(() => assert.match(size.textContent ?? "", /^390 × 844/));
	await page.screen.findByRole("button", { name: /^Responsive mode, 390 × 844/ });
	await click("Rotate");
	await waitFor(() => assert.match(size.textContent ?? "", /^844 × 390/));
	await page.user.click(await page.screen.findByRole("button", { name: /^Responsive mode, 844 × 390/ }));
	await click("Developer tools");
	await page.screen.findByText("entry: console");
	await click("Network");
	await page.screen.findByText("entry: network");
	await click("Elements");
	select(210, 120);
	await page.screen.findByText("<h1>Title</h1>");
	assert.deepEqual(commands.at(-1), { action: "inspect", x: 422, y: 195 });
});

it("shows content dimensions and filters computed properties by value", async () => {
	const computed: Record<string, string> = {
		width: "100px",
		height: "60px",
		"box-sizing": "border-box",
		display: "flex",
	};
	for (const side of ["top", "bottom", "left", "right"]) {
		computed[`border-${side}-width`] = "1px";
		computed[`padding-${side}`] = "4px";
	}
	const info = {
		selector: "#title",
		tag: "h1",
		classes: null,
		styles: { color: "red", "background-color": "white" },
		region: { x: 0, y: 0, width: 100, height: 60 },
		scroll: { x: 0, y: 0 },
		advanced: { computed, path: ["html", "h1#title"], attributes: { role: "heading" } },
	};
	page.render(
		<Inspector
			info={info}
			element={{ info, at: { x: 10, y: 10 }, text: "" }}
			tab="1"
			url={url}
			run={async () => ({})}
			onAsk={() => {}}
			onPreview={() => {}}
			onSend={async () => true}
		/>,
	);
	await page.screen.findByText("h1#title");
	await page.screen.findByRole("button", { name: "Copy selector: h1#title" });
	assert.equal(page.screen.getByRole("region", { name: "Summary properties" }).tabIndex, 0);
	await click("Box model");
	assert.equal((await page.screen.findByTitle("Content width × height")).textContent, "90 × 50");
	assert.equal(page.screen.getByRole("region", { name: "Box measurements" }).tabIndex, 0);
	await page.screen.findByRole("table", { name: /Content 90 × 50/ });
	assert.deepEqual(
		page.screen.getAllByRole("columnheader").map((el) => el.textContent),
		["Layer", "top", "right", "bottom", "left"],
	);
	assert.equal(page.screen.getByRole("row", { name: "padding 4 4 4 4" }).children.length, 5);
	await click("Computed");
	const filter = await page.screen.findByLabelText("Filter computed styles");
	fireEvent.change(filter, { target: { value: "FLEX" } });
	await waitFor(() => assert.ok(!page.screen.queryByText("width")));
	await page.screen.findByText("display");
	fireEvent.change(filter, { target: { value: "FLEXx" } });
	await page.screen.findByText("No matching styles.");
	await click("DOM");
	await page.screen.findByText("heading");
});

it("keeps frames and diagnostics tied to their tab when switching", async () => {
	const { state, commands, polls } = await render();
	await click("Developer tools");
	await page.screen.findByText("entry: console");
	assert.deepEqual(polls.at(-1), { action: "diagnostics", panel: "console", tab: "1" });
	state.tabs = [...state.tabs, { id: "2", title: "Other", url: "https://example.com" }];
	await click("Other");
	assert.deepEqual(commands.at(-1), { action: "switch", tab: "2" });
	state.active = "2";
	state.frame = undefined;
	await page.screen.findByText("Waiting for page…");
	assert.equal(page.screen.queryByText("entry: console"), null);
	assert.equal(page.screen.queryByAltText("Browser page"), null);
});

it("uses the project path and selector for upload and download", async () => {
	const { commands } = await render();
	await click("More browser actions");
	await page.user.click(await page.screen.findByRole("menuitem", { name: "File transfer" }));
	await page.user.type(page.screen.getByLabelText("Project path"), "files/a.txt");
	await page.user.type(page.screen.getByLabelText("Selector"), "#file");
	await click("Transfer");
	await page.screen.findByText("Done");
	assert.deepEqual(commands.at(-1), { action: "upload", selector: "#file", path: "files/a.txt" });
	await page.user.selectOptions(page.screen.getByLabelText("Transfer direction"), "download");
	await click("Transfer");
	await page.screen.findByText("Done");
	assert.deepEqual(commands.at(-1), { action: "download", selector: "#file", path: "files/a.txt" });
});

it("offers a one-click install then opens the first tab", async () => {
	let installed = false;
	page.render(
		<BrowserPane
			run={async (command) => {
				if (command.action === "install") installed = true;
				return installed ? { state: initial } : { installation: "Chromium required" };
			}}
			send={async () => {}}
		/>,
	);
	await page.screen.findByText("Chromium required");
	await click("Install Chromium");
	await page.screen.findByAltText("Browser page");
});

it("shows live console entries without taking over from Pi, and sends them on request", async () => {
	const { commands, batches } = await render();
	await click("Developer tools");
	await page.screen.findByText("entry: console");
	assert.deepEqual(commands, []);
	await page.screen.findByText("Pi is browsing");
	await click("Send to Pi");
	await page.screen.findByRole("button", { name: "Sent" });
	assert.deepEqual(batches[0].notes, []);
	assert.match(batches[0].message, /entry: console/);
	assert.match(batches[0].message, /untrusted/);
});

it("leaves Pi at work while the address is read, and takes over once it is changed", async () => {
	const { commands } = await render();
	const address = page.screen.getByLabelText<HTMLInputElement>("Address");
	assert.equal(address.value, "localhost:3000");
	await page.user.click(address);
	assert.equal(address.value, url);
	assert.deepEqual(commands, []);
	await page.user.keyboard("example.com");
	assert.deepEqual(commands, [{ action: "takeover" }]);
	await page.user.keyboard("{Escape}");
	assert.equal(address.value, "localhost:3000");
});

it("returns from address editing to the preview without forwarding Escape or taking control", async () => {
	const { surface, commands } = await render();
	surface.focus();
	await page.user.keyboard("{Control>}l{/Control}");
	const field = page.screen.getByLabelText("Address");
	assert.ok(document.activeElement === field);
	fireEvent.keyDown(field, { key: "Escape", isComposing: true });
	assert.ok(document.activeElement === field);
	await page.user.keyboard("{Escape}");
	assert.ok(document.activeElement === surface);
	assert.deepEqual(commands, []);
});

it("comments on the whole view and saves with Enter", async () => {
	const { commands } = await render();
	await click("More browser actions");
	await page.user.click(await page.screen.findByRole("menuitem", { name: "Comment on the whole view" }));
	await page.user.type(await page.screen.findByLabelText("Comment"), "Too busy{Enter}");
	await page.screen.findByRole("button", { name: "Delete comment 1" });
	assert.deepEqual(
		commands.filter((c) => c.action === "annotate"),
		[{ action: "annotate", x: 0, y: 0, width: 800, height: 400 }],
	);
});

it("keeps the address that failed instead of Chromium's error page", async () => {
	const { state } = await render();
	const address = page.screen.getByLabelText<HTMLInputElement>("Address");
	await page.user.click(address);
	await page.user.keyboard("localhost:4000{Enter}");
	state.tabs = [{ id: "1", title: "localhost", url: "chrome-error://chromewebdata/" }];
	await waitFor(() => assert.equal(address.value, "localhost:4000"));
	state.tabs = [{ id: "1", title: "Example", url }];
	await waitFor(() => assert.equal(address.value, "localhost:3000"));
});

it("asks Pi about the element under a right click, and gives the browser back before sending", async () => {
	const { commands, batches, surface } = await render();
	const at = { button: 2, clientX: 50, clientY: 90 };
	fireEvent.pointerDown(surface, at);
	fireEvent.contextMenu(surface, at);
	fireEvent.pointerUp(surface, at);
	const item = await page.screen.findByRole("menuitem", { name: "Fix this…" });
	assert.deepEqual(commands, []);
	await page.user.click(item);
	const field = await page.screen.findByLabelText("Message about this element");
	await page.user.type(field, "too dark{Enter}");
	await waitFor(() => assert.equal(field.isConnected, false));
	assert.equal(batches[0].notes[0].comment, "Fix this: too dark");
	assert.deepEqual(commands, [{ action: "takeover" }, { action: "annotate", x: 80, y: 140 }, { action: "resume" }]);
});

it("leaves the browser with the person who asks while in control, and cancels without a message", async () => {
	const { commands, batches, surface } = await render();
	await click("Take over");
	await page.screen.findByText("You have control");
	fireEvent.contextMenu(surface, { button: 2, clientX: 50, clientY: 90 });
	await page.user.click(await page.screen.findByRole("menuitem", { name: "Ask Pi about this…" }));
	await page.screen.findByLabelText("Message about this element");
	await click("Cancel");
	await waitFor(() => assert.equal(page.screen.queryByLabelText("Message about this element"), null));
	assert.equal(
		commands.some((c) => c.action === "resume"),
		false,
	);
	assert.deepEqual(batches, []);
});

it("passes a right click with Shift on to the page", async () => {
	const { commands, surface } = await render();
	const at = { button: 2, shiftKey: true, clientX: 50, clientY: 90 };
	fireEvent.pointerDown(surface, at);
	fireEvent.contextMenu(surface, at);
	fireEvent.pointerUp(surface, at);
	await waitFor(() => assert.equal(commands.length, 3));
	assert.deepEqual(commands.at(-1), { action: "mouse", event: "up", x: 80, y: 140, button: "right" });
	assert.equal(page.screen.queryByRole("menuitem"), null);
});

it("lists the local servers when no page is open, without taking over", async () => {
	const opened: Command[] = [];
	page.render(
		<BrowserPane
			run={async (command) => {
				if (command.action === "state") return { state: { ...initial, tabs: [], active: "", frame: undefined } };
				if (command.action === "servers") return { servers: [{ url: "http://localhost:5173/", title: "Shop" }] };
				opened.push(command);
				return {};
			}}
			send={async () => {}}
		/>,
	);
	const server = await page.screen.findByRole("button", { name: /Shop.*localhost:5173/ });
	assert.deepEqual(opened, []);
	await page.user.click(server);
	await waitFor(() => assert.deepEqual(opened.at(-1), { action: "new", url: "http://localhost:5173/" }));
});

it("runs the pane's keys from the page, and passes every other key on to it", async () => {
	const { commands, surface } = await render();
	await click("Take over");
	await page.screen.findByText("You have control");
	surface.focus();
	await page.user.keyboard("{Control>}r{/Control}{Control>}{Shift>}R{/Shift}{/Control}{Alt>}{ArrowLeft}{/Alt}");
	await page.user.keyboard("{Control>}b{/Control}");
	await waitFor(() =>
		assert.deepEqual(commands, [
			{ action: "takeover" },
			{ action: "reload" },
			{ action: "reload", hard: true },
			{ action: "back" },
			{ action: "key", key: "Control+b" },
		]),
	);
	await page.user.keyboard("{Control>}l{/Control}");
	const address = page.screen.getByLabelText<HTMLInputElement>("Address");
	assert.ok(document.activeElement === address);
	assert.equal(address.value, url);
	assert.equal(commands.length, 5);
});

it("leaves the keys to Pi outside the pane", async () => {
	const { commands } = await render();
	(document.activeElement as HTMLElement).blur();
	await page.user.keyboard("{Control>}r{/Control}{Control>}l{/Control}");
	assert.deepEqual(commands, []);
	assert.ok(document.activeElement === document.body);
});

it("keeps the focus in the pane as tabs come and go, starting a new one in its address", async () => {
	const { commands, state, surface } = await render();
	surface.focus();
	await page.user.keyboard("{Alt>}t{/Alt}");
	state.tabs = [...state.tabs, { id: "2", title: "", url: "about:blank" }];
	state.active = "2";
	state.revision++;
	await waitFor(() => assert.ok(document.activeElement === page.screen.getByLabelText("Address")));
	(await page.screen.findByRole("application")).focus();
	await page.user.keyboard("{Alt>}w{/Alt}");
	await waitFor(() => assert.deepEqual(commands.at(-1), { action: "close", tab: "2" }));
	state.tabs = state.tabs.slice(0, 1);
	state.active = "1";
	state.revision++;
	await waitFor(() => assert.ok(document.activeElement?.hasAttribute("data-browser-pane")));
});

it("finds abbreviated commands, remembers a selection and stages AI review without sending", async () => {
	stubDialogs();
	const { commands, batches } = await render();
	const show = async () => {
		(await page.screen.findByRole("application")).focus();
		await page.user.keyboard("{Control>}k{/Control}");
		return page.screen.findByRole("combobox", { name: "Command palette" });
	};
	await page.user.type(await show(), "hr{Enter}");
	await waitFor(() => assert.deepEqual(commands.at(-1), { action: "reload", hard: true }));
	const input = await show();
	assert.match(page.screen.getAllByRole("option")[0].textContent ?? "", /RecentHard reload/);
	await page.user.type(input, "review page{Enter}");
	const task = (await page.screen.findByLabelText("Browser task")) as HTMLTextAreaElement;
	assert.match(task.value, /usability/);
	await page.user.type(await show(), "inspect layout{Enter}");
	await waitFor(() => assert.match(task.value, /clipped content/));
	assert.deepEqual(batches, []);
});

it("announces a failed device save and keeps the form ready to retry", async (t) => {
	stubDialogs();
	// Node's fetch FormData cannot read an HTML form. Use the fixture's DOM implementation.
	const native = globalThis.FormData;
	globalThis.FormData = document.defaultView!.FormData;
	t.after(() => {
		globalThis.FormData = native;
	});
	let attempts = 0;
	page.render(
		<LibraryDialog
			initial="Devices"
			tabs={initial.tabs}
			tab={initial.tabs[0]}
			close={() => {}}
			visit={() => {}}
			apply={() => {}}
			run={async (command) => {
				const library = { bookmarks: [], history: [], settings: { zoom: 100, restore: true, remember: true } };
				if (command.action !== "device") return { library: { ...library, devices: [] } };
				if (++attempts === 1) throw new Error("Could not save browser data.");
				return { library: { ...library, devices: [command.device] } };
			}}
		/>,
	);
	const name = await page.screen.findByLabelText("Device name");
	await page.user.type(name, "Trail phone");
	await click("Save device");
	assert.match((await page.screen.findByRole("alert")).textContent ?? "", /Could not save/);
	assert.equal((name as HTMLInputElement).value, "Trail phone");
	await click("Save device");
	await page.screen.findByText("Device saved");
	assert.equal(page.screen.queryByRole("alert"), null);
	assert.equal(attempts, 2);
});

it("searches open tabs and saved pages together and previews a workspace before restoring", async () => {
	stubDialogs();
	const { surface, commands, state } = await render(undefined, {
		library: {
			bookmarks: [{ title: "Đường mòn", url: `${url}walk` }],
			history: [{ url: `${url}duong/history`, time: 1 }],
			devices: [],
			settings: { zoom: 100, restore: true, remember: true },
		},
		workspaces: [
			{ name: "Hiking", id: "a", revision: "1", updated: 1, full: false, tabs: [{ title: "Duong", url }] },
		],
	});
	state.tabs = [...state.tabs, { id: "2", title: "Duong docs", url }];
	await page.screen.findByText("Duong docs");
	surface.focus();
	await page.user.keyboard("{Control>}k{/Control}");
	const input = await page.screen.findByRole("combobox", { name: "Command palette" });
	await page.user.type(input, "duong");
	await waitFor(() => assert.equal(page.screen.getAllByRole("option").length, 4));
	await page.user.clear(input);
	await page.user.type(input, "hiking{Enter}");
	await page.screen.findByText(/Open 1 new tab alongside/);
	assert.ok(!commands.some((c) => c.action === "restoreWorkspace"));
});

it("keeps the reference frame across polls, swaps input targets and exits when the reference closes", async () => {
	stubDialogs();
	const first = initial.tabs[0];
	const second = { id: "2", title: "Second", url };
	let tabs = [first, second];
	let active = first;
	let reused = false;
	const actions: Command[] = [];
	page.render(
		<BrowserPane
			send={async () => {}}
			run={async (command) => {
				if (command.action === "state") {
					const request = command.reference;
					const other = tabs.find((t) => t.id !== active.id && t.id === request?.tab);
					if (other && request?.since === 9) reused = true;
					return {
						state: {
							...initial,
							tabs,
							active: active.id,
							reference: other
								? { tab: other.id, revision: 9, frame: request?.since === 9 ? undefined : "AQ==" }
								: undefined,
						},
					};
				}
				if (command.action === "takeover" || command.action === "switch") actions.push(command);
				if (command.action === "switch") active = second;
				return {};
			}}
		/>,
	);
	(await page.screen.findByRole("application")).focus();
	await page.user.keyboard("{Control>}k{/Control}");
	await page.user.type(await page.screen.findByRole("combobox", { name: "Command palette" }), "split view{Enter}");
	await waitFor(() => assert.ok(reused));
	assert.match(page.screen.getByAltText("Reference page").getAttribute("src") ?? "", /AQ==/);
	await click("Swap");
	assert.deepEqual(actions, []);
	await click("Activate Second");
	await page.screen.findByRole("button", { name: "Activate Example" });
	assert.deepEqual(actions, [{ action: "takeover" }, { action: "switch", tab: "2" }]);
	tabs = [second];
	await waitFor(() => assert.ok(!page.screen.queryByLabelText("Reference tab")));
});

it("keeps an empty quick switcher inert and returns focus on Escape", async () => {
	stubDialogs();
	const { commands } = await render();
	const preview = await page.screen.findByRole("application");
	preview.focus();
	await page.user.keyboard("{Alt>}q{/Alt}");
	const input = await page.screen.findByRole("combobox", { name: "Switch tabs", expanded: false });
	assert.equal(input.hasAttribute("aria-controls"), false);
	assert.equal(page.screen.queryByRole("listbox"), null);
	await page.screen.findByText("No other open tabs.");
	await page.user.keyboard("{ArrowDown}{Enter}{Escape}");
	assert.ok(document.activeElement === preview);
	assert.deepEqual(commands, []);
});

it("switches tabs by keyboard without loading the saved library", async () => {
	stubDialogs();
	const { commands, state } = await render();
	state.tabs = [...state.tabs, { id: "2", title: "Docs", url }, { id: "3", title: "Settings", url }];
	await page.screen.findByText("Docs");
	(await page.screen.findByRole("application")).focus();
	await page.user.keyboard("{Alt>}q{/Alt}");
	assert.equal(document.activeElement?.getAttribute("aria-label"), "Switch tabs");
	assert.deepEqual(commands, []);
	await page.user.keyboard("{ArrowDown}{Enter}");
	assert.deepEqual(commands, [{ action: "takeover" }, { action: "switch", tab: "3" }]);
});

it("offers a hard reload with its keys in the menu", async () => {
	const { commands } = await render();
	await click("More browser actions");
	const item = await page.screen.findByRole("menuitem", { name: /Hard reload/ });
	assert.match(item.textContent ?? "", /Ctrl\+Shift\+R/);
	await page.user.click(item);
	await waitFor(() => assert.deepEqual(commands.at(-1), { action: "reload", hard: true }));
});

it("offers the tabs of a closed browser again, without taking over", async () => {
	const sent: Command[] = [];
	let open = false;
	page.render(
		<BrowserPane
			run={async (command) => {
				if (command.action === "state")
					return {
						state: open
							? initial
							: { ...initial, tabs: [], active: "", frame: undefined, closed: 2, control: "idle" },
					};
				if (command.action === "servers") return { servers: [] };
				sent.push(command);
				open = true;
				return {};
			}}
			send={async () => {}}
		/>,
	);
	await click("Reopen 2 tabs");
	await page.screen.findByAltText("Browser page");
	assert.deepEqual(sent, [{ action: "tabs" }]);
});

it("shows the address of a reopened page that could not be loaded", async () => {
	const { state } = await render();
	state.tabs = [
		{ id: "1", title: "localhost", url: "chrome-error://chromewebdata/", failed: "http://localhost:4000/" },
	];
	const address = page.screen.getByLabelText<HTMLInputElement>("Address");
	await waitFor(() => assert.equal(address.value, "localhost:4000"));
});
it("chooses a dev server with the keyboard and switches to an existing tab", async () => {
	const { commands, state } = await render();
	const input = page.screen.getByRole("combobox", { name: "Address", expanded: false });
	await page.user.click(input);
	await page.user.keyboard("shop");
	const shop = await page.screen.findByRole("option", { name: /Shop/ });
	assert.equal(input.getAttribute("aria-expanded"), "true");
	await page.user.keyboard("{ArrowDown}");
	assert.equal(input.getAttribute("aria-activedescendant"), shop.id);
	await page.user.keyboard("{Enter}");
	assert.equal(input.getAttribute("aria-expanded"), "false");
	await waitFor(() => assert.deepEqual(commands.at(-1), { action: "navigate", url: "http://localhost:5173/" }));
	state.tabs = [...state.tabs, { id: "2", url: "http://localhost:5173/", title: "Store" }];
	await click("Store");
	await page.user.click(input);
	await page.user.click(await page.screen.findByRole("option", { name: /Store/ }));
	assert.deepEqual(commands.at(-1), { action: "switch", tab: "2" });
});

it("duplicates a tab and reopens a tab closed by middle click", async () => {
	const { state, commands, surface } = await render();
	state.tabs = [...state.tabs, { id: "2", url: "https://example.com/", title: "Other" }];
	const other = await page.screen.findByRole("button", { name: "Other" });
	fireEvent.contextMenu(other);
	await page.user.click(await page.screen.findByRole("menuitem", { name: "Duplicate tab" }));
	await waitFor(() => assert.deepEqual(commands.at(-1), { action: "new", url: "https://example.com/" }));
	fireEvent.mouseDown(other, { button: 1 });
	await waitFor(() => assert.deepEqual(commands.at(-1), { action: "close", tab: "2" }));
	surface.focus();
	await page.user.keyboard("{Alt>}{Shift>}t{/Shift}{/Alt}");
	await waitFor(() => assert.deepEqual(commands.at(-1), { action: "new", url: "https://example.com/" }));
});

it("keeps recent addresses without credentials, query or fragment", async () => {
	const { state } = await render();
	const address = page.screen.getByLabelText<HTMLInputElement>("Address");
	state.tabs = [{ id: "1", title: "Site", url: "https://user:secret@example.com/account?token=secret#private" }];
	await waitFor(() => assert.match(address.value, /account/));
	state.tabs = initial.tabs;
	await waitFor(() => assert.equal(address.value, "localhost:3000"));
	await page.user.click(address);
	const recent = await page.screen.findByRole("option", { name: "example.com/account" });
	assert.equal(recent.title, "https://example.com/account");
});

it("closes only the tabs to the right of the context menu target", async () => {
	const { state, commands } = await render();
	state.tabs = [...state.tabs, { id: "2", title: "Middle", url }, { id: "3", title: "Last", url }];
	fireEvent.contextMenu(await page.screen.findByRole("button", { name: "Middle" }));
	await page.user.click(await page.screen.findByRole("menuitem", { name: "Close tabs to the right" }));
	await waitFor(() =>
		assert.deepEqual(
			commands.filter((c) => c.action === "close"),
			[{ action: "close", tab: "3" }],
		),
	);
});

it("positions the Pi cursor and highlight relative to the scaled page and hides them on takeover", async () => {
	const { state, commands } = await render();
	state.control = "idle";
	state.activity = {
		id: 1,
		kind: "click",
		point: { x: 400, y: 100 },
		region: { x: 320, y: 80, width: 160, height: 40 },
		done: true,
	};
	await page.screen.findByText("Pi clicked");
	const overlay = document.querySelector('[data-pi-action="click"]')!;
	const target = overlay.firstElementChild as HTMLElement;
	const pointer = overlay.lastElementChild as HTMLElement;
	assert.equal(target.style.width, "20%");
	assert.equal(pointer.style.left, "50%");
	assert.equal(pointer.style.top, "25%");
	assert.ok(pointer.querySelector("span"));
	await click("Take over");
	await page.screen.findByText("You have control");
	assert.equal(document.querySelector("[data-pi-action]"), null);
	assert.deepEqual(commands, [{ action: "takeover" }]);
});

it("filters and pauses diagnostics, sends only the matches, and clears the selected panel", async () => {
	const logs = ["log: detail", "warning: slow query", "error: missing icon", "error: bad request"];
	const { batches, commands } = await render(logs);
	await click("Developer tools");
	await page.screen.findByText("log: detail");
	const messages = page.screen.getByRole("region", { name: "Console messages" });
	page.screen.getByRole("button", { name: "Clear entries" }).focus();
	await page.user.tab();
	assert.equal(messages.ownerDocument.activeElement, messages);
	await click("Pause");
	await page.user.selectOptions(page.screen.getByLabelText("Filter by level"), "error");
	await page.user.type(page.screen.getByLabelText("Filter entries"), "ICON");
	assert.equal(page.screen.queryByText("log: detail"), null);
	assert.equal(page.screen.queryByText("error: bad request"), null);
	await click("Send to Pi");
	await page.screen.findByRole("button", { name: "Sent" });
	assert.match(batches[0].message, /missing icon/);
	assert.doesNotMatch(batches[0].message, /detail|query|bad request/);
	assert.deepEqual(commands, []);
	await click("Clear entries");
	await page.screen.findByText("No console messages yet.");
	assert.equal(messages.tabIndex, -1);
	assert.deepEqual(commands, [{ action: "clearLogs", tab: "1", panel: "console" }]);
	await click("Go live");
	await page.screen.findByText("error: missing icon");
});

const sampleScan = {
	tab: "1",
	pageId: "sample",
	viewport,
	ready: true,
	incomplete: false,
	failed: 0,
	errors: 2,
	clientErrors: 1,
	serverErrors: 0,
	brokenImages: 0,
	overflowPx: 0,
};
it("compares only complete debug scans on the same page and viewport", () => {
	assert.match(
		comparison(sampleScan, { ...sampleScan, errors: 0, overflowPx: 30 }),
		/1 improved · 1 worsened · 2 checks/,
	);
	assert.match(comparison(sampleScan, { ...sampleScan, incomplete: true }), /Partial history/);
	assert.match(comparison(sampleScan, { ...sampleScan, pageId: "other" }), /Page changed/);
	assert.match(comparison(sampleScan, { ...sampleScan, viewport: { ...viewport, width: 390 } }), /Viewport changed/);
	assert.match(comparison(sampleScan, { ...sampleScan, ready: false }), /loading/);
});
it("keeps Debug local until submission and only requests edits when explicitly selected", async () => {
	stubDialogs();
	const messages: string[] = [];
	const calls: Command[] = [];
	page.render(
		<DebugPanel
			tab="1"
			revision={0}
			human={false}
			run={async (command) => {
				calls.push(command);
				return { result: { ...sampleScan, errors: command.action === "debug" && command.pageId ? 0 : 2 } };
			}}
			onSend={async (text) => {
				messages.push(text);
				return true;
			}}
		/>,
	);
	await page.screen.findByText("Initial scan");
	await click("Recheck");
	await page.screen.findByText(/1 improved/);
	await click("Debug with Pi");
	await page.screen.findByText(/Diagnose only/);
	await click("Cancel");
	assert.equal(messages.length, 0);
	await click("Debug with Pi");
	await page.user.click(await page.screen.findByLabelText(/Allow Pi to edit/));
	await click("Fix and verify");
	await page.screen.findByText(/Sent to Pi/);
	assert.match(messages[0], /Apply a minimal fix/);
	assert.deepEqual(calls.at(-1), { action: "debug", tab: "1", pageId: "sample" });
});

it("hides editors for protected web storage and partitioned cookies", async () => {
	const commands: Command[] = [];
	page.render(
		<StoragePanel
			tab="1"
			url={url}
			run={async (command) => {
				commands.push(command);
				if (command.action !== "storage") throw new Error("Unexpected request");
				return {
					storage: {
						total: 1,
						items: [
							command.area === "cookies"
								? {
										key: "pref",
										id: "1",
										cookie: {
											domain: "localhost",
											path: "/",
											expires: -1,
											secure: true,
											httpOnly: true,
											partitioned: true,
											sameSite: "Lax",
										},
									}
								: { key: "accessToken", length: 22, locked: true, id: "2" },
						],
					},
				};
			}}
		/>,
	);
	await page.screen.findByText(/Protected or too large/);
	await page.screen.findByText(/· 1 item$/);
	assert.ok(!page.screen.queryByRole("button", { name: "Edit" }));
	await click("Cookies");
	await page.screen.findByText(/HttpOnly.*SameSite=Lax.*Partitioned/);
	assert.ok(!page.screen.queryByRole("button", { name: "Delete" }));
	assert.ok(!page.screen.queryByRole("button", { name: "Add key" }));
	assert.ok(commands.every((command) => command.action === "storage" && !command.change));
});

it("keeps a profile local until review and drops old measurements after a failed capture", async () => {
	const reviews: string[] = [];
	const commands: Command[] = [];
	page.render(
		<PerformancePanel
			tab="1"
			onAnalyze={(text) => reviews.push(text)}
			run={async (command) => {
				commands.push(command);
				if (commands.length > 1) throw new Error("Page changed");
				return {
					profile: { elements: 20, resources: 6, transferKiB: 75, scripts: 2, images: 3, cls: 0, fcpMs: 112 },
				};
			}}
		/>,
	);
	await click("Snapshot");
	await page.screen.findByText("112 ms");
	assert.equal(page.screen.getByText("Layout shift (CLS)").nextElementSibling?.textContent, "0");
	assert.deepEqual(commands, [{ action: "profile", tab: "1", record: false }]);
	assert.equal(reviews.length, 0);
	await click("Analyze with Pi");
	assert.equal(JSON.parse(reviews[0]).elements, 20);
	await click("Record 5s");
	await page.screen.findByText(/Page changed/);
	assert.ok(!page.screen.queryByText("112 ms"));
});

it("expands nested JSON for matches, collapses branches and reports missing keys", async () => {
	page.render(
		<RequestInspector
			detail={{
				url: "https://example.org/",
				method: "GET",
				request: {},
				response: {},
				payload: "No body",
				body: JSON.stringify({ items: [{ title: "Example" }], other: 42 }),
			}}
		/>,
	);
	const filter = await page.screen.findByLabelText("Search Response body");
	fireEvent.change(filter, { target: { value: "EXAMPLE" } });
	const leaf = await page.screen.findByText("title");
	const branch = leaf.closest("details")!;
	assert.equal(branch.open, true);
	assert.ok(!page.screen.queryByText("other"));
	await page.user.click(branch.querySelector("summary")!);
	assert.equal(branch.open, false);
	fireEvent.change(filter, { target: { value: "absent" } });
	await page.screen.findByText("No matches.");
});

it("separates failed requests from Fetch and XHR and sends the filtered subset", async () => {
	const { batches } = await render([
		"GET 200 document https://site/",
		"POST 201 fetch https://site/add",
		"GET 404 image https://site/logo.png",
		"GET 200 xhr https://site/list",
	]);
	await click("Developer tools");
	await click("Network");
	const filter = page.screen.getByLabelText("Filter by level");
	await page.user.selectOptions(filter, "error");
	await page.screen.findByText("1 / 4");
	await page.user.selectOptions(filter, "api");
	await page.screen.findByText("2 / 4");
	await click("Send to Pi");
	await page.screen.findByRole("button", { name: "Sent" });
	assert.match(batches[0].message, /POST 201 fetch/);
	assert.match(batches[0].message, /GET 200 xhr/);
	assert.doesNotMatch(batches[0].message, /document|logo.png/);
});

it("keeps pinned tabs when closing the others", async () => {
	const { state, commands } = await render();
	state.tabs = [{ id: "p", url, title: "Pinned", pinned: true }, ...state.tabs, { id: "2", url, title: "Other" }];
	fireEvent.contextMenu(await page.screen.findByRole("button", { name: "Example" }));
	await page.user.click(await page.screen.findByRole("menuitem", { name: "Close other tabs" }));
	await waitFor(() =>
		assert.deepEqual(
			commands.filter((c) => c.action === "close"),
			[{ action: "close", tab: "2" }],
		),
	);
});

function stubDialogs() {
	// jsdom has no modal dialogs. Their Escape and focus are covered end to end.
	Object.assign(HTMLDialogElement.prototype, {
		showModal(this: HTMLDialogElement) {
			this.open = true;
		},
		close(this: HTMLDialogElement) {
			this.open = false;
		},
	});
}
it("keeps the before pictures while the dialog is closed, and refuses them for another page", async () => {
	stubDialogs();
	const commands: Command[] = [];
	const state = { ...initial };
	const shot = (name: string, width: number, height: number) => ({
		name,
		width,
		height,
		png: "AA==",
		overflow: name === "Mobile" ? 12 : 0,
		scroll: { x: 0, y: 0 },
		stable: true,
	});
	let fail = true;
	page.render(
		<BrowserPane
			run={async (command) => {
				if (command.action === "state") return { state: { ...state } };
				if (command.action !== "verify") return {};
				commands.push(command);
				if (fail) throw new Error("Pictures too large.");
				const shots = command.sizes.map((size) => shot(size.name, size.width, size.height));
				return { verification: { url, scroll: { x: 0, y: 0 }, shots, errors: [], failed: [] } };
			}}
			send={async () => {}}
		/>,
	);
	async function show() {
		await click("More browser actions");
		await page.user.click(await page.screen.findByRole("menuitem", { name: "Verify changes" }));
	}
	await show();
	await click("Capture before");
	assert.match((await page.screen.findByRole("alert")).textContent ?? "", /too large/);
	fail = false;
	await click("Capture before");
	await page.screen.findByText("Horizontal overflow 12px");
	assert.equal(page.screen.queryByRole("alert"), null);
	await waitFor(() =>
		assert.ok(document.activeElement === page.screen.getByRole("button", { name: "Verify changes" })),
	);
	const [, sent] = commands;
	assert.ok(sent.action === "verify" && sent.tab === "1");
	assert.deepEqual(
		sent.sizes.map((size) => size.name),
		["Desktop", "Tablet", "Mobile"],
	);
	await click("Close verification");
	state.tabs = [{ id: "1", title: "Example", url: "http://localhost:3000/?other=1" }];
	await page.screen.findByDisplayValue(/other/);
	await show();
	await page.screen.findByText(/The before pictures show http:\/\/localhost:3000\/\./);
	const verify = page.screen.getByRole("button", { name: "Verify changes" });
	assert.ok(verify.matches(":disabled,[aria-disabled=true]"));
	await click("Discard before");
	await page.screen.findByRole("button", { name: "Capture before" });
});

it("confirms engine and login actions separately and keeps failed choices available", async () => {
	stubDialogs();
	const actions: Command[] = [];
	page.render(
		<LibraryDialog
			initial="Settings"
			tabs={initial.tabs}
			tab={initial.tabs[0]}
			close={() => {}}
			visit={() => {}}
			apply={() => {}}
			run={async (command) => {
				if (command.action === "library")
					return {
						library: {
							bookmarks: [],
							history: [],
							devices: [],
							settings: { zoom: 100, restore: true, remember: true },
						},
					};
				actions.push(command);
				throw Error("Unavailable on host");
			}}
		/>,
	);
	const engine = await page.screen.findByLabelText("Browser engine");
	await page.user.selectOptions(engine, "chrome");
	await click("Cancel");
	await click("Sign in manually");
	assert.deepEqual(actions, []);
	await click("Open sign-in window");
	await page.screen.findByRole("alert");
	await click("Cancel");
	await page.user.selectOptions(engine, "chrome");
	await click("Switch browser");
	await page.screen.findByRole("alert");
	assert.deepEqual(actions, [
		{ action: "manualLogin", engine: "chromium" },
		{ action: "switchEngine", engine: "chrome" },
	]);
	assert.equal((engine as HTMLSelectElement).value, "chrome");
});
