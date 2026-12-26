import { useEffect, useEffectEvent, useState } from "react";
import type { BrowserState, Command, Workspace } from "./protocol.ts";
import { groups } from "./tab-groups.tsx";
import type { Run } from "./use-browser.ts";
import s from "./workspaces.module.css";

type Props = { initial?: Workspace; tabs: BrowserState["tabs"]; active?: string; run: Run; close: () => void };
type Mode = "list" | "save" | "rename" | "delete" | "open";
function clean(value: string, full: boolean) {
	if (!/^https?:\/\//i.test(value) || !URL.canParse(value)) return "";
	const url = new URL(value);
	url.username = url.password = "";
	return full ? url.href : url.origin + url.pathname;
}
export function Workspaces({ initial, tabs, active, run, close }: Props) {
	const [items, list] = useState<Workspace[]>([]);
	const [mode, view] = useState<Mode>(initial ? "open" : "list");
	const [current, select] = useState<Workspace | undefined>(initial);
	const [query, search] = useState("");
	const [name, rename] = useState("");
	const [full, include] = useState(false);
	const [ids, choose] = useState<string[]>([]);
	const [busy, pending] = useState(true);
	const [error, fail] = useState("");
	const [notice, say] = useState("");
	const pages = tabs.filter((t) => clean(t.failed ?? t.url, true));
	const selected = pages.filter((t) => ids.includes(t.id)).map((t) => ({ id: t.id, url: t.failed ?? t.url }));
	const needle = query.trim().toLowerCase();
	const matches = items.filter(
		(w) =>
			w.name.toLowerCase().includes(needle) ||
			w.tabs.some((t) => `${t.title} ${t.url}`.toLowerCase().includes(needle)),
	);
	function open(next: Mode, item?: Workspace) {
		view(next);
		select(item);
		rename(item?.name ?? "");
		include(item?.full ?? false);
		choose(pages.map((t) => t.id));
		fail("");
		say("");
	}
	async function update(command: Command) {
		pending(true);
		fail("");
		try {
			const reply = await run(command);
			if (command.action === "restoreWorkspace") {
				close();
				return;
			}
			if (!reply.workspaces) throw new Error("Workspaces unavailable.");
			list(reply.workspaces);
			if (command.action !== "workspaces") {
				open("list");
				search("");
				say(
					command.action === "deleteWorkspace"
						? "Workspace deleted. Open tabs are unchanged."
						: "Workspace saved.",
				);
			}
		} catch (e) {
			fail(String(e));
		} finally {
			pending(false);
		}
	}
	const load = useEffectEvent(() => void update({ action: "workspaces" }));
	useEffect(() => {
		load();
	}, []);
	const ref = current && { id: current.id, revision: current.revision };
	const saving = mode === "save";
	const title =
		mode === "delete"
			? "Delete workspace"
			: mode === "rename"
				? "Rename workspace"
				: saving
					? current
						? "Update workspace"
						: "Save workspace"
					: current?.name;
	return (
		<section aria-label="Project workspaces" className={s.workspaces}>
			{mode === "list" ? (
				<>
					<div className={s.bar}>
						<input
							type="search"
							aria-label="Search workspaces"
							placeholder="Search workspaces or pages"
							value={query}
							onChange={(e) => search(e.target.value)}
						/>
						<button
							type="button"
							className={s.primary}
							disabled={busy || !pages.length}
							onClick={() => open("save")}
						>
							Save tabs
						</button>
					</div>
					{!pages.length && <div className={s.help}>Open a web page to save tabs.</div>}
					{!matches.length && !error && (
						<div className={s.empty}>
							{busy
								? "Loading workspaces…"
								: items.length
									? "No matching workspaces."
									: "Save a group of tabs to reopen in any conversation in this project."}
						</div>
					)}
					{matches.map((item) => (
						<div className={s.row} key={item.id}>
							<button type="button" className={s.name} onClick={() => open("open", item)}>
								<b>{item.name}</b>
								<span>
									{item.tabs.length} {item.tabs.length === 1 ? "tab" : "tabs"} ·{" "}
									{new Date(item.updated).toLocaleString()}
								</span>
							</button>
							<button type="button" onClick={() => open("open", item)}>
								Review
							</button>
						</div>
					))}
				</>
			) : (
				<>
					<div className={s.bar}>
						<button type="button" disabled={busy} onClick={() => open("list")}>
							← Back
						</button>
						<strong>{title}</strong>
					</div>
					{(saving || mode === "rename") && (
						<label className={s.field}>
							Workspace name
							<input
								value={name}
								maxLength={80}
								placeholder="e.g. Checkout review"
								onChange={(e) => rename(e.target.value)}
							/>
						</label>
					)}
					{saving && (
						<>
							<label className={s.option}>
								<input type="checkbox" checked={full} onChange={(e) => include(e.target.checked)} />
								Keep query strings and fragments
							</label>
							<div className={s.help}>
								Group names, page titles and addresses are shared within this project.{" "}
								{full
									? "Check for tokens and private information."
									: "Query strings and fragments will be removed."}
							</div>
							<div className={s.bar}>
								{groups(pages).map((group) => (
									<button
										type="button"
										key={group.id}
										onClick={() => {
											choose(pages.filter((t) => t.group?.id === group.id).map((t) => t.id));
											if (!name) rename(group.name);
										}}
									>
										Select {group.name}
									</button>
								))}
								<strong>{selected.length} selected · 50 max</strong>
								<button
									type="button"
									onClick={() => choose(selected.length === pages.length ? [] : pages.map((t) => t.id))}
								>
									{selected.length === pages.length ? "Select none" : "Select all"}
								</button>
							</div>
							{pages.map((t) => (
								<label className={s.row} key={t.id}>
									<input
										type="checkbox"
										checked={ids.includes(t.id)}
										onChange={(e) =>
											choose(e.target.checked ? [...ids, t.id] : ids.filter((id) => id !== t.id))
										}
									/>
									<div className={s.name}>
										<b>{t.title || new URL(t.failed ?? t.url).host}</b>
										<span>{clean(t.failed ?? t.url, full)}</span>
									</div>
									<span>
										{[t.group?.name, t.pinned && "Pinned", active === t.id && "Active"]
											.filter(Boolean)
											.join(" · ")}
									</span>
								</label>
							))}
						</>
					)}
					{mode === "open" && current && (
						<>
							<div className={s.help}>
								Open {current.tabs.length} new {current.tabs.length === 1 ? "tab" : "tabs"} alongside your
								existing tabs. Only the selected page loads immediately. Opening pauses Pi.
							</div>
							{Object.entries(current.tabs).map(([index, t]) => (
								<div className={s.row} key={index}>
									<div className={s.name}>
										<b>{t.title || new URL(t.url).host}</b>
										<span>{t.url}</span>
									</div>
									<span>
										{[
											t.pinned && "Pinned",
											t.group?.name,
											t.active && "Active",
											t.viewport ? `${t.viewport.width} × ${t.viewport.height}` : "Fit",
										]
											.filter(Boolean)
											.join(" · ")}
									</span>
								</div>
							))}
						</>
					)}
					{mode === "delete" && (
						<div className={s.help}>Delete “{current?.name}” from this project? Open tabs will stay open.</div>
					)}
					<div className={s.actions}>
						{saving ? (
							<button
								type="button"
								className={s.primary}
								disabled={busy || !name.trim() || !selected.length || selected.length > 50}
								onClick={() => void update({ action: "saveWorkspace", name, selected, full, replace: ref })}
							>
								{current ? "Replace saved tabs" : "Save workspace"}
							</button>
						) : (
							ref &&
							(mode === "rename" ? (
								<button
									type="button"
									className={s.primary}
									disabled={busy || !name.trim()}
									onClick={() => void update({ action: "renameWorkspace", name, ...ref })}
								>
									Save name
								</button>
							) : mode === "delete" ? (
								<button
									type="button"
									disabled={busy}
									onClick={() => void update({ action: "deleteWorkspace", ...ref })}
								>
									Confirm deletion
								</button>
							) : (
								<>
									<button type="button" disabled={busy} onClick={() => open("rename", current)}>
										Rename
									</button>
									<button type="button" disabled={busy || !pages.length} onClick={() => open("save", current)}>
										Update
									</button>
									<button type="button" disabled={busy} onClick={() => open("delete", current)}>
										Delete
									</button>
									<button
										type="button"
										className={s.primary}
										disabled={busy}
										onClick={() => void update({ action: "restoreWorkspace", ...ref })}
									>
										Open workspace
									</button>
								</>
							))
						)}
					</div>
				</>
			)}
			{notice && <output>{notice}</output>}
			{error && <div role="alert">{error}</div>}
		</section>
	);
}
