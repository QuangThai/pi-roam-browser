import { Button } from "@earendil-works/elanor-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import ui from "./experience.module.css";
import styles from "./pane.module.css";
import type { Command, StorageArea, StorageItem, StorageView } from "./protocol.ts";
import type { Run } from "./use-browser.ts";

type Props = { tab: string; url: string; run: Run };
type Change = Extract<Command, { action: "storage" }>["change"];
type Editor =
	| { mode: "add" }
	| { mode: "update"; item: StorageItem; value: string }
	| { mode: "delete"; item: StorageItem };
const areas = { local: "Local", session: "Session", cookies: "Cookies" };

export function StoragePanel(props: Props) {
	const [area, setArea] = useState<StorageArea>("local");
	if (!/^https?:/.test(props.url)) return <p>Open a web page to manage site data.</p>;
	return (
		<>
			<div className={styles.filters}>
				{(Object.keys(areas) as StorageArea[]).map((key) => (
					<button
						type="button"
						className={styles.choice}
						key={key}
						aria-pressed={key === area}
						onClick={() => setArea(key)}
					>
						{areas[key]}
					</button>
				))}
			</div>
			<StorageList {...props} area={area} key={area} />
		</>
	);
}
function label(item: StorageItem) {
	return item.key ? JSON.stringify(item.key) : "(empty key)";
}
function ItemInfo({ item }: { item: StorageItem }) {
	const c = item.cookie;
	return (
		<div className={styles.storageInfo}>
			<code>{label(item)}</code>
			{c ? (
				<small>
					{c.domain}
					{c.path} · {c.expires <= 0 ? "Session" : new Date(c.expires * 1000).toLocaleString()}
					{c.secure ? " · Secure" : ""}
					{c.httpOnly ? " · HttpOnly" : ""}
					{c.sameSite ? ` · SameSite=${c.sameSite}` : ""}
					{c.partitioned ? " · Partitioned" : ""}
				</small>
			) : (
				<small>
					{item.length} characters{item.locked ? " · Protected or too large" : ""}
				</small>
			)}
		</div>
	);
}
function StorageList({ tab, url, run, area }: Props & { area: StorageArea }) {
	const origin = new URL(url).origin;
	const [query, search] = useState("");
	const [offset, move] = useState(0);
	const [revision, refresh] = useState(0);
	const [view, show] = useState<StorageView>();
	const [error, fail] = useState("");
	const [editor, edit] = useState<Editor>();
	const [reading, setReading] = useState(false);
	async function request(change?: Change) {
		const { storage } = await run({ action: "storage", tab, url, area, query, offset, change });
		if (!storage) throw new Error("Storage unavailable. Refresh and try again.");
		return storage;
	}
	const load = useEffectEvent(() => request());
	// biome-ignore lint/correctness/useExhaustiveDependencies: Refresh explicitly repeats the same query.
	useEffect(() => {
		let live = true;
		show(undefined);
		fail("");
		const timer = setTimeout(
			() =>
				void load().then(
					(result) => {
						if (!live) return;
						if (!result.items.length && offset) move(0);
						else show(result);
					},
					(reason) => {
						if (live) fail(String(reason));
					},
				),
			query ? 200 : 0,
		);
		return () => {
			live = false;
			clearTimeout(timer);
		};
	}, [offset, query, revision]);
	async function open(item: StorageItem) {
		setReading(true);
		fail("");
		try {
			const { value } = await request({ kind: "read", id: item.id });
			if (value === undefined) throw new Error("Value unavailable.");
			edit({ mode: "update", item, value });
		} catch (reason) {
			fail(String(reason));
		} finally {
			setReading(false);
		}
	}
	return (
		<>
			<div className={`${styles.filters} ${styles.storageFilters}`}>
				<input
					type="search"
					aria-label="Filter site data"
					placeholder={area === "cookies" ? "Name, domain or path" : "Filter keys"}
					maxLength={256}
					value={query}
					disabled={reading}
					onChange={(e) => {
						move(0);
						search(e.target.value);
					}}
				/>
				<Button hierarchy="tertiary" density="compact" disabled={reading} onClick={() => refresh((r) => r + 1)}>
					Refresh
				</Button>
				{area !== "cookies" && (
					<Button
						hierarchy="secondary"
						density="compact"
						disabled={!view || reading}
						onClick={() => edit({ mode: "add" })}
					>
						Add key
					</Button>
				)}
			</div>
			<div className={styles.entries}>
				{error ? (
					<p role="alert">{error}</p>
				) : !view ? (
					<p>Reading site data…</p>
				) : !view.items.length ? (
					<p>{query ? "No matching items." : "No items for this page."}</p>
				) : null}
				{view?.items.map((item) => (
					<div key={item.id} className={styles.storageRow}>
						<ItemInfo item={item} />
						{!item.cookie && !item.locked && (
							<Button density="compact" hierarchy="tertiary" disabled={reading} onClick={() => void open(item)}>
								Edit
							</Button>
						)}
						{!item.cookie?.partitioned && (
							<Button
								density="compact"
								hierarchy="tertiary"
								disabled={reading}
								onClick={() => edit({ mode: "delete", item })}
							>
								Delete
							</Button>
						)}
					</div>
				))}
			</div>
			<div className={`${styles.devActions} ${styles.storageActions}`}>
				<small className={styles.storageOrigin}>
					{origin} · {view ? view.total : "…"} {view?.total === 1 ? "item" : "items"}
				</small>
				{offset > 0 && (
					<Button density="compact" hierarchy="tertiary" disabled={reading} onClick={() => move(offset - 50)}>
						Previous
					</Button>
				)}
				{view && view.total > offset + 50 && (
					<Button density="compact" hierarchy="tertiary" disabled={reading} onClick={() => move(offset + 50)}>
						Next
					</Button>
				)}
			</div>
			{editor && (
				<StorageDialog
					editor={editor}
					area={area}
					origin={origin}
					close={() => edit(undefined)}
					save={async (change) => {
						const result = await request(change);
						fail("");
						if (editor.mode === "add" && (query || offset)) {
							search("");
							move(0);
						} else if (!result.items.length && offset) move(offset - 50);
						else show(result);
						edit(undefined);
					}}
				/>
			)}
		</>
	);
}

function StorageDialog({
	editor,
	origin,
	area,
	save,
	close,
}: {
	editor: Editor;
	origin: string;
	area: StorageArea;
	save: (change: Change) => Promise<void>;
	close: () => void;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	const [key, setKey] = useState(editor.mode === "add" ? "" : editor.item.key);
	const [value, setValue] = useState(editor.mode === "update" ? editor.value : "");
	const [busy, setBusy] = useState(false);
	const [error, fail] = useState("");
	useEffect(() => {
		const dialog = ref.current!;
		dialog.showModal();
		return () => dialog.close();
	}, []);
	const removing = editor.mode === "delete";
	const title = removing ? "Delete item" : editor.mode === "add" ? "Add key" : "Edit value";
	async function submit() {
		setBusy(true);
		try {
			await save(
				editor.mode === "add"
					? { kind: "add", key, value }
					: editor.mode === "delete"
						? { kind: "delete", id: editor.item.id }
						: { kind: "update", id: editor.item.id, value },
			);
		} catch (reason) {
			fail(String(reason));
			setBusy(false);
		}
	}
	return (
		<dialog
			ref={ref}
			className={ui.dialog}
			aria-label={title}
			onCancel={(e) => {
				e.preventDefault();
				if (!busy) close();
			}}
		>
			<header>
				<strong>{title}</strong>
			</header>
			<div className={ui.content}>
				<p>
					{areas[area]} · {origin}
				</p>
				{editor.mode !== "add" ? (
					<ItemInfo item={editor.item} />
				) : (
					<label>
						Key
						<input
							className={styles.storageKey}
							value={key}
							maxLength={1024}
							autoComplete="off"
							disabled={busy}
							onChange={(e) => setKey(e.target.value)}
						/>
					</label>
				)}
				{!removing && (
					<label>
						Value
						<textarea
							value={value}
							spellCheck={false}
							maxLength={16384}
							disabled={busy}
							onChange={(e) => setValue(e.target.value)}
						/>
					</label>
				)}
				<p>
					{area === "session"
						? "This change affects this tab."
						: "This change can affect other tabs and conversations in this project."}{" "}
					{removing ? "Deletion cannot be undone and may sign you out." : "The site can read saved values."}
				</p>
				{error && <p role="alert">{error}</p>}
			</div>
			<footer>
				<Button hierarchy="secondary" disabled={busy} onClick={close}>
					Cancel
				</Button>
				<Button
					hierarchy="primary"
					disabled={
						busy || (editor.mode === "add" && !key) || (editor.mode === "update" && value === editor.value)
					}
					onClick={() => void submit()}
				>
					{removing ? "Confirm deletion" : "Save"}
				</Button>
			</footer>
		</dialog>
	);
}
