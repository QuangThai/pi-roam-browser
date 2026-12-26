import {
	AddIcon,
	ChevronLeftIcon,
	ChevronRightIcon,
	CloseSmallIcon,
	CodeIcon,
	DrawIcon,
	ImageIcon,
	Menu,
	MoreHorizIcon,
	OpenInFullIcon,
	OpenInNewIcon,
	RefreshIcon,
	UploadFileIcon,
	usePopup,
} from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useRef, useState } from "react";
import { externalUrl, shortUrl, toUrl } from "./address.ts";
import { IconAction, usePopupContainer } from "./controls.tsx";
import styles from "./pane.module.css";
import type { BrowserState } from "./protocol.ts";
import type { Act } from "./use-browser.ts";

/** Pi's own row of tabs already names the pane, so the pages' tabs only take a row when there is a choice. */
export function Tabs({ state, act }: { state: BrowserState; act: Act }) {
	if (state.tabs.length < 2) return null;
	return (
		<div className={styles.tabs}>
			{state.tabs.map((tab) => (
				<div key={tab.id} data-active={tab.id === state.active}>
					<button
						type="button"
						title={tab.url}
						aria-current={tab.id === state.active}
						onClick={() => act({ action: "switch", tab: tab.id })}
					>
						{tab.title || shortUrl(tab.url) || "New tab"}
					</button>
					<IconAction label={`Close ${tab.title || "tab"}`} onClick={() => act({ action: "close", tab: tab.id })}>
						<CloseSmallIcon />
					</IconAction>
				</div>
			))}
			<IconAction label="New tab" onClick={() => act({ action: "new" })}>
				<AddIcon />
			</IconAction>
		</div>
	);
}

type ToolbarProps = {
	state: BrowserState;
	/** The active page's address, none without a page. */
	url: string | undefined;
	act: Act;
	onVisit: (url: string, done: () => void) => void;
	annotating: boolean;
	comments: number;
	onAnnotate: () => void;
	onCommentPage: () => void;
	onFiles: () => void;
	onDeveloperTools: () => void;
	onFullscreen: (() => void) | undefined;
};

export function Toolbar({ state, url, act, onVisit, annotating, comments, onAnnotate, ...menu }: ToolbarProps) {
	const tab = state.tabs.find((t) => t.id === state.active);
	const steps = [
		["Back", "back", ChevronLeftIcon],
		["Forward", "forward", ChevronRightIcon],
		["Reload", "reload", RefreshIcon],
	] as const;
	return (
		<div className={styles.toolbar}>
			{steps.map(([label, action, Icon]) => (
				<IconAction key={action} label={label} disabled={!tab} onClick={() => act({ action })}>
					<Icon />
				</IconAction>
			))}
			<Address key={state.active} url={url} act={act} onVisit={onVisit} />
			<IconAction
				label={comments ? `Annotate (${comments})` : "Annotate"}
				aria-pressed={annotating}
				disabled={!tab}
				onClick={onAnnotate}
			>
				<DrawIcon />
			</IconAction>
			{state.tabs.length < 2 && (
				<IconAction label="New tab" onClick={() => act({ action: "new" })}>
					<AddIcon />
				</IconAction>
			)}
			<More url={url} {...menu} />
		</div>
	);
}

function Address({ url, act, onVisit }: Pick<ToolbarProps, "url" | "act" | "onVisit">) {
	const input = useRef<HTMLInputElement>(null);
	const [focused, setFocused] = useState(false);
	const [draft, setDraft] = useState<string>();
	const current = url === undefined || url === "about:blank" ? "" : url;
	// The whole address takes the short one's place on focus: select it once it is there.
	useLayoutEffect(() => {
		if (focused) input.current?.select();
	}, [focused]);
	return (
		<form
			className={styles.address}
			onSubmit={(event) => {
				event.preventDefault();
				const next = (draft ?? current).trim();
				if (!next) return;
				onVisit(toUrl(next), () => setDraft(undefined));
				input.current?.blur();
			}}
		>
			<input
				ref={input}
				aria-label="Address"
				placeholder="Enter a URL"
				autoComplete="off"
				spellCheck={false}
				inputMode="url"
				title={focused ? undefined : current}
				value={draft ?? (focused ? current : shortUrl(current))}
				onMouseDown={(event) => {
					if (focused) return;
					event.preventDefault();
					event.currentTarget.focus();
				}}
				onFocus={() => setFocused(true)}
				onBlur={() => {
					setFocused(false);
					if (!draft?.trim()) setDraft(undefined);
				}}
				onChange={(event) => {
					// Reading or copying the address leaves Pi at work. Changing it doesn't.
					if (draft === undefined) act({ action: "takeover" });
					setDraft(event.target.value);
				}}
				onKeyDown={(event) => {
					if (event.key !== "Escape") return;
					setDraft(undefined);
					event.currentTarget.blur();
				}}
			/>
		</form>
	);
}

function More({
	url,
	onCommentPage,
	onFiles,
	onDeveloperTools,
	onFullscreen,
}: Pick<ToolbarProps, "url" | "onCommentPage" | "onFiles" | "onDeveloperTools" | "onFullscreen">) {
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
						<Menu.Item icon={<ImageIcon />} disabled={url === undefined} onClick={onCommentPage}>
							Comment on the whole view
						</Menu.Item>
						<Menu.Item icon={<UploadFileIcon />} disabled={url === undefined} onClick={onFiles}>
							File transfer
						</Menu.Item>
						<Menu.Item icon={<CodeIcon />} disabled={url === undefined} onClick={onDeveloperTools}>
							Developer tools
						</Menu.Item>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
