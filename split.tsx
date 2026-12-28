import { CloseIcon } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { shortUrl } from "./address.ts";
import { Comparison, useDelta, useDifference } from "./comparison.tsx";
import { IconAction } from "./controls.tsx";
import ui from "./experience.module.css";
import type { BrowserState, Region } from "./protocol.ts";
import s from "./split.module.css";
import type { Act } from "./use-browser.ts";

type Pair = { before: string; after: string; first: string; second: string };
function CompareTabs({ pair, close }: { pair: Pair; close: () => void }) {
	const dialog = useRef<HTMLDialogElement>(null);
	const [threshold, setThreshold] = useState(1);
	const [ignore, setIgnore] = useState<Region[]>([]);
	const { delta, error } = useDelta(pair.before, pair.after);
	const difference = useDifference(delta, threshold, ignore);
	useLayoutEffect(() => {
		const node = dialog.current!;
		node.showModal();
		return () => node.close();
	}, []);
	return (
		<dialog ref={dialog} aria-label="Compare tabs" data-wide="" className={ui.dialog} onCancel={close}>
			<header>
				<strong>Compare tabs</strong>
				<IconAction label="Close comparison" onClick={close}>
					<CloseIcon />
				</IconAction>
			</header>
			<div className={ui.content}>
				<p>
					Before · {pair.first}
					<br />
					After · {pair.second}
				</p>
				{error ? (
					<p role="alert">{error}</p>
				) : delta ? (
					<Comparison
						before={pair.before}
						after={pair.after}
						delta={delta}
						difference={difference}
						threshold={threshold}
						onThreshold={setThreshold}
						ignore={ignore}
						onIgnore={setIgnore}
					/>
				) : (
					<output>Comparing pages…</output>
				)}
			</div>
		</dialog>
	);
}

type Props = { state: BrowserState; reference?: string; choose: (id?: string) => void; act: Act; children: ReactNode };
export function SplitView({ state, reference, choose, act, children }: Props) {
	const [reversed, reverse] = useState(false);
	const [layout, arrange] = useState("auto");
	const [share, resize] = useState(50);
	const [pair, compare] = useState<Pair>();
	const previous = useRef(state.active);
	const active = state.tabs.find((t) => t.id === state.active);
	const other = state.tabs.find((t) => t.id === reference);
	useLayoutEffect(() => {
		const last = previous.current;
		previous.current = state.active;
		if (!reference) {
			reverse(false);
			compare(undefined);
			return;
		}
		if (!active || !other) {
			choose();
			return;
		}
		if (other.id === active.id) {
			if (last !== active.id && state.tabs.some((t) => t.id === last)) {
				choose(last);
				reverse((value) => !value);
			} else choose();
		}
	}, [reference, active, other, state.active, state.tabs, choose]);
	if (!active || !other || active === other) return children;
	const frame = state.reference?.tab === other.id ? state.reference.frame : undefined;
	function label(t: BrowserState["tabs"][number]) {
		const address = shortUrl(t.failed ?? t.url);
		if (!t.title) return address || "New tab";
		if (!state.tabs.some((peer) => peer.id !== t.id && peer.title === t.title)) return t.title;
		return `${state.tabs.indexOf(t) + 1} · ${address || t.title}`;
	}
	const src = (data: string) => `data:image/jpeg;base64,${data}`;
	function freeze() {
		if (!active || !other || !frame || !state.frame) return;
		const a = { src: src(state.frame), name: label(active) };
		const b = { src: src(frame), name: label(other) };
		const [first, second] = reversed ? [b, a] : [a, b];
		compare({ before: first.src, after: second.src, first: first.name, second: second.name });
	}
	return (
		<>
			<fieldset className={s.bar} aria-label="Split view">
				<select aria-label="Reference tab" value={reference} onChange={(e) => choose(e.target.value)}>
					{state.tabs
						.filter((t) => t !== active)
						.map((t) => (
							<option key={t.id} value={t.id}>
								{label(t)}
							</option>
						))}
				</select>
				<select aria-label="Split layout" value={layout} onChange={(e) => arrange(e.target.value)}>
					<option value="auto">Auto</option>
					<option value="row">Columns</option>
					<option value="column">Rows</option>
				</select>
				<input
					type="range"
					min={25}
					max={75}
					value={share}
					aria-label="First pane size"
					aria-valuetext={`${share}%`}
					onChange={(e) => resize(Number(e.target.value))}
				/>
				<div className={s.actions}>
					<button type="button" onClick={() => reverse(!reversed)}>
						Swap
					</button>
					<button type="button" disabled={!frame || !state.frame} onClick={freeze}>
						Compare
					</button>
					<button type="button" aria-label="Exit split view" onClick={() => choose()}>
						Exit
					</button>
				</div>
			</fieldset>
			<div className={s.split} data-layout={layout}>
				<div className={s.primary} style={{ order: reversed ? 1 : 0, flexGrow: reversed ? 100 - share : share }}>
					<div className={s.title} title={active.url}>
						Active · {label(active)}
					</div>
					{children}
				</div>
				<button
					type="button"
					className={s.reference}
					style={{ flexGrow: reversed ? share : 100 - share }}
					aria-label={`Activate ${label(other)}`}
					onClick={() => act({ action: "switch", tab: other.id })}
				>
					<span className={s.title} title={other.url}>
						Activate · {label(other)}
					</span>
					{frame ? (
						<img alt="Reference page" src={src(frame)} />
					) : (
						<span className={s.empty}>
							{other.sleeping ? "Activate to load this sleeping tab" : "Waiting for page…"}
						</span>
					)}
				</button>
			</div>
			{pair && <CompareTabs pair={pair} close={() => compare(undefined)} />}
		</>
	);
}
