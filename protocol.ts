import { arr, bool, int, lit, num, obj, oneOf, opt, type Static, str, union } from "@earendil-works/pi-roam/v1";

export type Scope = { project: string; conversation: string; folder: string; agent: boolean };
export type Point = { x: number; y: number };
export type Viewport = { width: number; height: number };
export type Region = Point & Viewport;

/** A captured selection. Screenshots and frames use JPEG base64 without a data URL prefix. */
export type Annotation = {
	scroll?: Point;
	url: string;
	viewport: Viewport;
	region: Region;
	screenshot: string;
	element?: string;
	styles?: Record<string, string>;
	comment: string;
};

const position = { x: num(), y: num() };
const selector = str({ min: 1, max: 16384 });
const panel = oneOf("console", "errors", "network");
export type Panel = Static<typeof panel>;

const url = str({ min: 1, max: 65536 });
const tab = { tab: str({ min: 1, max: 128 }) };
const file = { selector, path: str({ max: 4096 }) };
const size = int({ min: 100, max: 4096 });
export const parameters = {
	new: { url: opt(url) },
	navigate: { url },
	switch: tab,
	close: tab,
	back: {},
	forward: {},
	reload: { hard: opt(bool()) },
	tabs: {},
	screenshot: {},
	read: {
		refs: opt(bool()),
		waitFor: opt(selector),
		state: opt(oneOf("visible", "hidden", "attached", "detached")),
		timeout: opt(int({ min: 100, max: 15000 })),
	},
	resize: { width: size, height: size },
	click: { selector },
	fill: { selector, text: str() },
	type: { text: str() },
	key: { key: str({ max: 128 }) },
	mouse: { event: oneOf("down", "up", "move", "click"), ...position, button: opt(oneOf("left", "middle", "right")) },
	scroll: { dx: num(), dy: num(), x: opt(num()), y: opt(num()) },
	evaluate: { script: str({ max: 1_000_000 }) },
	diagnostics: { panel },
	checks: { targets: arr(obj({ ...tab, pageId: opt(str({ min: 1, max: 64 })) })) },
	debug: { tab: opt(tab.tab), pageId: opt(str({ min: 1, max: 64 })) },
	inspect: position,
	upload: file,
	download: file,
} as const;

export const Device = obj({ name: str({ min: 1, max: 40 }), ...parameters.resize });
const Engine = oneOf("chromium", "chrome");
export type BrowserEngineName = Static<typeof Engine>;
export const Preferences = obj({
	engine: opt(Engine),
	zoom: int({ min: 50, max: 200 }),
	restore: bool(),
	remember: bool(),
	viewport: opt(obj(parameters.resize)),
});
export type Preferences = Static<typeof Preferences>;
export type Device = Static<typeof Device>;
const workspaceName = str({ min: 1, max: 80 });
const workspaceRef = { id: tab.tab, revision: tab.tab };
const groupColor = oneOf("blue", "green", "amber", "purple", "rose");
export const TabGroup = obj({ id: tab.tab, name: workspaceName, color: groupColor, collapsed: bool() });
export type TabGroup = Static<typeof TabGroup>;
export const Workspace = obj({
	...workspaceRef,
	name: workspaceName,
	updated: int(),
	full: bool(),
	tabs: arr(
		obj({
			url,
			title: str({ max: 300 }),
			active: opt(bool()),
			pinned: opt(bool()),
			group: opt(TabGroup),
			viewport: opt(obj(parameters.resize)),
			scroll: opt(obj(position)),
		}),
	),
});
export type Workspace = Static<typeof Workspace>;
export type Library = {
	bookmarks: { url: string; title: string }[];
	history: { url: string; time: number }[];
	devices: Device[];
	settings: Preferences;
};
const cssValue = opt(str({ min: 1, max: 128 }));
const patch = obj({
	"background-color": cssValue,
	color: cssValue,
	"font-size": cssValue,
	"font-weight": cssValue,
	"line-height": cssValue,
	padding: cssValue,
	margin: cssValue,
	"border-radius": cssValue,
	gap: cssValue,
});
export type StylePatch = Static<typeof patch>;
const storageArea = oneOf("local", "session", "cookies");
export type StorageArea = Static<typeof storageArea>;
const itemId = str({ min: 1, max: 64 });
const storageChange = union([
	obj({ kind: lit("read"), id: itemId }),
	obj({ kind: lit("delete"), id: itemId }),
	obj({ kind: lit("update"), id: itemId, value: str({ max: 16384 }) }),
	obj({ kind: lit("add"), key: str({ min: 1, max: 1024 }), value: str({ max: 16384 }) }),
]);
export type StorageItem = {
	id: string;
	key: string;
	length?: number;
	locked?: boolean;
	cookie?: {
		domain: string;
		path: string;
		expires: number;
		secure: boolean;
		httpOnly: boolean;
		sameSite?: string;
		partitioned: boolean;
	};
};
export type StorageView = { items: StorageItem[]; total: number; value?: string };
const recorderInput = union([
	obj({ kind: lit("click"), ...position }),
	obj({ kind: lit("scroll"), ...position, dx: num(), dy: num() }),
	obj({
		kind: lit("key"),
		key: oneOf("Tab", "Shift+Tab", "Enter", "Escape", "ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"),
	}),
]);
export type RecorderInput = Static<typeof recorderInput>;
const route = str({ min: 1, max: 2048 });
const css = str({ min: 1, max: 512 });
const workflowStep = union([
	obj({ kind: lit("click"), selector: css, tag: str({ min: 1, max: 32 }), url: route }),
	obj({
		kind: lit("key"),
		key: oneOf("Tab", "Shift+Tab", "Enter", "Escape", "ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"),
		url: route,
		selector: css,
	}),
	obj({ kind: lit("scroll"), ...position, dx: num(), dy: num(), url: route }),
	obj({ kind: lit("manual") }),
	obj({ kind: oneOf("visible", "hidden", "exists"), selector: css }),
	obj({ kind: lit("text"), selector: css, value: str({ min: 1, max: 512 }) }),
	obj({ kind: lit("url"), value: route }),
]);
export type WorkflowStep = Static<typeof workflowStep>;
const workflowName = str({ min: 1, max: 80 });
export const Workflow = obj({ name: workflowName, start: route, steps: arr(workflowStep) });
export type Workflow = Static<typeof Workflow>;
export type RecordedTarget = { signature: string; tag: string; route?: string; selector?: string };
export const Command = union([
	obj({ action: lit("switchEngine"), engine: Engine }),
	obj({ action: lit("manualLogin"), engine: Engine }),
	obj({ action: lit("editGroup"), id: opt(tab.tab), name: workspaceName, color: groupColor, tabs: arr(tab.tab) }),
	obj({ action: lit("collapseGroup"), id: tab.tab, collapsed: bool() }),
	obj({ action: lit("ungroup"), id: tab.tab }),
	obj({ action: lit("workspaces") }),
	obj({
		action: lit("saveWorkspace"),
		name: workspaceName,
		full: bool(),
		selected: arr(obj({ id: tab.tab, url })),
		replace: opt(obj(workspaceRef)),
	}),
	obj({ action: lit("renameWorkspace"), ...workspaceRef, name: workspaceName }),
	obj({ action: lit("deleteWorkspace"), ...workspaceRef }),
	obj({ action: lit("restoreWorkspace"), ...workspaceRef }),
	obj({ action: lit("workflows"), ...tab, save: opt(Workflow), remove: opt(workflowName) }),
	obj({ action: lit("testViewport"), ...tab, id: tab.tab, device: opt(Device) }),
	obj({
		action: lit("testStep"),
		...tab,
		start: route,
		step: opt(workflowStep),
		runId: opt(tab.tab),
		checkOverflow: opt(bool()),
	}),
	obj({
		action: lit("recorder"),
		...tab,
		input: recorderInput,
		suggest: opt(bool()),
		replay: opt(str({ min: 1, max: 64 })),
	}),
	obj({
		action: lit("storage"),
		...tab,
		url,
		area: storageArea,
		change: opt(storageChange),
		query: opt(str({ max: 256 })),
		offset: opt(int({ min: 0, max: 10000000 })),
	}),
	obj({ action: lit("profile"), ...tab, record: bool() }),
	obj({ action: lit("networkDetail"), ...tab, id: str({ min: 1, max: 64 }) }),
	obj({ action: lit("responsive"), ...tab, sizes: arr(Device) }),
	obj({ action: lit("verify"), ...tab, sizes: arr(Device), scroll: opt(obj(position)) }),
	obj({ action: lit("previewCSS"), ...tab, selection: tab.tab, patch }),
	obj({ action: lit("resetCSS"), ...tab, selection: tab.tab }),
	obj({ action: lit("library") }),
	obj({ action: lit("bookmark"), url, title: str({ max: 300 }), remove: bool() }),
	obj({ action: lit("forget"), url: opt(url) }),
	obj({ action: lit("preferences"), settings: Preferences }),
	obj({ action: lit("device"), device: Device, remove: bool() }),
	obj({ action: lit("pin"), ...tab, pinned: bool() }),
	obj({ action: lit("elementHTML"), ...tab, ...position, selector }),
	obj({ action: lit("clearLogs"), ...tab, panel }),
	obj({ action: lit("capture"), ...tab, full: bool() }),
	obj({
		action: lit("state"),
		since: opt(int()),
		knownTabs: opt(str({ max: 64 })),
		reference: opt(obj({ ...tab, since: opt(int()) })),
		pane: opt(obj(parameters.resize)),
	}),
	obj({ action: oneOf("install", "servers", "takeover", "resume", "fit") }),
	obj({ action: lit("annotate"), expected: opt(selector), ...position, width: opt(num()), height: opt(num()) }),
	obj({ action: oneOf("back", "forward", "tabs", "screenshot") }),
	obj({ action: lit("read"), ...parameters.read }),
	obj({ action: lit("audit"), ...tab, url }),
	obj({ action: lit("agentControl"), readOnly: opt(bool()), clear: opt(bool()) }),
	obj({ action: lit("reload"), ...parameters.reload }),
	obj({ action: lit("new"), ...parameters.new }),
	obj({ action: lit("openLink"), url }),
	obj({ action: lit("navigate"), ...parameters.navigate }),
	obj({ action: lit("moveTab"), ...tab, target: tab.tab }),
	obj({ action: lit("switch"), ...parameters.switch }),
	obj({ action: lit("close"), ...parameters.close }),
	obj({ action: lit("resize"), ...parameters.resize }),
	obj({ action: lit("click"), ...parameters.click }),
	obj({ action: lit("fill"), ...parameters.fill }),
	obj({ action: lit("type"), ...parameters.type }),
	obj({ action: lit("key"), ...parameters.key }),
	obj({ action: lit("mouse"), ...parameters.mouse }),
	obj({ action: lit("scroll"), ...parameters.scroll }),
	obj({ action: lit("evaluate"), ...parameters.evaluate }),
	obj({ action: lit("diagnostics"), ...parameters.diagnostics, tab: opt(tab.tab) }),
	obj({ action: lit("checks"), ...parameters.checks }),
	obj({ action: lit("debug"), ...parameters.debug }),
	obj({ action: lit("inspect"), ...parameters.inspect }),
	obj({ action: lit("upload"), ...parameters.upload }),
	obj({ action: lit("download"), ...parameters.download }),
]);
export type Command = Static<typeof Command>;
/** Visual feedback for the viewer only. Never include selectors, keys or input values. */
export type AgentActivity = {
	id: number;
	kind:
		| "move"
		| "click"
		| "press"
		| "release"
		| "type"
		| "scroll"
		| "navigate"
		| "inspect"
		| "read"
		| "capture"
		| "key"
		| "upload"
		| "download"
		| "evaluate";
	done: boolean;
	point?: Point;
	region?: Region;
};
export type TabCheck = { tab: string; report: DebugReport } | { tab: string; reason: string };
export type DebugReport = {
	tab: string;
	pageId: string;
	viewport: Viewport;
	ready: boolean;
	incomplete: boolean;
	errors: number;
	failed: number;
	serverErrors: number;
	clientErrors: number;
	brokenImages: number;
	overflowPx: number;
	loadMs?: number;
};
export type BrowserState = {
	manualLogin?: BrowserEngineName;
	tabsVersion?: string;
	/** Only set on the wire when the viewer already has this exact ordered tab list. */
	reuseTabs?: boolean;
	agentReadOnly?: boolean;
	debugRevision?: number;
	activity?: AgentActivity;
	settings?: Preferences;
	devices?: Device[];

	scroll?: Point;
	/** `failed` is the address of a page that could not be loaded. */
	tabs: {
		id: string;
		title: string;
		url: string;
		failed?: string;
		icon?: string;
		sleeping?: boolean;
		pinned?: boolean;
		group?: TabGroup;
	}[];
	active: string;
	fitPane: boolean;
	viewport: Viewport;
	control: "agent" | "human" | "idle";
	revision: number;
	frame?: string;
	reference?: { tab: string; revision: number; frame?: string };
	/** How many tabs reopen, once Chromium has closed. */
	closed?: number;
};
/** A development server on the device Pi Roam runs on. Its title is the page's own words. */
export type LocalServer = { url: string; title: string };
export type Inspection = {
	advanced?: {
		computed: Record<string, string>;
		path: string[];
		attributes: Record<string, string>;
	};
	selection?: string;
	selector: string;
	tag: string;
	classes: string | null;
	styles: Record<string, string>;
	region: Region;
	scroll: Point;
};
export type DeviceShot = Device & { jpeg: string; overflow: number };
/** One size of a verification run. `stable` is false when the page was still loading or moving. */
export type VerifiedShot = Device & { png: string; overflow: number; scroll: Point; stable: boolean };
/** Addresses are origin and path only. `scroll` is the position asked for; a shot has the one it reached. */
export type Verification = {
	url: string;
	scroll: Point;
	shots: VerifiedShot[];
	errors: string[];
	failed: string[];
};
export type RequestTiming = {
	start: number;
	firstByte?: number;
	total?: number;
	dns?: number;
	connect?: number;
	wait?: number;
	download?: number;
};
export type RequestSummary = {
	method: string;
	status: string;
	type: string;
	domain: string;
	timing?: RequestTiming;
};
export type NetworkDetail = {
	method: string;
	url: string;
	timing?: RequestTiming;
	request: Record<string, string>;
	response: Record<string, string>;
	payload: string;
	body: string;
};
export type PerformanceReport = {
	ttfbMs?: number;
	fcpMs?: number;
	lcpMs?: number;
	cls?: number;
	domReadyMs?: number;
	loadMs?: number;
	elements: number;
	heapMiB?: number;
	resources: number;
	transferKiB: number;
	scripts: number;
	images: number;
	recording?: {
		elapsedMs: number;
		framesPerSecond: number[];
		maxFrameGapMs?: number;
		longTasks?: number;
		longestTaskMs?: number;
		blockingMs?: number;
	};
};
export type AgentEntry = {
	id: number;
	action: string;
	status: "Running" | "Done" | "Failed" | "Blocked" | "Interrupted";
	duration?: number;
};
export type AuditFinding = {
	id: string;
	help: string;
	impact: string;
	tags: string[];
	count: number;
	examples: { target: string; fix: string }[];
};
export type AuditReport = { version: string; passed: number; violations: AuditFinding[]; incomplete: AuditFinding[] };
export type Reply = {
	audit?: AuditReport;
	agentLog?: AgentEntry[];
	agentReadOnly?: boolean;
	workspaces?: Workspace[];
	workflows?: Workflow[];
	waiting?: string;
	recorded?: RecordedTarget;
	storage?: StorageView;
	profile?: PerformanceReport;
	shots?: DeviceShot[];
	verification?: Verification;
	requestIds?: string[];
	requests?: RequestSummary[];
	detail?: NetworkDetail;
	preview?: { region: Region; scroll: Point };
	library?: Library;
	inspection?: Inspection;
	png?: string;
	servers?: LocalServer[];
	state?: BrowserState;
	result?: unknown;
	annotation?: Annotation;
	screenshot?: string;
	installation?: string;
};
