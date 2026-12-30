import { Button, IconButton } from "@earendil-works/elanor-react";
import {
	AutoAwesomeIcon,
	BuildIcon,
	CloseIcon,
	CodeIcon,
	CommandScope,
	DrawIcon,
	SearchIcon,
} from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { readableError } from "./address.ts";
import { AgentOverlay, activityLabel } from "./agent-overlay.tsx";
import { AuditDialog } from "./audit-dialog.tsx";
import { Capture } from "./capture.tsx";
import { Comments, type Note, Pin } from "./comments.tsx";
import { IconAction, PopupContainer } from "./controls.tsx";
import { type DevTool, DevTools } from "./devtools.tsx";
import { Files } from "./files.tsx";
import { LibraryDialog, type Section } from "./library-dialog.tsx";
import { Tabs, Toolbar } from "./navigation.tsx";
import styles from "./pane.module.css";
import type { Annotation, BrowserState, Command, Inspection, Point, Reply, TabGroup, Workspace } from "./protocol.ts";
import { Recorder } from "./recorder-panel.tsx";
import { Responsive } from "./responsive.tsx";
import { bounds, Screen } from "./screen.tsx";
import { SplitView } from "./split.tsx";
import { Empty, Start } from "./start.tsx";
import { GroupBar, GroupEditor } from "./tab-groups.tsx";
import { useTerminalLinks } from "./terminal-links.tsx";
import { type Act, type Run, useBrowser } from "./use-browser.ts";
import { type Baseline, Verify } from "./verification.tsx";
import { Viewport } from "./viewport.tsx";

type BrowserProps = {
	conversation?: string;
	run: Run;
	send: (annotations: Annotation[], message: string, file?: File) => Promise<void>;
};
type Tool = "annotate" | "files" | DevTool;

const words = { human: "You have control", agent: "Pi is browsing", idle: "Ready" };

export function BrowserPane({ run, send, conversation }: BrowserProps) {
	const {
		pane,
		pendingSize,
		reference,
		setReference,
		waitForInput,
		state,
		installation,
		installing,
		install,
		act,
		loading,
		error,
		setError,
		connectionError,
	} = useBrowser(run);
	useTerminalLinks(pane, conversation, !!state, act);
	const [responsive, setResponsive] = useState<string>();
	const [before, setBefore] = useState<{ tab: string; file: File }>();
	useEffect(() => {
		if (before && state && !state.tabs.some((t) => t.id === before.tab)) setBefore(undefined);
	}, [before, state]);
	const [audit, auditing] = useState<{ tab: string; url: string }>();
	const [verifying, setVerifying] = useState<string>();
	const [baseline, setBaseline] = useState<Baseline>();
	useEffect(() => {
		if (baseline && state && !state.tabs.some((t) => t.id === baseline.tab)) setBaseline(undefined);
	}, [baseline, state]);
	const [capture, setCapture] = useState<string>();
	const [tool, setTool] = useState<Tool>();
	const [element, setElement] = useState<{ tab: string; url: string; at: Point; text: string; info?: Inspection }>();
	const [notes, setNotes] = useState<Note[]>([]);
	const [draft, setDraft] = useState<Note>();
	const [message, setMessage] = useState("");
	const [sending, setSending] = useState(false);
	const [editingGroup, editGroup] = useState<{ group?: TabGroup; tab?: string }>();
	const tabs = state?.tabs;
	const onGroup = useCallback(
		(tab: string, create = false) => {
			editGroup({ tab, group: create ? undefined : tabs?.find((t) => t.id === tab)?.group });
		},
		[tabs],
	);
	const [workspace, chooseWorkspace] = useState<Workspace>();
	const [task, setTask] = useState<{ text: string }>();
	const [section, setSection] = useState<Section>();
	const [zoom, setZoom] = useState(1);
	const defaultZoom = state?.settings?.zoom;
	useEffect(() => {
		if (defaultZoom) setZoom(defaultZoom / 100);
	}, [defaultZoom]);
	const [scale, setScale] = useState(1);
	const { fullscreen, toggleFullscreen } = useFullscreen(pane);
	const control = useControl(state);
	const activity = state?.control === "human" ? undefined : state?.activity;
	const status = (activity ? activityLabel(activity) : words[control]) + (state?.agentReadOnly ? " · Read-only" : "");
	useKeptFocus(pane);
	const typeNext = useRef(false);
	const serial = useRef(0);
	const annotating = tool === "annotate";
	const dev = tool === undefined || tool === "annotate" || tool === "files" ? undefined : tool;
	const active = state?.active ?? "";
	useEffect(() => {
		if (responsive && responsive !== active) setResponsive(undefined);
		if (capture && capture !== active) setCapture(undefined);
		if (verifying && verifying !== active) setVerifying(undefined);
	}, [capture, active, responsive, verifying]);
	const tab = state?.tabs.find((t) => t.id === active);
	const candidates = state?.tabs.filter((t) => t.id !== active);
	const alternate = candidates?.find((t) => !t.sleeping) ?? candidates?.[0];
	useEffect(() => {
		if (audit && (audit.tab !== active || audit.url !== tab?.url)) auditing(undefined);
	}, [audit, active, tab?.url]);
	const selected =
		tool === "elements" && tab && element?.tab === tab.id && element.url === tab.url ? element : undefined;
	const [preview, setPreview] = useState<{ id: string; box: Reply["preview"] }>();
	const current = selected?.info;
	const info = preview && preview.id === current?.selection && preview.box ? { ...current, ...preview.box } : current;
	const visible =
		info && state?.scroll
			? {
					...info.region,
					x: info.region.x + info.scroll.x - state.scroll.x,
					y: info.region.y + info.scroll.y - state.scroll.y,
				}
			: info?.region;
	const target =
		selected && visible && info
			? {
					...selected,
					info,
					at: { x: selected.at.x + visible.x - info.region.x, y: selected.at.y + visible.y - info.region.y },
				}
			: selected;
	const [visited, setVisited] = useState<{ tab: string; url: string }>();

	function open(next?: Tool, goal?: string) {
		setTask(goal ? { text: goal } : undefined);
		setTool(next);
		setElement(undefined);
		if (next === "annotate" || next === "files") act({ action: "takeover" });
	}
	function controlBrowser() {
		if (state?.control !== "human") return act({ action: "takeover" });
		act({ action: "resume" }, () => {
			if (tool !== "debug" && tool !== "agent") open();
		});
	}
	const recorder = useRef<((command: Command) => void) | null>(null);
	function interact(command: Command) {
		recorder.current?.(command);
		if (command.action === "annotate" && (draft || sending)) return;
		act(command, (reply) => {
			if (!state) return;
			if (command.action === "inspect")
				setElement({
					tab: state.active,
					url: tab?.url ?? "",
					at: { x: command.x, y: command.y },
					info: reply.inspection,
					text: String(reply.result),
				});
			if (reply.annotation) setDraft({ id: ++serial.current, tab: state.active, annotation: reply.annotation });
		});
	}
	async function deliver(annotations: Annotation[], text: string) {
		try {
			await send(annotations, text);
			return true;
		} catch (reason) {
			setError(String(reason));
			return false;
		}
	}
	async function submit() {
		setSending(true);
		const sent = await deliver(
			notes.map((n) => n.annotation),
			message.trim(),
		);
		setSending(false);
		if (!sent) return;
		setNotes([]);
		setMessage("");
		open();
	}
	/** Asks Pi about one element. Pi pauses while the question is written, and goes on with it if it was at work before. */
	function ask(at: Point, comment = "", expected?: string) {
		if (!state || draft || sending) return;
		const { active: tab, control: before } = state;
		if (!expected) setTool("annotate");
		act({ action: "annotate", ...at, ...(expected ? { expected } : {}) }, ({ annotation }) => {
			if (!annotation) return;
			setTool("annotate");
			const id = ++serial.current;
			setDraft({ id, tab, annotation: { ...annotation, comment }, ask: { resume: before !== "human" } });
		});
	}
	function closeDraft() {
		if (draft?.ask) {
			if (draft.ask.resume) act({ action: "resume" });
			if (!notes.length) setTool(undefined);
		}
		setDraft(undefined);
	}
	async function sendDraft(note: Note) {
		setDraft(note);
		setSending(true);
		try {
			// Before the message, or Pi could reach for the browser while it is still paused.
			if (note.ask?.resume) await run({ action: "resume" });
			await send([note.annotation], "This is about one element of the page in the browser.");
			setDraft(undefined);
			if (!notes.length) setTool(undefined);
		} catch (reason) {
			setError(String(reason));
		} finally {
			setSending(false);
		}
	}
	const pins = draft && !notes.some((n) => n.id === draft.id) ? [...notes, draft] : notes;
	function visit(url: string, done?: () => void) {
		setVisited({ tab: active, url });
		act({ action: tab ? "navigate" : "new", url }, done);
	}
	const newTab = useCallback(() => {
		typeNext.current = true;
		act({ action: "new" });
	}, [act]);
	const start = (
		<Start
			open={visit}
			run={run}
			closed={state?.closed}
			// Listing the tabs opens them. It isn't a step in any page, so it doesn't take over from Pi.
			reopen={() => run({ action: "tabs" }).catch((reason) => setError(String(reason)))}
		/>
	);
	// Keep manually closed addresses only for the lifetime of this conversation view.
	const [closed, setClosed] = useState<string[]>([]);
	const manage = useCallback<Act>(
		(command, done) => {
			if (command.action !== "close") return act(command, done);
			const target = tabs?.find((t) => t.id === command.tab);
			const address = target?.failed ?? target?.url;
			act(command, (reply) => {
				if (address && /^https?:/i.test(address)) setClosed((list) => [address, ...list].slice(0, 10));
				done?.(reply);
			});
		},
		[act, tabs],
	);
	const reopen = closed.length
		? () => {
				act({ action: "new", url: closed[0] });
				setClosed((list) => list.slice(1));
			}
		: undefined;
	// Chromium's own error page has an address of its own: show the one that failed, if it was opened here.
	const failed = tab?.url.startsWith("chrome-error:");
	const url = failed ? (visited?.tab === active ? visited.url : (tab?.failed ?? "")) : tab?.url;
	return (
		<PopupContainer value={fullscreen ? pane.current : null}>
			<CommandScope>
				<div
					className={styles.pane}
					ref={pane}
					tabIndex={-1}
					data-browser-pane=""
					data-fullscreen={fullscreen || undefined}
				>
					{state?.manualLogin ? (
						<div className={styles.empty} aria-live="polite">
							<h3>Manual sign-in (Pi paused)</h3>
							<p>
								Use the {state.manualLogin === "chrome" ? "Google Chrome" : "Chromium"} window on the Pi host.
								Close it to return here, then choose Resume when ready.
							</p>
						</div>
					) : !state && connectionError.includes("Google Chrome is unavailable") ? (
						<Empty
							title="Google Chrome is unavailable"
							text={error || "Check Chrome on the Pi host or return to your Chromium profile."}
						>
							<Button hierarchy="primary" onClick={() => act({ action: "switchEngine", engine: "chromium" })}>
								Use Chromium
							</Button>
						</Empty>
					) : !state ? (
						<Setup
							error={connectionError}
							installation={installation}
							installing={installing}
							install={install}
							failure={error}
						/>
					) : (
						<>
							<GroupBar tabs={state.tabs} run={run} edit={(group) => editGroup({ group })} error={setError} />
							{editingGroup && (
								<GroupEditor
									tabs={state.tabs}
									initial={editingGroup}
									run={run}
									close={() => editGroup(undefined)}
								/>
							)}
							<Tabs onGroup={onGroup} tabs={state.tabs} active={state.active} act={manage} onNewTab={newTab} />
							<Toolbar
								onGroup={onGroup}
								split={!!reference}
								onSplit={
									tab && alternate ? () => setReference(reference ? undefined : alternate.id) : undefined
								}
								onLibrary={(name, item) => {
									chooseWorkspace(item);
									setSection(name);
								}}
								onTool={open}
								onControl={controlBrowser}
								onAudit={
									tab && /^https?:/.test(tab.url) ? () => auditing({ tab: tab.id, url: tab.url }) : undefined
								}
								onVerify={
									state.active && state.frame && /^https?:/.test(tab?.url ?? "")
										? () => setVerifying(state.active)
										: undefined
								}
								onResponsive={state.active && state.frame ? () => setResponsive(state.active) : undefined}
								onCapture={state.active && state.frame ? () => setCapture(state.active) : undefined}
								run={run}
								reopen={reopen}
								state={state}
								url={url}
								act={manage}
								onVisit={visit}
								onNewTab={newTab}
								typeNext={typeNext}
								annotating={annotating}
								comments={notes.length}
								onAnnotate={() => open(annotating ? undefined : "annotate")}
								onCommentPage={() => {
									open("annotate");
									interact({ action: "annotate", x: 0, y: 0, ...state.viewport });
								}}
								onFiles={() => open("files")}
								onDeveloperTools={() => open("console")}
								onFullscreen={document.fullscreenEnabled ? toggleFullscreen : undefined}
							/>
							{error && (
								<div className={styles.error} role="alert">
									<span title={error}>{readableError(error)}</span>
									<IconButton aria-label="Dismiss" onClick={() => setError("")}>
										<CloseIcon />
									</IconButton>
								</div>
							)}
							<SplitView state={state} reference={reference} choose={setReference} act={manage}>
								<div className={styles.view} data-browser-view="" data-control={control}>
									{loading && <div className={styles.loading} role="progressbar" aria-label="Loading page" />}
									{state.frame && state.active ? (
										<Screen
											key={state.active}
											human={state.control === "human"}
											frame={state.frame}
											viewport={state.viewport}
											pendingSize={
												!reference &&
												state.fitPane &&
												!annotating &&
												tool !== "elements" &&
												tool !== "recorder"
													? pendingSize
													: undefined
											}
											zoom={state.fitPane ? zoom : 1}
											onScale={setScale}
											mode={annotating ? "annotate" : tool === "elements" ? "inspect" : undefined}
											action={interact}
											menu={[
												{ label: "Ask Pi about this…", icon: <AutoAwesomeIcon />, pick: (at) => ask(at) },
												{ label: "Fix this…", icon: <BuildIcon />, pick: (at) => ask(at, "Fix this: ") },
												{
													label: "Add a comment",
													icon: <DrawIcon />,
													pick: (at) => {
														open("annotate");
														interact({ action: "annotate", ...at });
													},
												},
												{
													label: "Inspect",
													icon: <SearchIcon />,
													pick: (at) => {
														open("elements");
														interact({ action: "inspect", ...at });
													},
												},
											]}
											blank={
												tab?.url === "about:blank" && control !== "agent" && !annotating ? start : undefined
											}
										>
											{visible && (
												<div
													aria-hidden="true"
													data-inspected=""
													className={styles.highlight}
													style={bounds(visible, state.viewport)}
												/>
											)}
											{activity && !annotating && tool !== "elements" && (
												<AgentOverlay activity={activity} viewport={state.viewport} />
											)}
											{annotating &&
												pins.map((note, i) => (
													<Pin
														key={note.id}
														note={note}
														state={state}
														selected={note.id === draft?.id}
														index={i + 1}
														edit={() => {
															if (!sending && !draft) setDraft(note);
														}}
													/>
												))}
										</Screen>
									) : state.active ? (
										<p className={styles.waiting}>Waiting for page…</p>
									) : (
										start
									)}
								</div>
							</SplitView>
							{tool === "files" && <Files act={act} onClose={() => open()} />}
							{dev && tab && (
								<DevTools
									tabs={state.tabs}
									debugRevision={state.debugRevision}
									recorder={
										<Recorder
											devices={state.devices ?? []}
											url={tab.url}
											onSend={(text) => deliver([], text)}
											tab={tab.id}
											act={act}
											run={run}
											listener={recorder}
											waitForInput={waitForInput}
										/>
									}
									tool={dev}
									task={task}
									human={state.control === "human"}
									tab={tab.id}
									url={tab.url}
									run={run}
									key={`${tab.id}:${dev}:${dev === "performance" || dev === "agent" ? tab.url : state.control === "human"}`}
									element={target}
									onPreview={(id, box) => setPreview({ id, box })}
									onAsk={(at, selector) => ask(at, "", selector)}
									onTool={open}
									onSend={(text) => deliver([], text)}
								/>
							)}
							{annotating && (
								<Comments
									notes={notes}
									draft={draft}
									message={message}
									sending={sending}
									onMessage={setMessage}
									onEdit={(note) => (note ? setDraft(note) : closeDraft())}
									onSave={(saved) => {
										if (saved.ask) return void sendDraft(saved);
										setNotes(pins.map((n) => (n.id === saved.id ? saved : n)));
										setDraft(undefined);
									}}
									onDelete={(note) => setNotes(notes.filter((item) => item !== note))}
									onSend={() => void submit()}
								/>
							)}
							{audit && audit.tab === active && audit.url === tab?.url && (
								<AuditDialog
									{...audit}
									run={run}
									human={state.control === "human"}
									close={() => auditing(undefined)}
									send={(text) => deliver([], text)}
								/>
							)}
							{section && (
								<LibraryDialog
									tabs={state.tabs}
									initial={section}
									workspace={workspace}
									run={run}
									tab={tab}
									close={() => setSection(undefined)}
									visit={(url) => act({ action: "new", url })}
									apply={(size) => act({ action: "resize", ...size })}
								/>
							)}
							{responsive && responsive === active && (
								<Responsive
									tab={active}
									devices={state.devices ?? []}
									run={run}
									close={() => setResponsive(undefined)}
									send={(file, text) => send([], text, file)}
								/>
							)}
							{verifying && verifying === active && (
								<Verify
									tab={active}
									url={tab?.url ?? ""}
									viewport={state.viewport}
									devices={state.devices ?? []}
									baseline={baseline?.tab === active ? baseline : undefined}
									keep={setBaseline}
									run={run}
									send={(file, text) => send([], text, file)}
									close={() => setVerifying(undefined)}
								/>
							)}
							{capture && capture === active && (
								<Capture
									before={before?.tab === active ? before.file : undefined}
									keep={(file) => setBefore(file ? { tab: active, file } : undefined)}
									key={active}
									tab={active}
									run={run}
									send={(file, text) => send([], text, file)}
									close={() => setCapture(undefined)}
								/>
							)}
							<div className={styles.status} data-browser-status="" data-control={control}>
								<output title={control === "human" ? "Pi's browser tools are paused" : status}>
									{control === "human" ? (
										<>
											<span>{status}</span>
											<span>Pi paused</span>
										</>
									) : (
										status
									)}
								</output>
								{control === "human" ? (
									<Button density="compact" hierarchy="primary" onClick={controlBrowser}>
										Resume
									</Button>
								) : (
									<button type="button" className={styles.quiet} onClick={() => act({ action: "takeover" })}>
										Take over
									</button>
								)}
								<span className={styles.space} />
								<Viewport
									manage={() => setSection("Devices")}
									state={state}
									act={act}
									scale={scale}
									zoom={zoom}
									onZoom={setZoom}
								/>
								<IconAction
									label="Developer tools"
									aria-pressed={!!dev}
									disabled={!tab}
									onClick={() => open(dev ? undefined : "console")}
								>
									<CodeIcon />
								</IconAction>
							</div>
						</>
					)}
				</div>
			</CommandScope>
		</PopupContainer>
	);
}

/**
 * Keeps the focus in the pane when the part that had it goes, as the page does when its tab closes. The next key would
 * otherwise be Pi's, and Ctrl+R would reload Pi instead of the page.
 */
function useKeptFocus(pane: RefObject<HTMLDivElement | null>) {
	const inside = useRef(false);
	useEffect(() => {
		function used({ target }: Event) {
			inside.current = target instanceof Node && !!pane.current?.contains(target);
		}
		document.addEventListener("focusin", used, true);
		document.addEventListener("pointerdown", used, true);
		return () => {
			document.removeEventListener("focusin", used, true);
			document.removeEventListener("pointerdown", used, true);
		};
	}, [pane]);
	useLayoutEffect(() => {
		if (inside.current && document.activeElement === document.body) pane.current?.focus({ preventScroll: true });
	});
}

type SetupProps = {
	error: string;
	installation: string | undefined;
	installing: boolean;
	install: () => void;
	failure: string;
};

function Setup({ error, installation, installing, install, failure }: SetupProps) {
	if (error) return <Empty title="Browser isn't available" text={readableError(error)} />;
	if (installation === undefined) return <Empty title="Starting browser…" />;
	const downloading = installation.startsWith("Downloading");
	return (
		<Empty title={downloading ? "Installing Chromium" : "Set up the browser"} text={failure || installation}>
			{!downloading && (
				<Button hierarchy="primary" pending={installing} onClick={install}>
					Install Chromium
				</Button>
			)}
		</Empty>
	);
}

/** Pi has the browser only while one of its calls runs. Between two of them it is still the one browsing. */
function useControl(state: BrowserState | undefined): BrowserState["control"] {
	const control = state?.control ?? "idle";
	const [recent, setRecent] = useState(false);
	useEffect(() => {
		if (control === "agent") setRecent(true);
		else if (control === "human") setRecent(false);
		else {
			const timer = setTimeout(() => setRecent(false), 1500);
			return () => clearTimeout(timer);
		}
	}, [control]);
	return control === "idle" && (recent || state?.activity) ? "agent" : control;
}

function useFullscreen(pane: React.RefObject<HTMLElement | null>) {
	const [fullscreen, setFullscreen] = useState(false);
	useEffect(() => {
		const change = () => setFullscreen(pane.current !== null && document.fullscreenElement === pane.current);
		document.addEventListener("fullscreenchange", change);
		return () => document.removeEventListener("fullscreenchange", change);
	}, [pane]);
	function toggleFullscreen() {
		// The browser can refuse, and has nothing to add to the pane staying as it is.
		void (fullscreen ? document.exitFullscreen() : pane.current?.requestFullscreen())?.catch(() => {});
	}
	return { fullscreen, toggleFullscreen };
}
