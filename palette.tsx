import {
	AutoAwesomeIcon,
	BuildIcon,
	CloseIcon,
	HistoryIcon,
	PublicIcon,
	SearchIcon,
	useCommandKeys,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { externalUrl } from "./address.ts";
import { goals } from "./agent-panel.tsx";
import { IconAction } from "./controls.tsx";
import type { ToolbarProps } from "./navigation.tsx";
import s from "./palette.module.css";
import type { Library, Workspace } from "./protocol.ts";
import { shortcuts } from "./shortcuts.ts";
import { tabActions } from "./tab-actions.ts";

type Mode = "all" | "tabs";
type Props = ToolbarProps & { mode?: Mode; show: (mode?: Mode) => void; onAddress: () => void };
type Item = {
	id: string;
	label: string;
	group: string;
	hint?: string | null;
	keywords?: string[];
	execute: () => void;
	command?: boolean;
};
function fold(value: string) {
	return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");
}
export function score(value: string, query: string) {
	if (!query) return 0;
	const text = fold(value),
		q = fold(query.trim());
	if (text === q) return 100;
	if (text.startsWith(q)) return 90;
	if (text.includes(q)) return 75;
	if (
		text
			.split(/[^\p{L}\p{N}]+/u)
			.map((word) => word[0])
			.join("")
			.startsWith(q)
	)
		return 65;
	let i = -1,
		gaps = 0;
	for (const char of q) {
		const next = text.indexOf(char, i + 1);
		if (next < 0) return -1;
		if (i >= 0) gaps += next - i - 1;
		i = next;
	}
	return Math.max(1, 50 - gaps);
}
export function Palette(p: Props) {
	const { mode, show, state, act } = p;
	const [recent, remember] = useState<string[]>([]);
	const [usage, record] = useState<string[]>([]);
	const active = state.active;
	useEffect(() => {
		if (active) remember((old) => [active, ...old.filter((id) => id !== active)].slice(0, 100));
	}, [active]);
	const keys = {
		back: useCommandKeys(shortcuts.back),
		forward: useCommandKeys(shortcuts.forward),
		reload: useCommandKeys(shortcuts.reload),
		hardReload: useCommandKeys(shortcuts.hardReload),
		newTab: useCommandKeys(shortcuts.newTab),
		closeTab: useCommandKeys(shortcuts.closeTab),
		reopenTab: useCommandKeys(shortcuts.reopenTab),
		address: useCommandKeys(shortcuts.address),
		switcher: useCommandKeys(shortcuts.switcher),
	};
	if (!mode) return null;
	const items: Item[] = [];
	const tabs = state.tabs
		.filter((t) => t.id !== active)
		.sort((a, b) => (recent.indexOf(a.id) + 1 || 101) - (recent.indexOf(b.id) + 1 || 101));
	for (const t of tabs)
		items.push({
			group: "Tabs",
			id: t.id,
			label: t.title || t.url || "New tab",
			hint: t.group ? t.group.name : (t.failed ?? t.url),
			keywords: [t.failed ?? t.url, t.group?.name ?? ""],
			execute: () => act({ action: "switch", tab: t.id }),
		});
	if (mode === "all") {
		const commands: Item[] = [];
		function add(label: string, execute?: () => void, hint?: string | null, group = "Commands") {
			if (execute) commands.push({ id: label, label, execute, hint, group, command: true });
		}
		const tab = state.tabs.find((t) => t.id === active);
		add("New tab", p.onNewTab, keys.newTab);
		add("Switch tabs", () => show("tabs"), keys.switcher);
		add(p.split ? "Exit split view" : "Split view", p.onSplit);
		add("Reopen closed tab", p.reopen, keys.reopenTab);
		add("Focus address", p.onAddress, keys.address);
		add("Toggle fullscreen", p.onFullscreen);
		for (const section of ["Bookmarks", "History", "Workspaces", "Devices", "Settings"] as const)
			add(section, () => p.onLibrary(section));
		if (tab) {
			add("New tab group", () => p.onGroup(tab.id, true));
			if (tab.group) add("Edit tab group", () => p.onGroup(tab.id));
			const index = state.tabs.indexOf(tab);
			const { duplicate, closeGroup } = tabActions(state, act, index);
			add("Duplicate tab", duplicate);
			if (state.tabs.some((other) => other !== tab && !other.pinned))
				add("Close other tabs", () => closeGroup(false));
			if (state.tabs.slice(index + 1).some((other) => !other.pinned))
				add("Close tabs to the right", () => closeGroup(true));
			const external = externalUrl(p.url, location.hostname);
			if (external) add("Open in new browser tab", () => window.open(external, "_blank", "noopener,noreferrer"));
			add("Developer tools", p.onDeveloperTools);
			add("Back", () => act({ action: "back" }), keys.back);
			add("Forward", () => act({ action: "forward" }), keys.forward);
			add("Reload", () => act({ action: "reload" }), keys.reload);
			add("Hard reload", () => act({ action: "reload", hard: true }), keys.hardReload);
			add(tab.pinned ? "Unpin tab" : "Pin tab", () => act({ action: "pin", tab: active, pinned: !tab.pinned }));
			add("Close tab", () => act({ action: "close", tab: active }), keys.closeTab);
			add(p.annotating ? "Stop annotating" : "Annotate", p.onAnnotate);
			add("Comment on page", p.onCommentPage);
			add("Upload or download files", p.onFiles);
			add("Take screenshot", p.onCapture);
			add("Responsive preview", p.onResponsive);
			add("Accessibility audit", p.onAudit);
			add("Verify changes", p.onVerify);
			add(state.control === "human" ? "Resume Pi" : "Take over", p.onControl);
			for (const [label, tool] of [
				["Inspect element", "elements"],
				["Browser agent", "agent"],
				["Console", "console"],
				["Network", "network"],
				["Errors", "errors"],
				["Storage", "storage"],
				["Performance", "performance"],
				["Recorder", "recorder"],
			] as const)
				add(label, () => p.onTool(tool), null, "Developer tools");
			add("Debug with Pi", () => p.onTool("debug"), null, "Pi");
			for (const [label, task] of [
				["Analyze errors", goals["Trace errors"]],
				["Inspect layout", goals["Check layout"]],
				["Review page", goals["Review page"]],
			] as const)
				add(`${label} with Pi`, () => p.onTool("agent", task), "Draft", "Pi");
		}
		const weight = (id: string) => usage.reduce((n, x, i) => n + (id === x ? 1 / (1 + i) : 0), 0);
		const used = commands
			.filter((c) => usage.includes(c.id))
			.sort((a, b) => weight(b.id) - weight(a.id))
			.slice(0, 5);
		for (const item of used) item.group = "Recent";
		items.unshift(...used, ...commands.filter((c) => !used.includes(c)));
	}
	return (
		<Results
			key={mode}
			{...p}
			mode={mode}
			items={items}
			remember={(id) => record((old) => [id, ...old].slice(0, 30))}
		/>
	);
}
function Results({
	mode,
	show,
	run,
	items,
	remember,
	onLibrary,
	act,
}: Props & { mode: Mode; items: Item[]; remember: (id: string) => void }) {
	const [query, search] = useState("");
	const [selected, select] = useState<string>();
	const [library, setLibrary] = useState<Library>();
	const [spaces, setSpaces] = useState<Workspace[]>([]);
	const [failed, fail] = useState(false);
	const dialog = useRef<HTMLDialogElement>(null);
	const fromPreview = useRef<boolean | null>(null);
	const input = useRef<HTMLInputElement>(null);
	const id = useId();
	useLayoutEffect(() => {
		const node = dialog.current;
		fromPreview.current ??= document.activeElement?.getAttribute("role") === "application";
		node?.showModal();
		input.current?.focus();
		return () => node?.close();
	}, []);
	useEffect(() => {
		if (mode === "tabs") return;
		let live = true;
		const error = () => {
			if (live) fail(true);
		};
		run({ action: "library" }).then((r) => {
			if (live) setLibrary(r.library);
		}, error);
		run({ action: "workspaces" }).then((r) => {
			if (live) setSpaces(r.workspaces ?? []);
		}, error);
		return () => {
			live = false;
		};
	}, [mode, run]);
	const rows = [...items];
	for (const w of spaces)
		rows.push({
			group: "Workspaces",
			id: w.id,
			label: w.name,
			hint: `${w.tabs.length} ${w.tabs.length === 1 ? "tab" : "tabs"}`,
			keywords: w.tabs.flatMap((tab) => [tab.title, tab.url]),
			execute: () => onLibrary("Workspaces", w),
		});
	for (const b of library?.bookmarks ?? [])
		rows.push({
			group: "Bookmarks",
			id: b.url,
			label: b.title || b.url,
			hint: b.url,
			execute: () => act({ action: "new", url: b.url }),
		});
	for (const h of library?.history ?? [])
		rows.push({ group: "History", id: h.url, label: h.url, execute: () => act({ action: "new", url: h.url }) });
	const needle = query.trim();
	function rank(item: Item) {
		if (!needle) return 0;
		let best = score(item.label, needle);
		if (item.command) return best;
		const fields = item.keywords ?? (item.hint ? [item.hint] : []);
		for (const field of fields) {
			const match = score(field, needle);
			if (match >= 0) best = Math.max(best, match - 20, 0);
		}
		return best;
	}
	const ranked = rows
		.map((item) => ({ item, rank: rank(item) }))
		.filter((x) => x.rank >= 0)
		.sort((a, b) => b.rank - a.rank);
	const groups = new Map<string, Item[]>();
	for (const { item } of ranked) {
		const group = groups.get(item.group) ?? [];
		group.push(item);
		groups.set(item.group, group);
	}
	const visible = Array.from(groups.values()).flat();
	const key = (item: Item) => `${item.group}:${item.id}`;
	const index = Math.max(
		0,
		visible.findIndex((x) => key(x) === selected),
	);
	const current = visible[index];
	const option = `${id}-${index}`;
	useLayoutEffect(() => {
		document.getElementById(option)?.scrollIntoView?.({ block: "nearest" });
	}, [option]);
	function dismiss() {
		const pane = dialog.current?.closest("[data-browser-pane]");
		dialog.current?.close();
		// Resize can replace the preview while the modal is open.
		if (fromPreview.current) pane?.querySelector<HTMLElement>('[role="application"]')?.focus({ preventScroll: true });
		show();
	}
	function choose(item: Item) {
		dialog.current?.close();
		show();
		if (item.command) remember(item.id);
		item.execute();
	}
	const title = mode === "tabs" ? "Switch tabs" : "Command palette";
	return (
		<dialog className={s.palette} ref={dialog} aria-label={title} onCancel={dismiss}>
			<div className={s.head}>
				<SearchIcon aria-hidden />
				<input
					ref={input}
					role="combobox"
					aria-label={title}
					placeholder={mode === "tabs" ? "Find an open tab" : "Search browser"}
					autoComplete="off"
					spellCheck={false}
					aria-expanded={!!current}
					aria-controls={current ? id : undefined}
					aria-activedescendant={current ? option : undefined}
					onChange={(e) => {
						search(e.target.value);
						select(undefined);
					}}
					onKeyDown={(e) => {
						if (e.nativeEvent.isComposing) return;
						if (e.key === "Escape") {
							e.preventDefault();
							dismiss();
							return;
						}
						if (!current) return;
						if (e.key === "Enter") {
							e.preventDefault();
							choose(current);
							return;
						}
						if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
						e.preventDefault();
						select(key(visible[(index + (e.key === "ArrowUp" ? -1 : 1) + visible.length) % visible.length]));
					}}
				/>
				<IconAction label="Close palette" onClick={dismiss}>
					<CloseIcon />
				</IconAction>
			</div>
			{current ? (
				<div className={s.results} id={id} role="listbox" aria-label="Results">
					{visible.map((item, i) => {
						const Icon =
							item.group === "Pi"
								? AutoAwesomeIcon
								: item.group === "History" || item.group === "Recent"
									? HistoryIcon
									: item.command
										? BuildIcon
										: PublicIcon;
						return (
							<div
								key={key(item)}
								role="option"
								tabIndex={-1}
								id={`${id}-${i}`}
								aria-selected={index === i}
								onMouseDown={(e) => e.preventDefault()}
								onClick={() => choose(item)}
								onKeyDown={(e) => {
									if (e.key === "Enter") choose(item);
								}}
							>
								{visible[i - 1]?.group !== item.group && <small>{item.group}</small>}
								<div className={s.row}>
									<Icon aria-hidden />
									<span>{item.label}</span>
									{item.hint && item.hint !== item.label && <kbd>{item.hint}</kbd>}
								</div>
							</div>
						);
					})}
				</div>
			) : (
				<div className={s.results}>
					<p>
						<output>
							{mode === "tabs" && !query ? "No other open tabs." : "No matches. Try a shorter search."}
						</output>
					</p>
				</div>
			)}
			<footer>
				{failed
					? "Some saved items are unavailable."
					: current
						? "↑ ↓ Navigate　 Enter Open　 Esc Close"
						: "Esc Close"}
			</footer>
		</dialog>
	);
}
