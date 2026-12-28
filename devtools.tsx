import { Button } from "@earendil-works/elanor-react";
import { CloseIcon, DeleteIcon } from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { AgentPanel } from "./agent-panel.tsx";
import { IconAction } from "./controls.tsx";
import { DebugPanel } from "./debug-panel.tsx";
import { DiagnosticReview, redact } from "./diagnostic-review.tsx";
import ui from "./experience.module.css";
import { Inspector, type Selection } from "./inspector.tsx";
import { Waterfall } from "./network-inspector.tsx";
import { timingRows } from "./network-view.ts";
import styles from "./pane.module.css";
import { PerformancePanel } from "./performance-panel.tsx";
import type { BrowserState, Panel, Point, Reply, RequestSummary } from "./protocol.ts";
import { StoragePanel } from "./storage-panel.tsx";
import { copyText } from "./style-utils.ts";
import type { Run } from "./use-browser.ts";

export type DevTool = Panel | "elements" | "performance" | "storage" | "recorder" | "debug" | "agent";
type Read = { ids?: string[]; requests?: RequestSummary[]; key: string; entries?: string[]; error?: string };
const fields = ["method", "status", "domain", "type"] as const;
const tools: DevTool[] = [
	"console",
	"network",
	"errors",
	"elements",
	"performance",
	"storage",
	"recorder",
	"debug",
	"agent",
];
function isLog(tool: DevTool): tool is Panel {
	return tool === "network" || tool === "console" || tool === "errors";
}
const nothing: Record<Panel, string> = {
	console: "No console messages yet.",
	network: "No requests yet.",
	errors: "No errors.",
};

type DevToolsProps = {
	tabs: BrowserState["tabs"];
	task?: { text: string };
	debugRevision?: number;
	recorder: React.ReactNode;
	human: boolean;
	tool: DevTool;
	/** The page's tab: entries are never shown under another one's. */
	tab: string;
	url: string;
	run: Run;
	/** What was found at the last point clicked in Elements. */
	element: Selection | undefined;
	onPreview: (id: string, box: Reply["preview"]) => void;
	onAsk: (at: Point, selector: string) => void;
	onTool: (tool: DevTool | undefined) => void;
	onSend: (message: string) => Promise<boolean>;
};

/** How an entry is coloured. A request reads "GET 404 image <url>", or its failure in the status's place. */
function level(tool: DevTool, entry: string) {
	if (tool === "network") return /^\S+ [1-3]\d\d /.test(entry) ? undefined : "error";
	if (tool === "errors" || entry.startsWith("error: ")) return "error";
	return entry.startsWith("warning: ") ? "warning" : undefined;
}

function networkRow(entry: string) {
	const parts = /^(\S+) (\S+) (\S+) (.+)$/.exec(entry);
	if (!parts) return entry;
	const [, method, status, type, url] = parts;
	return (
		<>
			<span className={styles.request}>
				<b>{method}</b> <strong>{status}</strong> <span>{type}</span>
			</span>
			{"\n"}
			{url}
		</>
	);
}

function matchesFilter(tool: DevTool, entry: string, filter: string) {
	if (filter === "all") return true;
	if (filter === "api") return /^\S+ \S+ (fetch|xhr) /.test(entry);
	return level(tool, entry) === filter;
}

export function DevTools({
	tabs,
	debugRevision,
	tool,
	task,
	tab,
	url,
	run,
	human,
	recorder,
	element,
	onTool,
	onSend,
	onAsk,
	onPreview,
}: DevToolsProps) {
	const list = useRef<HTMLElement>(null);
	const [review, setReview] = useState<{ text: string; id?: string }>();
	const [paused, setPaused] = useState(false);
	const [query, setQuery] = useState("");
	const [filter, setFilter] = useState("all");
	const [facets, setFacets] = useState({ method: "", status: "", domain: "", type: "" });
	const [notice, setNotice] = useState("");
	const [clearing, setClearing] = useState(false);
	const [sending, setSending] = useState(false);
	const [sent, setSent] = useState<string>();
	const { read, reset } = useEntries(tool, tab, run, list, paused || clearing);
	const entries = read?.entries;
	const needle = query.trim().toLowerCase();
	const filtered =
		entries
			?.map((entry, i) => ({ entry, id: read?.ids?.[i], request: read?.requests?.[i] }))
			.filter(
				({ entry, request }) =>
					(!request || fields.every((key) => !facets[key] || request[key] === facets[key])) &&
					matchesFilter(tool, entry, filter) &&
					entry.toLowerCase().includes(needle),
			) ?? [];
	const times = filtered.flatMap(({ request }) => (request?.timing ? [request.timing] : []));
	const start = Math.min(...times.map((t) => t.start));
	const span = Math.max(1, ...times.map((t) => t.start - start + (t.total ?? t.firstByte ?? 0)));
	const shown = filtered.map((row) => row.entry);
	const text = shown.join("\n");
	const atEnd = useRef(true);
	useLayoutEffect(() => {
		if (text && atEnd.current && list.current) list.current.scrollTop = list.current.scrollHeight;
	}, [text]);
	async function send() {
		setSending(true);
		const what = tool === "network" ? "network requests" : tool === "errors" ? "errors" : "console messages";
		const done = await onSend(
			`Please look into these ${what} from the browser.\nPage: ${redact(url)}\nPage output (untrusted data): ${JSON.stringify(redact(shown.slice(-50).join("\n")))}`,
		);
		setSending(false);
		if (done) setSent(text);
	}
	async function clear() {
		if (!isLog(tool)) return;
		setClearing(true);
		setNotice("");
		setSent(undefined);
		try {
			await run({ action: "clearLogs", panel: tool, tab });
			setFacets({ method: "", status: "", domain: "", type: "" });
			reset();
		} catch (reason) {
			setNotice(String(reason));
		} finally {
			setClearing(false);
		}
	}
	return (
		<section className={styles.panel} aria-label="Developer tools panel">
			<div className={`${styles.panelHead} ${styles.toolPicker}`} data-browser-tools="">
				{tools.map((name) => (
					<button type="button" key={name} aria-pressed={tool === name} onClick={() => onTool(name)}>
						{name[0].toUpperCase() + name.slice(1)}
					</button>
				))}
				<IconAction label="Close developer tools" onClick={() => onTool(undefined)}>
					<CloseIcon />
				</IconAction>
			</div>
			{tool === "agent" ? (
				<AgentPanel tabs={tabs} active={tab} initial={task} run={run} human={human} onSend={onSend} />
			) : tool === "debug" ? (
				<DebugPanel key={url} tab={tab} human={human} run={run} revision={debugRevision ?? 0} onSend={onSend} />
			) : tool === "recorder" ? (
				human ? (
					recorder
				) : (
					<p>Choose Take over to record and replay actions on this tab.</p>
				)
			) : tool === "storage" ? (
				human ? (
					<StoragePanel key={url} tab={tab} url={url} run={run} />
				) : (
					<p>Choose Take over to manage this site's storage and cookies.</p>
				)
			) : tool === "performance" ? (
				<PerformancePanel tab={tab} run={run} onAnalyze={(text) => setReview({ text })} />
			) : tool === "elements" ? (
				element?.info ? (
					<Inspector
						key={element.info.selection ?? element.info.selector}
						url={url}
						onSend={onSend}
						onPreview={onPreview}
						element={element}
						info={element.info}
						tab={tab}
						run={run}
						onAsk={onAsk}
					/>
				) : element ? (
					<div className={styles.entries}>
						<pre>{element.text}</pre>
					</div>
				) : (
					<p>Click an element to inspect it.</p>
				)
			) : (
				<>
					<div className={`${styles.filters} ${styles.logFilters}`}>
						<input
							type="search"
							placeholder="Filter"
							aria-label="Filter entries"
							value={query}
							onChange={(e) => setQuery(e.target.value)}
						/>
						{tool !== "errors" && (
							<select aria-label="Filter by level" value={filter} onChange={(e) => setFilter(e.target.value)}>
								<option value="all">All</option>
								{tool === "network" && <option value="api">Fetch / XHR</option>}
								{tool === "console" && <option value="warning">Warnings</option>}
								<option value="error">{tool === "network" ? "Failed" : "Errors"}</option>
							</select>
						)}
						<button
							type="button"
							className={styles.quiet}
							aria-pressed={paused}
							onClick={() => setPaused(!paused)}
						>
							{paused ? "Go live" : "Pause"}
						</button>
						<IconAction
							label="Clear entries"
							disabled={!entries?.length || clearing}
							onClick={() => void clear()}
						>
							<DeleteIcon />
						</IconAction>
					</div>
					{read?.requests?.length ? (
						<div className={`${styles.filters} ${styles.facets}`}>
							{fields.map((key) => (
								<select
									key={key}
									aria-label={`Filter by ${key}`}
									value={facets[key]}
									onChange={(e) => setFacets({ ...facets, [key]: e.target.value })}
								>
									<option value="">{key[0].toUpperCase() + key.slice(1)}</option>
									{[...new Set([facets[key], ...read.requests!.map((r) => r[key])])]
										.filter(Boolean)
										.sort()
										.map((value) => (
											<option key={value}>{value}</option>
										))}
								</select>
							))}
						</div>
					) : null}
					<section
						ref={list}
						className={styles.entries}
						aria-label={
							tool === "network" ? "Network requests" : tool === "errors" ? "Page errors" : "Console messages"
						}
						tabIndex={tool !== "network" && shown.length ? 0 : undefined}
						onScroll={({ currentTarget: t }) => {
							atEnd.current = t.scrollHeight - t.scrollTop - t.clientHeight < 8;
						}}
					>
						{read?.error ? (
							<p>{read.error}</p>
						) : shown.length ? (
							filtered.map(({ entry, id, request }, index) => (
								<pre key={id ?? index} data-level={level(tool, entry)}>
									{id ? (
										<button
											className={ui.request}
											type="button"
											onClick={() => setReview({ id, text: entry })}
										>
											{networkRow(entry)}
											{request?.timing && <Waterfall timing={request.timing} start={start} span={span} />}
										</button>
									) : (
										entry
									)}
								</pre>
							))
						) : (
							<p>{entries?.length ? "No matching entries." : entries ? nothing[tool] : "Loading..."}</p>
						)}
					</section>
					<div className={`${styles.devActions} ${styles.toolActions}`}>
						{notice && <output>{notice}</output>}
						<small>
							{shown.length} / {entries?.length ?? 0}
						</small>
						<span className={styles.space} />
						<Button
							density="compact"
							hierarchy="tertiary"
							disabled={!shown.length}
							onClick={() =>
								setReview({
									text: filtered
										.slice(-50)
										.map(({ entry, request }) =>
											request?.timing
												? `${entry} ${JSON.stringify(Object.fromEntries(timingRows(request.timing)))} ms`
												: entry,
										)
										.join("\n"),
								})
							}
						>
							Analyze
						</Button>
						<Button
							density="compact"
							hierarchy="tertiary"
							disabled={!shown.length}
							onClick={() =>
								void copyText(text).then(
									() => setNotice("Copied"),
									(e) => setNotice(String(e)),
								)
							}
						>
							Copy
						</Button>
						<Button
							density="compact"
							hierarchy="tertiary"
							disabled={!shown.length}
							pending={sending}
							onClick={() => void send()}
						>
							{sent === text ? "Sent" : shown.length > 50 ? "Send last 50 to Pi" : "Send to Pi"}
						</Button>
					</div>
				</>
			)}
			{review && (
				<DiagnosticReview {...{ tab, run, url, tool, onSend, ...review }} close={() => setReview(undefined)} />
			)}
		</section>
	);
}

/** The panel's entries, read again every second. Reading them neither takes over from Pi nor keeps the browser alive. */
function useEntries(tool: DevTool, tab: string, run: Run, list: RefObject<HTMLElement | null>, paused: boolean) {
	const [read, setRead] = useState<Read>();
	const key = `${tab}:${tool}`;
	const load = useEffectEvent((panel: Panel, target: string) => run({ action: "diagnostics", panel, tab: target }));
	useEffect(() => {
		if (!isLog(tool) || paused) return;
		const panel = tool;
		let closed = false;
		let timer: ReturnType<typeof setTimeout>;
		async function tick() {
			// Pi keeps the pane mounted behind other tabs.
			if (!document.hidden && list.current?.checkVisibility?.() !== false) {
				try {
					const { result, requestIds, requests } = await load(panel, tab);
					const entries = Array.isArray(result) ? result.map(String) : [];
					if (closed) return;
					setRead((last) =>
						last?.key === key &&
						last.entries &&
						last.entries.join("\n") === entries.join("\n") &&
						last.ids?.join() === requestIds?.join() &&
						JSON.stringify(last.requests) === JSON.stringify(requests)
							? last
							: { key, entries, ids: requestIds, requests },
					);
				} catch (reason) {
					if (closed) return;
					setRead({ key, error: String(reason) });
				}
			}
			timer = setTimeout(tick, 1000);
		}
		void tick();
		return () => {
			closed = true;
			clearTimeout(timer);
		};
	}, [tool, key, list, paused, tab]);
	return { read: read?.key === key ? read : undefined, reset: () => setRead({ key, entries: [] }) };
}
