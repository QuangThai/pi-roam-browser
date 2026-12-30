import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import type { BrowserState, Command, Reply, Viewport } from "./protocol.ts";

export type Run = (command: Command) => Promise<Reply>;
export type Act = (command: Command, done?: (reply: Reply) => void, failed?: (reason: unknown) => void) => void;

const loads: Command["action"][] = ["new", "openLink", "navigate", "back", "forward", "reload"];

export function useBrowser(run: Run) {
	const pane = useRef<HTMLDivElement>(null);
	const [state, setState] = useState<BrowserState>();
	const [reference, setReference] = useState<string>();
	const human = useRef(false);
	const [installation, setInstallation] = useState<string>();
	const [installing, setInstalling] = useState(false);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");
	const [connectionError, setConnectionError] = useState("");
	// Piggyback the latest measurement on the next poll. Layout isn't a user action:
	// it must neither take over from the agent nor extend the idle timeout.
	const pendingSize = useRef<Viewport | undefined>(undefined);
	const busyUntil = useRef(0);
	const wake = useRef<() => void>(() => {});
	const poll = useEffectEvent((previous?: BrowserState) => {
		const size = pendingSize.current;
		pendingSize.current = undefined;
		return run({
			action: "state",
			since: previous?.revision,
			knownTabs: previous?.tabsVersion,
			pane: size,
			reference: reference
				? {
						tab: reference,
						since: previous?.reference?.tab === reference ? previous.reference.revision : undefined,
					}
				: undefined,
		});
	});
	useEffect(() => {
		let closed = false;
		let timer: ReturnType<typeof setTimeout>;
		let previous: BrowserState | undefined;
		let metadata: string | undefined;
		// Only one frame in flight. A hidden tab should neither stream nor keep the browser alive.
		async function tick() {
			wake.current = () => {};
			const start = performance.now();
			let interval = 250;
			if (!document.hidden && pane.current?.checkVisibility?.() !== false) {
				try {
					const reply = await poll(previous);
					if (closed) return;
					setConnectionError("");
					setInstallation(reply.installation);
					let next = reply.state;
					if (next?.reuseTabs) {
						if (!previous?.tabsVersion || previous.tabsVersion !== next.tabsVersion)
							throw new Error("Refreshing browser tabs.");
						next = { ...next, tabs: previous.tabs, reuseTabs: undefined };
					}
					human.current = next?.control === "human";
					if (next?.active) {
						if (next.frame || next.active !== previous?.active) busyUntil.current = start + 1200;
						interval = start < busyUntil.current || next.control === "agent" ? 1000 / 15 : 250;
						if (
							next.frame === undefined &&
							next.active === previous?.active &&
							next.revision === previous.revision
						)
							next = { ...next, frame: previous.frame };
					}
					const ref = next?.reference;
					if (
						next &&
						ref &&
						!ref.frame &&
						previous?.reference?.tab === ref.tab &&
						previous.reference.revision === ref.revision
					)
						next = { ...next, reference: previous.reference };
					// Idle polls often contain identical metadata. Never serialize either base64 frame.
					const signature =
						next &&
						JSON.stringify({
							...next,
							frame: undefined,
							reference: ref && [ref.tab, ref.revision],
							tabs: next.tabsVersion ? undefined : next.tabs,
						});
					if (metadata !== signature || previous?.frame !== next?.frame) setState(next);
					metadata = signature;
					previous = next;
				} catch (reason) {
					if (closed) return;
					interval = 1500;
					metadata = undefined;
					previous = undefined;
					setState(undefined);
					setConnectionError(String(reason));
				}
			}
			wake.current = () => {
				clearTimeout(timer);
				void tick();
			};
			if (interval === 250 && performance.now() < busyUntil.current) interval = 1000 / 15;
			timer = setTimeout(tick, Math.max(0, interval - (performance.now() - start)));
		}
		void tick();
		return () => {
			closed = true;
			wake.current = () => {};
			clearTimeout(timer);
		};
	}, []);

	async function install() {
		setInstalling(true);
		setError("");
		try {
			await run({ action: "install" });
		} catch (reason) {
			setError(String(reason));
		} finally {
			setInstalling(false);
		}
	}

	// Keep the initial down/up and subsequent typing in order across the takeover round trip.
	const queue = useRef(Promise.resolve());
	const move = useRef<{ command: Command }>(undefined);
	const act = useCallback<Act>(
		(command, done, failed) => {
			if (busyUntil.current <= performance.now()) wake.current();
			busyUntil.current = performance.now() + 1200;
			// Coalesce consecutive moves behind a slow round trip, never across a click or key.
			const moving = command.action === "mouse" && command.event === "move";
			if (moving && move.current) {
				move.current.command = command;
				return;
			}
			const entry = { command };
			move.current = moving ? entry : undefined;
			queue.current = queue.current
				.then(async () => {
					if (move.current === entry) move.current = undefined;
					const command = entry.command;
					if (moving && !human.current) return;
					if (command.action !== "resume" && command.action !== "recorder" && !human.current) {
						await run({ action: "takeover" });
						human.current = true;
					}
					if (command.action === "takeover") return;
					const load = loads.includes(command.action);
					if (load) setLoading(true);
					// What went wrong with one page says nothing about the next.
					if (load || command.action === "switch" || command.action === "close") setError("");
					try {
						const reply = await run(command);
						if (command.action === "resume") human.current = false;
						done?.(reply);
					} finally {
						if (load) setLoading(false);
					}
				})
				.catch((reason) => (failed ? failed(reason) : setError(String(reason))));
		},
		[run],
	);
	return {
		waitForInput: () => queue.current,
		reference,
		setReference,
		pane,
		pendingSize,
		state,
		installation,
		installing,
		install,
		act,
		loading,
		error,
		setError,
		connectionError,
	};
}
