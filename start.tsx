import { Button, EmptyState } from "@earendil-works/elanor-react";
import { PublicIcon } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { shortUrl } from "./address.ts";
import styles from "./pane.module.css";
import type { LocalServer } from "./protocol.ts";
import type { Run } from "./use-browser.ts";

/** What stands where the page would be. */
export function Empty({ title, text, children }: { title: string; text?: ReactNode; children?: ReactNode }) {
	return (
		<div className={styles.empty}>
			<EmptyState.Root>
				<EmptyState.Illustration>
					<PublicIcon aria-hidden />
				</EmptyState.Illustration>
				<EmptyState.Body>
					<EmptyState.Copy>
						<EmptyState.Title level={3}>{title}</EmptyState.Title>
						{text && <EmptyState.Description>{text}</EmptyState.Description>}
					</EmptyState.Copy>
					{children && <EmptyState.Actions>{children}</EmptyState.Actions>}
				</EmptyState.Body>
			</EmptyState.Root>
		</div>
	);
}

/** The empty tab: the local servers running now, looked for again as long as it shows. */
type StartProps = {
	open: (url: string) => void;
	run: Run;
	/** How many tabs Chromium closed with. */
	closed: number | undefined;
	reopen: () => Promise<unknown>;
};

export function Start({ open, run, closed, reopen }: StartProps) {
	const [reopening, setReopening] = useState(false);
	const list = useRef<HTMLUListElement>(null);
	const [servers, setServers] = useState<LocalServer[]>();
	const look = useEffectEvent(() => run({ action: "servers" }));
	useEffect(() => {
		let closed = false;
		let timer: ReturnType<typeof setTimeout>;
		async function tick() {
			if (!document.hidden && list.current?.checkVisibility?.() !== false) {
				// A round that fails says nothing about the servers: keep what the last one found.
				const reply = await look().catch(() => undefined);
				if (closed) return;
				if (reply?.servers) setServers(reply.servers);
			}
			timer = setTimeout(tick, 3000);
		}
		void tick();
		return () => {
			closed = true;
			clearTimeout(timer);
		};
	}, []);
	return (
		<Empty
			title="Open a page"
			text={
				servers?.length === 0
					? "Enter a URL above, or ask Pi to open one. A local server shows here once it runs."
					: "Enter a URL above, or ask Pi to open one."
			}
		>
			{!!closed && (
				<div className={styles.reopen}>
					<Button
						hierarchy="primary"
						disabled={reopening}
						onClick={() => {
							setReopening(true);
							void reopen().finally(() => setReopening(false));
						}}
					>
						{closed === 1 ? "Reopen the last tab" : `Reopen ${closed} tabs`}
					</Button>
				</div>
			)}
			<ul ref={list} className={styles.servers} aria-label="Local servers">
				{servers?.map(({ url, title }) => (
					<li key={url}>
						<button type="button" onClick={() => open(url)}>
							<span>{title || "Untitled page"}</span>
							<small>{shortUrl(url)}</small>
						</button>
					</li>
				))}
			</ul>
		</Empty>
	);
}
