import { Button } from "@earendil-works/elanor-react";
import { CloseIcon, DeleteIcon, PublicIcon } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { shortUrl } from "./address.ts";
import { IconAction } from "./controls.tsx";
import styles from "./pane.module.css";
import { browserVersion } from "./plugin.ts";
import type { BrowserState, Command, Library, Preferences, Viewport, Workspace } from "./protocol.ts";
import type { Run } from "./use-browser.ts";
import { presets, zooms } from "./viewport.tsx";
import { Workspaces } from "./workspaces.tsx";

const sections = ["Bookmarks", "History", "Workspaces", "Devices", "Settings"] as const;
export type Section = (typeof sections)[number];
type Props = {
	tabs: BrowserState["tabs"];
	initial: Section;
	workspace?: Workspace;
	run: Run;
	tab: BrowserState["tabs"][number] | undefined;
	close: () => void;
	visit: (url: string) => void;
	apply: (size: Viewport) => void;
};

function dimensions(size?: Viewport) {
	return size ? `${size.width} × ${size.height}` : "";
}
export function LibraryDialog({ initial, workspace, run, tab, tabs, close, visit, apply }: Props) {
	const dialog = useRef<HTMLDialogElement>(null);
	const cancelRestore = useRef<HTMLButtonElement>(null);
	const restoreField = useRef<HTMLInputElement>(null);
	const [section, setSection] = useState(initial);
	const [data, setData] = useState<Library>();
	const [query, search] = useState("");
	const [confirm, setConfirm] = useState(false);
	const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
	const [disabling, requestDisable] = useState<Preferences>();
	const [pending, setPending] = useState(false);
	const [choice, choose] = useState<"chrome" | "chromium">();
	const [login, confirmLogin] = useState(false);
	const engine = data?.settings.engine ?? "chromium";
	const switching = choice && choice !== engine;
	const signInButton = useRef<HTMLButtonElement>(null);
	const engineSelect = useRef<HTMLSelectElement>(null);
	const cancelAction = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		if (login) cancelAction.current?.focus();
	}, [login]);
	function cancelActionRequest() {
		const target = login ? signInButton : engineSelect;
		choose(undefined);
		confirmLogin(false);
		setNotice(undefined);
		requestAnimationFrame(() => target.current?.focus());
	}
	async function handoff() {
		if (pending) return;
		setPending(true);
		setNotice(undefined);
		try {
			await run(switching ? { action: "switchEngine", engine: choice } : { action: "manualLogin", engine });
			dismiss();
		} catch (reason) {
			setNotice({ text: String(reason), error: true });
		} finally {
			setPending(false);
		}
	}
	async function update(command: Command) {
		setPending(true);
		setNotice(undefined);
		try {
			const reply = await run(command);
			if (!reply.library) throw new Error("Browser data unavailable.");
			setData(reply.library);
			if (command.action === "preferences") setNotice({ text: "Settings saved" });
			if (command.action === "device" && !command.remove) setNotice({ text: "Device saved" });
		} catch (reason) {
			setNotice({ text: String(reason), error: true });
		} finally {
			setPending(false);
			setConfirm(false);
		}
	}
	const load = useEffectEvent(() => void update({ action: "library" }));
	useEffect(() => {
		const modal = dialog.current!;
		modal.showModal();
		modal.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
		load();
		return () => modal.close();
	}, []);
	useEffect(() => {
		if (disabling) cancelRestore.current?.focus();
	}, [disabling]);
	function cancelDisable() {
		if (restoreField.current) {
			restoreField.current.checked = true;
			restoreField.current.focus();
		}
		requestDisable(undefined);
	}
	function dismiss() {
		const modal = dialog.current;
		const pane = modal?.closest("[data-browser-pane]");
		modal?.close();
		close();
		// Native dialog dismissal can restore a menu item during its exit
		// animation. Return to the persistent trigger before that item unmounts.
		if (
			document.activeElement === document.body ||
			document.activeElement === pane ||
			document.activeElement?.matches('[role="menuitem"], [role="menu"]') ||
			modal?.contains(document.activeElement)
		)
			pane?.querySelector<HTMLElement>('[aria-label="More browser actions"]')?.focus({ preventScroll: true });
	}
	const url = tab?.failed ?? tab?.url;
	const page = url && /^https?:/i.test(url) && URL.canParse(url) ? new URL(url) : undefined;
	if (page) page.username = page.password = "";
	const bookmarked = data?.bookmarks.some((item) => item.url === page?.href);
	const bookmarks = section === "Bookmarks";
	const results = (bookmarks ? data?.bookmarks : data?.history)?.filter((item) =>
		`${item.url} ${"title" in item ? item.title : ""}`.toLowerCase().includes(query.toLowerCase().trim()),
	);
	const sizes = [
		...(data?.devices ?? []),
		...Object.entries(presets).map(([name, [width, height]]) => ({ name, width, height })),
	];
	const current = dimensions(data?.settings.viewport);
	return (
		<dialog
			ref={dialog}
			aria-label="Browser library"
			className={styles.library}
			onCancel={(e) => {
				e.preventDefault();
				if (login || switching) cancelActionRequest();
				else if (disabling) cancelDisable();
				else if (confirm) setConfirm(false);
				else dismiss();
			}}
		>
			<div className={styles.panelHead}>
				{sections.map((name) => (
					<button
						key={name}
						type="button"
						aria-pressed={section === name}
						onClick={() => {
							setSection(name);
							choose(undefined);
							confirmLogin(false);
							requestDisable(undefined);
							search("");
							setConfirm(false);
							setNotice(undefined);
						}}
					>
						{name}
					</button>
				))}
				<span className={styles.space} />
				<IconAction label="Close browser library" onClick={dismiss}>
					<CloseIcon />
				</IconAction>
			</div>
			<div className={styles.libraryBody} key={section}>
				{section === "Workspaces" && (
					<Workspaces initial={workspace} run={run} tabs={tabs} active={tab?.id} close={close} />
				)}
				{data && (bookmarks || section === "History") && (
					<>
						<div className={styles.librarySearch}>
							<input
								type="search"
								aria-label={`Search ${section}`}
								placeholder={`Search ${section.toLowerCase()}`}
								value={query}
								onChange={(e) => search(e.target.value)}
							/>
							{bookmarks ? (
								<Button
									density="compact"
									hierarchy="secondary"
									disabled={!page || pending}
									onClick={() => {
										if (page)
											void update({
												action: "bookmark",
												url: page.href,
												title: tab?.title.slice(0, 300) ?? "",
												remove: !!bookmarked,
											});
									}}
								>
									{bookmarked ? "Remove bookmark" : "Bookmark page"}
								</Button>
							) : (
								<Button
									density="compact"
									hierarchy="secondary"
									disabled={!data.history.length || pending}
									onClick={() => (confirm ? void update({ action: "forget" }) : setConfirm(true))}
								>
									{confirm ? "Confirm clear" : "Clear history"}
								</Button>
							)}
						</div>
						<small>
							{bookmarks
								? "Saved in this project"
								: confirm
									? "Clear all history for this conversation, including hidden matches?"
									: "Recent pages in this conversation"}
						</small>
						{!results?.length && (
							<p>
								{query
									? "No matching pages."
									: bookmarks
										? "Bookmark the current page to find it here."
										: "No history yet."}
							</p>
						)}
						{results?.map((item) => (
							<div key={item.url} className={styles.libraryRow}>
								<button
									type="button"
									title={item.url}
									onClick={() => {
										visit(item.url);
										close();
									}}
								>
									<PublicIcon aria-hidden />
									<span>
										{("title" in item && item.title) || shortUrl(item.url)}
										<small>
											{"time" in item ? new Date(item.time).toLocaleString() : shortUrl(item.url)}
										</small>
									</span>
								</button>
								<IconAction
									label={`Remove ${shortUrl(item.url)}`}
									disabled={pending}
									onClick={() =>
										void update(
											bookmarks
												? { action: "bookmark", url: item.url, title: "", remove: true }
												: { action: "forget", url: item.url },
										)
									}
								>
									<DeleteIcon />
								</IconAction>
							</div>
						))}
					</>
				)}
				{data && section === "Devices" && (
					<>
						<small>Save a viewport in CSS pixels. Reuse a name to update it.</small>
						<form
							className={styles.deviceForm}
							onSubmit={(e) => {
								e.preventDefault();
								const values = new FormData(e.currentTarget);
								void update({
									action: "device",
									remove: false,
									device: {
										name: String(values.get("name")),
										width: Number(values.get("width")),
										height: Number(values.get("height")),
									},
								});
							}}
						>
							<input aria-label="Device name" name="name" required maxLength={40} placeholder="Device name" />
							<input
								aria-label="Device width"
								name="width"
								required
								type="number"
								min={100}
								max={4096}
								defaultValue={390}
							/>
							×
							<input
								aria-label="Device height"
								name="height"
								required
								type="number"
								min={100}
								max={4096}
								defaultValue={844}
							/>
							<Button type="submit" density="compact" hierarchy="primary" disabled={pending}>
								Save device
							</Button>
						</form>
						{data.devices.map((device) => (
							<div key={device.name} className={styles.libraryRow}>
								<button
									type="button"
									disabled={!tab}
									onClick={() => {
										apply({ width: device.width, height: device.height });
										close();
									}}
								>
									<span>
										{device.name}
										<small>{dimensions(device)}</small>
									</span>
								</button>
								<IconAction
									label={`Delete ${device.name}`}
									disabled={pending}
									onClick={() => void update({ action: "device", device, remove: true })}
								>
									<DeleteIcon />
								</IconAction>
							</div>
						))}
					</>
				)}
				{data && section === "Settings" && (
					<>
						<div className={styles.preferences}>
							<div className={styles.release}>
								<small>Defaults for this project</small>
								<small>Pi Roam Browser v{browserVersion}</small>
							</div>
							<label>
								Browser engine
								<select
									disabled={pending || !!disabling}
									ref={engineSelect}
									value={choice ?? engine}
									onChange={(e) => {
										choose(e.target.value === "chrome" ? "chrome" : "chromium");
										confirmLogin(false);
										setNotice(undefined);
									}}
								>
									<option value="chromium">Chromium</option>
									<option value="chrome">Google Chrome</option>
								</select>
							</label>
							{switching || login ? (
								<div className={styles.restoreWarning}>
									<small aria-live="polite">
										{switching
											? "This browser uses a separate project profile. Sign-ins stay in the original browser."
											: "A blank window will open on the Pi host using the current project profile. Enter the site address there. Close the window when finished."}{" "}
										Tabs will reload and unsaved edits may be lost. Pi stays paused until you resume.
									</small>
									<div>
										<Button
											type="button"
											density="compact"
											hierarchy="secondary"
											disabled={pending}
											ref={cancelAction}
											onClick={cancelActionRequest}
										>
											Cancel
										</Button>
										<Button
											type="button"
											density="compact"
											hierarchy="primary"
											disabled={pending}
											onClick={() => void handoff()}
										>
											{pending ? "Opening..." : switching ? "Switch browser" : "Open sign-in window"}
										</Button>
									</div>
								</div>
							) : (
								<div className={styles.release}>
									<small>Separate project profile</small>
									<Button
										type="button"
										density="compact"
										hierarchy="secondary"
										ref={signInButton}
										disabled={pending || !!disabling}
										onClick={() => {
											confirmLogin(true);
											setNotice(undefined);
										}}
									>
										Sign in manually
									</Button>
								</div>
							)}
						</div>
						<form
							className={`${styles.preferences} ${styles.defaults}`}
							onChange={() => {
								requestDisable(undefined);
								setNotice(undefined);
							}}
							onSubmit={(e) => {
								e.preventDefault();
								if (login || switching || pending) return;
								const values = new FormData(e.currentTarget);
								const size = String(values.get("size"));
								const [width, height] = size.split(" × ").map(Number);
								const settings = {
									zoom: Number(values.get("zoom")),
									restore: values.has("restore"),
									remember: values.has("remember"),
									viewport: size ? { width, height } : undefined,
								};
								if (data.settings.restore && !settings.restore) {
									requestDisable(settings);
									return;
								}
								void update({ action: "preferences", settings });
							}}
						>
							<label>
								New tab size
								<select name="size" defaultValue={current}>
									<option value="">Fit pane</option>
									{current && !sizes.some((s) => dimensions(s) === current) && (
										<option value={current}>{current}</option>
									)}
									{sizes.map((s, i) => (
										<option
											key={`${i < data.devices.length ? "custom" : "preset"}-${s.name}`}
											value={dimensions(s)}
										>
											{s.name} · {dimensions(s)}
										</option>
									))}
								</select>
							</label>
							<label>
								Fit pane zoom
								<select name="zoom" defaultValue={data.settings.zoom}>
									{zooms.map((z) => (
										<option key={z} value={Math.round(z * 100)}>
											{Math.round(z * 100)}%
										</option>
									))}
								</select>
							</label>
							<label>
								<input type="checkbox" name="remember" defaultChecked={data.settings.remember} />
								Remember browsing history
							</label>
							<label>
								<input
									ref={restoreField}
									type="checkbox"
									name="restore"
									defaultChecked={data.settings.restore}
								/>
								Restore open tabs
							</label>
							{disabling ? (
								<div className={styles.restoreWarning}>
									<small role="alert">
										Turning off restore clears saved tabs, pins and groups in every conversation in this
										project. Open tabs and named workspaces stay available.
									</small>
									<div>
										<Button
											type="button"
											hierarchy="secondary"
											density="compact"
											disabled={pending}
											ref={cancelRestore}
											onClick={cancelDisable}
										>
											Cancel
										</Button>
										<Button
											type="button"
											hierarchy="primary"
											density="compact"
											disabled={pending}
											onClick={() => {
												requestDisable(undefined);
												void update({ action: "preferences", settings: disabling });
											}}
										>
											Turn off restore
										</Button>
									</div>
								</div>
							) : (
								<Button
									type="submit"
									disabled={pending || !!switching || login}
									density="compact"
									hierarchy="primary"
								>
									Save settings
								</Button>
							)}
						</form>
					</>
				)}
				{pending && !data && <p>Loading…</p>}
				{notice &&
					(notice.error ? (
						<div className={styles.libraryError} role="alert">
							{notice.text}
						</div>
					) : (
						<output>{notice.text}</output>
					))}
			</div>
		</dialog>
	);
}
