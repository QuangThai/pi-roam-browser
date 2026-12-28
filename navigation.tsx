import {
	AddIcon,
	ChevronLeftIcon,
	ChevronRightIcon,
	CloseSmallIcon,
	CodeIcon,
	ContextMenu,
	DrawIcon,
	HistoryIcon,
	ImageIcon,
	Menu,
	MoreHorizIcon,
	OpenInFullIcon,
	OpenInNewIcon,
	PublicIcon,
	RefreshIcon,
	SearchIcon,
	SettingsIcon,
	UploadFileIcon,
	useCommand,
	useCommandKeys,
	usePopup,
} from "@earendil-works/pi-roam/v1/web";
import { memo, type RefObject, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { externalUrl, shortUrl, toUrl } from "./address.ts";
import { IconAction, usePopupContainer } from "./controls.tsx";
import type { DevTool } from "./devtools.tsx";
import { Palette } from "./palette.tsx";
import styles from "./pane.module.css";
import type { BrowserState, Library, LocalServer, Workspace } from "./protocol.ts";
import { shortcuts } from "./shortcuts.ts";
import { tabActions } from "./tab-actions.ts";
import gs from "./tab-groups.module.css";
import type { Act, Run } from "./use-browser.ts";

/** Pi's own row of tabs already names the pane, so the pages' tabs only take a row when there is a choice. */
export const Tabs = memo(function Tabs({
	tabs,
	active,
	act,
	onNewTab,
	onGroup,
}: Pick<BrowserState, "tabs" | "active"> & Pick<ToolbarProps, "act" | "onNewTab" | "onGroup">) {
	const state = { tabs, active };
	const keys = useCommandKeys(shortcuts.newTab);
	const strip = useRef<HTMLUListElement>(null);
	const drag = useRef<string | undefined>(undefined);
	const visible = tabs
		.map((tab, index) => ({ tab, index }))
		.filter(({ tab }) => !tab.group?.collapsed || tab.id === active || tab.pinned);
	const order = visible.map(({ tab }) => tab.id).join(",");
	useLayoutEffect(() => {
		if (order && state.active)
			strip.current
				?.querySelector('[data-active="true"]')
				?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
	}, [order, state.active]);
	if (state.tabs.length < 2 && !state.tabs[0]?.pinned && !state.tabs[0]?.group) return null;
	return (
		<ul className={styles.tabs} ref={strip} aria-label="Browser tabs">
			{visible.map(({ tab, index }, visibleIndex) => (
				<PageTab key={tab.id} {...{ state, act, index, visibleIndex, count: visible.length, drag, onGroup }} />
			))}
			<li>
				<IconAction label="New tab" keys={keys} onClick={onNewTab}>
					<AddIcon />
				</IconAction>
			</li>
		</ul>
	);
});

function PageTab({
	state,
	act,
	index,
	visibleIndex,
	count,
	onGroup,
	drag,
}: {
	state: Pick<BrowserState, "tabs" | "active">;
	act: Act;
	index: number;
	visibleIndex: number;
	count: number;
	onGroup: ToolbarProps["onGroup"];
	drag: RefObject<string | undefined>;
}) {
	const popup = usePopup();
	const container = usePopupContainer();
	const tab = state.tabs[index];
	const url = tab.failed ?? tab.url;
	const label = tab.title || shortUrl(url) || "New tab";
	const status = [tab.group?.name, tab.pinned && "Pinned", tab.sleeping && "Sleeping"].filter(Boolean).join(", ");
	const close = () => act({ action: "close", tab: tab.id });
	const { duplicate, closeGroup } = tabActions(state, act, index);
	return (
		<ContextMenu.Root popup={popup}>
			<ContextMenu.Trigger
				render={
					<li
						className={tab.group ? gs.member : undefined}
						data-color={tab.group?.color}
						data-pinned={tab.pinned || undefined}
						data-active={tab.id === state.active}
						draggable
						onDragStart={(e) => {
							drag.current = tab.id;
							e.dataTransfer.effectAllowed = "move";
							e.dataTransfer.setData("application/x-browser-tab", tab.id);
						}}
						onDragEnd={() => {
							drag.current = undefined;
						}}
						onDragOver={(e) => {
							if (drag.current) e.preventDefault();
						}}
						onDrop={(e) => {
							e.preventDefault();
							if (drag.current && drag.current !== tab.id)
								act({ action: "moveTab", tab: drag.current, target: tab.id });
							drag.current = undefined;
						}}
						onMouseDownCapture={(e) => {
							if (e.button === 1) {
								e.preventDefault();
								close();
							}
						}}
					/>
				}
			>
				<button
					type="button"
					title={status ? `${status}: ${url}` : url}
					aria-description={status || undefined}
					aria-current={tab.id === state.active}
					onKeyDown={(e) => {
						if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;

						let next: number;
						switch (e.key) {
							case "ArrowLeft":
								next = (visibleIndex + count - 1) % count;
								break;
							case "ArrowRight":
								next = (visibleIndex + 1) % count;
								break;
							case "Home":
								next = 0;
								break;
							case "End":
								next = count - 1;
								break;
							default:
								return;
						}
						e.preventDefault();
						e.currentTarget
							.closest("ul")
							?.querySelectorAll<HTMLButtonElement>("button[aria-current]")
							[next]?.focus();
					}}
					onClick={() => act({ action: "switch", tab: tab.id })}
				>
					{tab.sleeping ? (
						<svg
							viewBox="0 0 16 16"
							aria-hidden="true"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.4"
							strokeLinejoin="round"
						>
							<path d="M14 9.5A6.3 6.3 0 0 1 6.5 2 6.2 6.2 0 1 0 14 9.5Z" />
						</svg>
					) : tab.icon ? (
						<img src={tab.icon} draggable={false} width="14" height="14" alt="" />
					) : (
						<PublicIcon aria-hidden />
					)}
					<span>{label}</span>
				</button>
				<IconAction label={`Close ${tab.title || "tab"}`} onClick={close}>
					<CloseSmallIcon />
				</IconAction>
			</ContextMenu.Trigger>
			<ContextMenu.Portal container={container}>
				<ContextMenu.Positioner>
					<ContextMenu.Popup>
						<ContextMenu.Item onClick={() => onGroup(tab.id)}>
							{tab.group ? "Edit tab group" : "New tab group"}
						</ContextMenu.Item>
						<ContextMenu.Item onClick={duplicate}>Duplicate tab</ContextMenu.Item>
						<ContextMenu.Item onClick={() => act({ action: "pin", tab: tab.id, pinned: !tab.pinned })}>
							{tab.pinned ? "Unpin tab" : "Pin tab"}
						</ContextMenu.Item>
						<ContextMenu.Separator />
						<ContextMenu.Item onClick={close}>Close tab</ContextMenu.Item>
						<ContextMenu.Item onClick={() => closeGroup(false)}>Close other tabs</ContextMenu.Item>
						<ContextMenu.Item disabled={index === state.tabs.length - 1} onClick={() => closeGroup(true)}>
							Close tabs to the right
						</ContextMenu.Item>
					</ContextMenu.Popup>
				</ContextMenu.Positioner>
			</ContextMenu.Portal>
		</ContextMenu.Root>
	);
}

export type ToolbarProps = {
	run: Run;
	reopen?: () => void;
	state: BrowserState;
	/** The active page's address, none without a page. */
	url: string | undefined;
	act: Act;
	onVisit: (url: string, done: () => void) => void;
	onNewTab: () => void;
	/** Whether the next tab to show starts in its address. */
	typeNext: RefObject<boolean>;
	annotating: boolean;
	comments: number;
	onAnnotate: () => void;
	onLibrary: (section: import("./library-dialog.tsx").Section, workspace?: Workspace) => void;
	onTool: (tool: DevTool, task?: string) => void;
	onControl: () => void;
	onResponsive?: () => void;
	onAudit?: () => void;
	onVerify?: () => void;
	onCapture?: () => void;
	onCommentPage: () => void;
	onFiles: () => void;
	onDeveloperTools: () => void;
	onGroup: (tab: string, create?: boolean) => void;
	split: boolean;
	onSplit?: () => void;
	onFullscreen: (() => void) | undefined;
};

export function Toolbar(props: ToolbarProps) {
	const { run, reopen, state, url, act, onVisit, onNewTab, typeNext, annotating, comments, onAnnotate, ...menu } =
		props;
	const address = useRef<HTMLInputElement>(null);
	const [mode, show] = useState<"all" | "tabs">();
	useCommand(shortcuts.palette, () => show("all"));
	useCommand(shortcuts.switcher, () => show("tabs"));
	const tab = state.tabs.find((t) => t.id === state.active);
	const [recent, setRecent] = useState<string[]>([]);
	useEffect(() => {
		if (state.settings || !url || !/^https?:/i.test(url) || !URL.canParse(url)) return;
		const parsed = new URL(url);
		const clean = parsed.origin + parsed.pathname;
		setRecent((list) => [clean, ...list.filter((x) => x !== clean)].slice(0, 20));
	}, [url, state.settings]);
	useCommand(shortcuts.reopenTab, reopen);
	const steps = [
		["Back", "back", ChevronLeftIcon, useCommandKeys(shortcuts.back)],
		["Forward", "forward", ChevronRightIcon, useCommandKeys(shortcuts.forward)],
		["Reload", "reload", RefreshIcon, useCommandKeys(shortcuts.reload)],
	] as const;
	const newTabKeys = useCommandKeys(shortcuts.newTab);
	const hardReload = tab && (() => act({ action: "reload", hard: true }));
	useCommand(shortcuts.back, tab && (() => act({ action: "back" })));
	useCommand(shortcuts.forward, tab && (() => act({ action: "forward" })));
	useCommand(shortcuts.reload, tab && (() => act({ action: "reload" })));
	useCommand(shortcuts.hardReload, hardReload);
	useCommand(shortcuts.newTab, onNewTab);
	useCommand(shortcuts.closeTab, tab && (() => act({ action: "close", tab: tab.id })));
	return (
		<div className={styles.toolbar}>
			{steps.map(([label, action, Icon, keys]) => (
				<IconAction key={action} label={label} keys={keys} disabled={!tab} onClick={() => act({ action })}>
					<Icon />
				</IconAction>
			))}
			<Address
				input={address}
				state={state}
				run={run}
				recent={recent}
				key={state.active}
				url={url}
				act={act}
				onVisit={onVisit}
				typeNext={typeNext}
			/>
			<IconAction
				label={comments ? `Annotate (${comments})` : "Annotate"}
				aria-pressed={annotating}
				disabled={!tab}
				onClick={onAnnotate}
			>
				<DrawIcon />
			</IconAction>
			{state.tabs.length < 2 && !tab?.pinned && (
				<IconAction label="New tab" keys={newTabKeys} onClick={onNewTab}>
					<AddIcon />
				</IconAction>
			)}
			<Palette
				onAddress={() => {
					address.current?.focus();
					address.current?.select();
				}}
				{...props}
				mode={mode}
				show={show}
			/>
			<More
				state={state}
				onPalette={() => show("all")}
				pin={tab ? () => act({ action: "pin", tab: tab.id, pinned: !tab.pinned }) : undefined}
				pinned={tab?.pinned}
				reopen={reopen}
				url={url}
				onHardReload={hardReload}
				{...menu}
			/>
		</div>
	);
}

function Address({
	input,
	state,
	run,
	recent,
	url,
	act,
	onVisit,
	typeNext,
}: Pick<ToolbarProps, "state" | "run" | "url" | "act" | "onVisit" | "typeNext"> & {
	recent: string[];
	input: RefObject<HTMLInputElement | null>;
}) {
	const [focused, setFocused] = useState(false);
	const fromPreview = useRef(false);
	const [draft, setDraft] = useState<string>();
	const current = url === undefined || url === "about:blank" ? "" : url;
	const [servers, setServers] = useState<LocalServer[]>([]);
	const [selected, select] = useState("");
	const id = useId();
	const [library, setLibrary] = useState<Library>();
	const read = useEffectEvent(() => run({ action: "library" }));
	const enabled = !!state.settings;
	useEffect(() => {
		if (!enabled || !focused) return;
		let live = true;
		void read()
			.then((r) => {
				if (live) setLibrary(r.library);
			})
			.catch(() => {});
		return () => {
			live = false;
		};
	}, [focused, enabled]);
	const scan = useEffectEvent(() => run({ action: "servers" }));
	useEffect(() => {
		if (!focused) return;
		let live = true;
		const timer = setTimeout(
			() =>
				void scan()
					.then((reply) => {
						if (live) setServers(reply.servers ?? []);
					})
					.catch(() => {}),
			180,
		);
		return () => {
			live = false;
			clearTimeout(timer);
		};
	}, [focused]);
	const matches: { group: string; url: string; title: string; tab?: string }[] = [];
	if (focused) {
		const query = draft?.trim().toLowerCase() ?? "";
		const seen = new Set<string>();
		function add(group: string, url: string, title: string, tab?: string) {
			if (!/^https?:/i.test(url) || !URL.canParse(url)) return;
			const key = new URL(url).href;
			if (seen.has(key)) return;
			seen.add(key);
			if (`${url} ${title}`.toLowerCase().includes(query)) matches.push({ group, url, title, tab });
		}
		for (const tab of state.tabs)
			if (tab.id !== state.active) add("Open tabs", tab.failed ?? tab.url, tab.title, tab.id);
		for (const server of servers) add("Running servers", server.url, server.title);
		for (const mark of library?.bookmarks ?? []) add("Bookmarks", mark.url, mark.title);
		for (const item of library?.history.map((h) => h.url) ?? recent)
			if (item !== current.split(/[?#]/)[0]) add("Recent", item, "");
		matches.splice(10);
	}
	const index = matches.findIndex((m) => m.url === selected);
	function choose(item: (typeof matches)[number]) {
		if (item.tab) act({ action: "switch", tab: item.tab });
		else onVisit(item.url, () => setDraft(undefined));
		input.current?.blur();
	}
	useLayoutEffect(() => {
		if (index >= 0) document.getElementById(id + index)?.scrollIntoView?.({ block: "nearest" });
	}, [id, index]);
	// The whole address takes the short one's place on focus: select it once it is there.
	useLayoutEffect(() => {
		if (focused) input.current?.select();
	}, [focused, input]);
	function type() {
		input.current?.focus();
		input.current?.select();
	}
	useCommand(shortcuts.address, type);
	useLayoutEffect(() => {
		if (!typeNext.current) return;
		typeNext.current = false;
		input.current?.focus();
	}, [typeNext, input]);
	return (
		<form
			className={styles.address}
			onSubmit={(event) => {
				event.preventDefault();
				if (index >= 0) return choose(matches[index]);
				const next = (draft ?? current).trim();
				if (!next) return;
				onVisit(toUrl(next), () => setDraft(undefined));
				input.current?.blur();
			}}
		>
			<input
				ref={input}
				aria-label="Address"
				role="combobox"
				aria-expanded={matches.length > 0}
				aria-autocomplete="list"
				aria-controls={matches.length ? id : undefined}
				aria-activedescendant={index >= 0 ? id + index : undefined}
				placeholder="Enter a URL"
				autoComplete="off"
				spellCheck={false}
				inputMode="url"
				title={focused ? undefined : current}
				value={focused ? (draft ?? current) : shortUrl(current)}
				onMouseDown={(event) => {
					if (focused) return;
					event.preventDefault();
					event.currentTarget.focus();
				}}
				onFocus={(event) => {
					const source = event.relatedTarget;
					fromPreview.current =
						source instanceof HTMLElement &&
						source.matches('[role="application"]') &&
						!!event.currentTarget.closest("[data-browser-pane]")?.contains(source);
					setFocused(true);
				}}
				onBlur={() => {
					setFocused(false);
					select("");
					setServers([]);
					setLibrary(undefined);
					if (!draft?.trim()) setDraft(undefined);
				}}
				onChange={(event) => {
					// Reading or copying the address leaves Pi at work. Changing it doesn't.
					if (draft === undefined) act({ action: "takeover" });
					select("");
					setDraft(event.target.value);
				}}
				onKeyDown={(event) => {
					if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
						return;
					if (matches.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
						event.preventDefault();
						const next = event.key === "ArrowDown" ? index + 1 : index < 0 ? -1 : index - 1;
						select(matches[(next + matches.length) % matches.length].url);
						return;
					}
					if (event.key !== "Escape") return;
					event.preventDefault();
					event.stopPropagation();
					setDraft(undefined);
					const pane = event.currentTarget.closest<HTMLElement>("[data-browser-pane]");
					const preview = fromPreview.current
						? pane?.querySelector<HTMLElement>('[role="application"]')
						: undefined;
					(preview ?? pane)?.focus({ preventScroll: true });
				}}
			/>
			{!!matches.length && (
				<div id={id} role="listbox" aria-label="Suggestions" className={styles.suggestions}>
					{matches.map((item, i) => (
						<div key={item.url} role="presentation">
							{matches[i - 1]?.group !== item.group && <small>{item.group}</small>}
							<button
								type="button"
								role="option"
								tabIndex={-1}
								aria-selected={i === index}
								id={id + i}
								title={item.url}
								onMouseDown={(e) => e.preventDefault()}
								onClick={() => choose(item)}
							>
								<span>{shortUrl(item.url)}</span>
								{item.title && <span>{item.title}</span>}
							</button>
						</div>
					))}
				</div>
			)}
		</form>
	);
}

function More({
	onGroup,
	state,
	split,
	onSplit,
	onPalette,
	onAudit,
	onVerify,
	onResponsive,
	onLibrary,
	pin,
	pinned,
	onCapture,
	reopen,
	url,
	onHardReload,
	onCommentPage,
	onFiles,
	onDeveloperTools,
	onFullscreen,
}: Pick<
	ToolbarProps,
	| "onGroup"
	| "state"
	| "split"
	| "onSplit"
	| "onAudit"
	| "onVerify"
	| "onResponsive"
	| "onLibrary"
	| "reopen"
	| "onCapture"
	| "url"
	| "onCommentPage"
	| "onFiles"
	| "onDeveloperTools"
	| "onFullscreen"
> & {
	onPalette: () => void;
	pin?: () => void;
	pinned?: boolean;
	onHardReload: (() => void) | undefined;
}) {
	const paletteKeys = useCommandKeys(shortcuts.palette);
	const reopenKeys = useCommandKeys(shortcuts.reopenTab);
	const hardReloadKeys = useCommandKeys(shortcuts.hardReload);
	const popup = usePopup();
	const container = usePopupContainer();
	const external = externalUrl(url, location.hostname);
	return (
		<Menu.Root popup={popup}>
			<Menu.Trigger
				render={
					<IconAction label="More browser actions">
						<MoreHorizIcon />
					</IconAction>
				}
			/>
			<Menu.Portal container={container}>
				<Menu.Positioner align="end" sideOffset={4}>
					<Menu.Popup>
						<Menu.Item icon={<SearchIcon />} onClick={onPalette}>
							Command palette {paletteKeys && <small className={styles.keys}>{paletteKeys}</small>}
						</Menu.Item>
						<Menu.Item icon={<AddIcon />} disabled={!state.active} onClick={() => onGroup(state.active, true)}>
							New tab group
						</Menu.Item>
						<Menu.Item icon={<OpenInFullIcon />} disabled={!onSplit} onClick={onSplit}>
							{split ? "Exit split view" : onSplit ? "Split view" : "Split view (open another tab)"}
						</Menu.Item>
						<Menu.Item icon={<HistoryIcon />} onClick={() => onLibrary("Bookmarks")}>
							Bookmarks and history
						</Menu.Item>
						<Menu.Item icon={<OpenInNewIcon />} onClick={() => onLibrary("Workspaces")}>
							Workspaces
						</Menu.Item>
						{pin && (
							<Menu.Item icon={<PublicIcon />} onClick={pin}>
								{pinned ? "Unpin tab" : "Pin tab"}
							</Menu.Item>
						)}
						<Menu.Item icon={<RefreshIcon />} disabled={!onHardReload} onClick={onHardReload}>
							Hard reload {hardReloadKeys && <small className={styles.keys}>{hardReloadKeys}</small>}
						</Menu.Item>
						{reopen && (
							<Menu.Item icon={<AddIcon />} onClick={reopen}>
								Reopen closed tab <small className={styles.keys}>{reopenKeys}</small>
							</Menu.Item>
						)}
						<Menu.Item
							icon={<OpenInNewIcon />}
							disabled={!external}
							onClick={() => window.open(external, "_blank", "noopener,noreferrer")}
						>
							Open in your browser
						</Menu.Item>
						{onFullscreen && (
							<Menu.Item icon={<OpenInFullIcon />} onClick={onFullscreen}>
								Full screen
							</Menu.Item>
						)}
						<Menu.Separator />
						<Menu.Item icon={<SearchIcon />} disabled={!onAudit} onClick={onAudit}>
							Accessibility audit
						</Menu.Item>
						<Menu.Item icon={<ImageIcon />} disabled={!onVerify} onClick={onVerify}>
							Verify changes
						</Menu.Item>
						<Menu.Item icon={<PublicIcon />} disabled={!onResponsive} onClick={onResponsive}>
							Responsive preview
						</Menu.Item>
						<Menu.Item icon={<ImageIcon />} disabled={!onCapture} onClick={onCapture}>
							Take screenshot
						</Menu.Item>
						<Menu.Item icon={<ImageIcon />} disabled={url === undefined} onClick={onCommentPage}>
							Comment on the whole view
						</Menu.Item>
						<Menu.Item icon={<UploadFileIcon />} disabled={url === undefined} onClick={onFiles}>
							File transfer
						</Menu.Item>
						<Menu.Item icon={<CodeIcon />} disabled={url === undefined} onClick={onDeveloperTools}>
							Developer tools
						</Menu.Item>
						<Menu.Item icon={<SettingsIcon />} onClick={() => onLibrary("Settings")}>
							Browser settings
						</Menu.Item>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
