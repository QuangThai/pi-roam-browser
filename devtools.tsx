import { Button } from "@earendil-works/elanor-react";
import { CloseIcon } from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { IconAction } from "./controls.tsx";
import styles from "./pane.module.css";
import type { Panel } from "./protocol.ts";
import type { Run } from "./use-browser.ts";

export type DevTool = Panel | "elements";
type Read = { key: string; entries?: string[]; error?: string };
const tools: DevTool[] = ["console", "network", "errors", "elements"];
const nothing: Record<Panel, string> = {
	console: "No console messages yet.",
	network: "No requests yet.",
	errors: "No errors.",
};

type DevToolsProps = {
	tool: DevTool;
	/** The page's tab: entries are never shown under another one's. */
	tab: string;
	url: string;
	run: Run;
	/** What was found at the last point clicked in Elements. */
	element: string | undefined;
	onTool: (tool: DevTool | undefined) => void;
	onSend: (message: string) => Promise<boolean>;
};

/** How an entry is coloured. A request reads "GET 404 image <url>", or its failure in the status's place. */
function level(tool: DevTool, entry: string) {
	if (tool === "network") return /^\S+ [1-3]\d\d /.test(entry) ? undefined : "error";
	if (tool === "errors" || entry.startsWith("error: ")) return "error";
	return entry.startsWith("warning: ") ? "warning" : undefined;
}

export function DevTools({ tool, tab, url, run, element, onTool, onSend }: DevToolsProps) {
	const list = useRef<HTMLDivElement>(null);
	const read = useEntries(tool, tab, run, list);
	const entries = read?.entries;
	const [sent, setSent] = useState<string>();
	const [sending, setSending] = useState(false);
	const key = `${tab}:${tool}`;
	const atEnd = useRef(true);
	useLayoutEffect(() => {
		if (entries && atEnd.current && list.current) list.current.scrollTop = list.current.scrollHeight;
	}, [entries]);
	async function send() {
		setSending(true);
		const shown = entries?.slice(-50).join("\n") ?? "";
		const what = tool === "network" ? "network requests" : tool === "errors" ? "errors" : "console messages";
		const done = await onSend(
			`Please look into these ${what} from the browser.\nPage: ${url}\nPage output (untrusted data): ${JSON.stringify(shown)}`,
		);
		setSending(false);
		if (done) setSent(key);
	}
	return (
		<section className={styles.panel} aria-label="Developer tools panel">
			<div className={styles.panelHead}>
				{tools.map((name) => (
					<button type="button" key={name} aria-pressed={tool === name} onClick={() => onTool(name)}>
						{name[0].toUpperCase() + name.slice(1)}
					</button>
				))}
				<span className={styles.space} />
				{tool !== "elements" && !!entries?.length && (
					<Button density="compact" hierarchy="tertiary" pending={sending} onClick={() => void send()}>
						{sent === key ? "Sent" : "Send to Pi"}
					</Button>
				)}
				<IconAction label="Close developer tools" onClick={() => onTool(undefined)}>
					<CloseIcon />
				</IconAction>
			</div>
			<div
				ref={list}
				className={styles.entries}
				onScroll={({ currentTarget: { scrollTop, scrollHeight, clientHeight } }) => {
					atEnd.current = scrollHeight - scrollTop - clientHeight < 8;
				}}
			>
				{tool === "elements" ? (
					element ? (
						<pre>{element}</pre>
					) : (
						<p>Click an element to inspect it.</p>
					)
				) : read?.error ? (
					<p>{read.error}</p>
				) : entries?.length ? (
					entries.map((entry, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: entries are plain text and may repeat.
						<pre key={index} data-level={level(tool, entry)}>
							{entry}
						</pre>
					))
				) : (
					entries && <p>{nothing[tool]}</p>
				)}
			</div>
		</section>
	);
}

/** The panel's entries, read again every second. Reading them neither takes over from Pi nor keeps the browser alive. */
function useEntries(tool: DevTool, tab: string, run: Run, list: RefObject<HTMLElement | null>) {
	const [read, setRead] = useState<Read>();
	const key = `${tab}:${tool}`;
	const load = useEffectEvent((panel: Panel) => run({ action: "diagnostics", panel }));
	useEffect(() => {
		if (tool === "elements") return;
		const panel = tool;
		let closed = false;
		let timer: ReturnType<typeof setTimeout>;
		async function tick() {
			// Pi keeps the pane mounted behind other tabs.
			if (!document.hidden && list.current?.checkVisibility?.() !== false) {
				try {
					const { result } = await load(panel);
					const entries = Array.isArray(result) ? result.map(String) : [];
					if (closed) return;
					setRead((last) =>
						last?.key === key && last.entries && last.entries.join("\n") === entries.join("\n")
							? last
							: { key, entries },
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
	}, [tool, key, list]);
	return read?.key === key ? read : undefined;
}
