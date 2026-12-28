import { useLayoutEffect, useRef, useState } from "react";
import ui from "./experience.module.css";
import type { BrowserState, Command, TabGroup } from "./protocol.ts";
import s from "./tab-groups.module.css";
import type { Run } from "./use-browser.ts";
import w from "./workspaces.module.css";

type Tabs = BrowserState["tabs"];
export function groups(tabs: Tabs) {
	const items = new Map<string, TabGroup>();
	for (const { group } of tabs) if (group) items.set(group.id, group);
	return [...items.values()];
}
export function GroupBar({
	tabs,
	edit,
	run,
	error,
}: {
	tabs: Tabs;
	edit: (group: TabGroup) => void;
	run: Run;
	error: (message: string) => void;
}) {
	const items = groups(tabs);
	if (!items.length) return null;
	return (
		<div className={s.strip}>
			{items.map((group) => {
				const count = tabs.filter((t) => t.group?.id === group.id).length;
				return (
					<div key={group.id} className={s.chip} data-color={group.color}>
						<button
							type="button"
							aria-expanded={!group.collapsed}
							aria-label={`${group.collapsed ? "Expand" : "Collapse"} ${group.name} ${count} ${count === 1 ? "tab" : "tabs"}`}
							onClick={() =>
								void run({ action: "collapseGroup", id: group.id, collapsed: !group.collapsed }).catch((e) =>
									error(String(e)),
								)
							}
						>
							<span>{group.name}</span> {count}
							<span aria-hidden="true">{group.collapsed ? "›" : "⌄"}</span>
						</button>
						<button type="button" aria-label={`Edit group ${group.name}`} onClick={() => edit(group)}>
							•••
						</button>
					</div>
				);
			})}
		</div>
	);
}
export function GroupEditor({
	tabs,
	initial,
	run,
	close,
}: {
	tabs: Tabs;
	initial: { group?: TabGroup; tab?: string };
	run: Run;
	close: () => void;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const { group, tab } = initial;
	const [name, rename] = useState(group?.name ?? "");
	const [color, paint] = useState<TabGroup["color"]>(group?.color ?? "blue");
	const [ids, select] = useState(() =>
		tabs.filter((t) => (group ? t.group?.id === group.id : t.id === tab)).map((t) => t.id),
	);
	const [busy, pending] = useState(false);
	const [error, fail] = useState("");
	const selected = tabs.filter((t) => ids.includes(t.id));
	const title = group ? "Edit tab group" : "New tab group";
	useLayoutEffect(() => {
		const node = dialog.current!;
		node.showModal();
		node.querySelector("input")?.focus();
		return () => node.close();
	}, []);
	async function apply(command: Command) {
		pending(true);
		try {
			await run(command);
			close();
		} catch (e) {
			fail(String(e));
			pending(false);
		}
	}
	return (
		<dialog ref={dialog} className={ui.dialog} aria-label={title} onCancel={close}>
			<header>
				<strong>{title}</strong>
				<span>{selected.length} selected</span>
			</header>
			<form
				className={ui.content}
				onSubmit={(e) => {
					e.preventDefault();
					if (!busy && selected.length && name.trim())
						void apply({ action: "editGroup", id: group?.id, name, color, tabs: selected.map((t) => t.id) });
				}}
			>
				<div className={w.workspaces}>
					<label className={w.field}>
						Group name
						<input
							className={s.input}
							required
							maxLength={80}
							value={name}
							onChange={(e) => rename(e.target.value)}
							placeholder="e.g. Checkout review"
						/>
					</label>
					<div className={s.colors}>
						{(["blue", "green", "amber", "purple", "rose"] as const).map((c) => (
							<button
								key={c}
								data-color={c}
								type="button"
								aria-label={c}
								aria-pressed={color === c}
								onClick={() => paint(c)}
							>
								{color === c ? "✓" : ""}
							</button>
						))}
					</div>
					<div className={w.bar}>
						<span>Selected tabs move into this group.</span>
						<button
							type="button"
							onClick={() => select(selected.length === tabs.length ? [] : tabs.map((t) => t.id))}
						>
							{selected.length === tabs.length ? "Select none" : "Select all"}
						</button>
					</div>
					{tabs.map((t) => (
						<label key={t.id} className={w.row}>
							<input
								type="checkbox"
								checked={ids.includes(t.id)}
								onChange={(e) => select(e.target.checked ? [...ids, t.id] : ids.filter((id) => id !== t.id))}
							/>
							<div className={w.name}>
								<b>{t.title || "New tab"}</b>
								<span>{t.failed ?? t.url}</span>
							</div>
							<span>{t.group?.name}</span>
						</label>
					))}
					{error && <div role="alert">{error}</div>}
					<div className={w.actions}>
						{group && (
							<button
								type="button"
								disabled={busy}
								onClick={() => void apply({ action: "ungroup", id: group.id })}
							>
								Ungroup tabs
							</button>
						)}
						<button type="button" onClick={close}>
							Cancel
						</button>
						<button className={w.primary} type="submit" disabled={busy || !name.trim() || !selected.length}>
							{group ? "Save changes" : "Create group"}
						</button>
					</div>
				</div>
			</form>
		</dialog>
	);
}
