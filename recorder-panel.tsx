import { Button } from "@earendil-works/elanor-react";
import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import styles from "./pane.module.css";
import type { Command, Device, RecordedTarget, RecorderInput } from "./protocol.ts";
import { copyText } from "./style-utils.ts";
import { Suite } from "./suite.tsx";
import type { Act, Run } from "./use-browser.ts";

type Step = { id: number; input?: RecorderInput; target?: RecordedTarget; failed?: boolean };
type Mode = "idle" | "recording" | "confirm" | "playing" | "manual";
type Props = {
	devices: Device[];
	url: string;
	onSend: (text: string) => Promise<boolean>;
	tab: string;
	act: Act;
	run: Run;
	listener: RefObject<((command: Command) => void) | null>;
	waitForInput: () => Promise<void>;
};
function description({ input, target, failed }: Step) {
	if (!input) return "Manual input";
	const name = failed ? "Unavailable" : (target?.tag ?? "Locating…");
	if (input.kind === "key") return `${input.key} · ${name}`;
	if (input.kind === "scroll") return `Scroll ${Math.round(input.dx)}, ${Math.round(input.dy)} px · ${name}`;
	return `Click ${name} · ${input.x}, ${input.y}`;
}
export function Recorder({ tab, act, run, listener, waitForInput, url, onSend, devices }: Props) {
	const [suite, openSuite] = useState(false);
	const [steps, setSteps] = useState<Step[]>([]);
	const [mode, setMode] = useState<Mode>("idle");
	const [notice, say] = useState("");
	const [index, select] = useState(0);
	const serial = useRef(0);
	const epoch = useRef(0);
	const drag = useRef<{ x: number; y: number; id: number } | null>(null);
	const list = useRef<HTMLOListElement>(null);
	const idle = mode === "idle";
	const recording = mode === "recording";
	const ready = steps.length > 0 && steps.every((step) => !step.input || step.target);
	function stop(message: string) {
		epoch.current++;
		setMode("idle");
		say(message);
	}
	function capture(command: Command) {
		if (command.action === "mouse" && command.event === "move") return;
		if (mode === "playing") {
			stop("Playback interrupted by your input.");
			return;
		}
		if (!recording) return;
		let input: RecorderInput | undefined;
		if (command.action === "mouse") {
			if (command.button !== "left") return;
			if (command.event === "up") {
				const start = drag.current;
				drag.current = null;
				if (start && Math.hypot(start.x - command.x, start.y - command.y) > 4) {
					setSteps((rows) => rows.map((row) => (row.id === start.id ? { id: row.id } : row)));
				}
				return;
			}
			if (command.event !== "down") return;
			input = { kind: "click", x: command.x, y: command.y };
		} else if (command.action === "scroll") {
			input = { kind: "scroll", dx: command.dx, dy: command.dy, x: command.x ?? 0, y: command.y ?? 0 };
		} else if (command.action === "key") {
			const keys = [
				"Enter",
				"Tab",
				"Shift+Tab",
				"Escape",
				"ArrowUp",
				"ArrowDown",
				"ArrowLeft",
				"ArrowRight",
			] as const;
			const key = keys.find((k) => k === command.key);
			if (key) input = { kind: "key", key };
		} else if (command.action !== "type") return;
		if (!input && steps.length && !steps.at(-1)?.input) return;
		if (steps.length >= 100) {
			stop("100 steps reached. Further actions were not recorded.");
			return;
		}
		const id = ++serial.current;
		if (input?.kind === "click") drag.current = { ...input, id };
		setSteps((rows) =>
			rows.length >= 100 || (!input && rows.length && !rows.at(-1)?.input) ? rows : [...rows, { id, input }],
		);
		if (input) {
			const update = (target?: RecordedTarget) =>
				setSteps((rows) =>
					rows.map((row) => (row.id === id && row.input ? { ...row, target, failed: !target } : row)),
				);
			// Inspect before the real mouse/key event in the same ordered input queue.
			act(
				{ action: "recorder", tab, input, suggest: true },
				(reply) => update(reply.recorded),
				() => update(),
			);
		}
	}
	useLayoutEffect(() => {
		listener.current = capture;
		return () => {
			listener.current = null;
		};
	});
	useLayoutEffect(
		() => () => {
			epoch.current++;
		},
		[],
	);
	useLayoutEffect(() => {
		const el = list.current;
		if (!el) return;
		if (recording && steps.length) el.scrollTop = el.scrollHeight;
		if (mode === "playing" || mode === "manual") el.children[index]?.scrollIntoView?.({ block: "nearest" });
	}, [steps.length, index, mode, recording]);
	async function play(from: number) {
		const token = ++epoch.current;
		setMode("playing");
		say("");
		// The last recorded click or manual input may still be in transit.
		await waitForInput();
		for (let i = from; i < steps.length; i++) {
			if (token !== epoch.current) return;
			if (document.hidden || list.current?.checkVisibility?.() === false) {
				stop("Playback stopped because the recorder was hidden.");
				return;
			}
			select(i);
			const { input, target } = steps[i];
			if (!input || !target) {
				setMode("manual");
				return;
			}
			try {
				await run({ action: "recorder", tab, input, replay: target.signature });
			} catch (reason) {
				if (token === epoch.current) stop(`Step ${i + 1} stopped. ${String(reason)}`);
				return;
			}
			await new Promise((resolve) => setTimeout(resolve, input.kind === "scroll" ? 100 : 350));
		}
		if (token === epoch.current) stop("Playback complete.");
	}
	function move(i: number, by: number) {
		const rows = steps.slice();
		const [row] = rows.splice(i, 1);
		rows.splice(i + by, 0, row);
		say("");
		setSteps(rows);
	}
	if (suite)
		return (
			<Suite
				{...{ tab, url, run, onSend, waitForInput, devices }}
				recording={ready ? steps : []}
				close={() => openSuite(false)}
			/>
		);
	return (
		<>
			<div className={styles.filters} style={{ flexWrap: "wrap" }}>
				{idle ? (
					<>
						<Button
							density="compact"
							hierarchy="secondary"
							disabled={!/^https?:/.test(url)}
							onClick={() => openSuite(true)}
						>
							Test suite
						</Button>
						<Button
							density="compact"
							hierarchy="primary"
							disabled={steps.length >= 100}
							onClick={() => {
								say("");
								setMode("recording");
							}}
						>
							{steps.length ? "Append" : "Record"}
						</Button>
						<Button
							density="compact"
							hierarchy="secondary"
							disabled={!ready}
							onClick={() => {
								say("");
								setMode("confirm");
							}}
						>
							Replay
						</Button>
						<Button
							density="compact"
							hierarchy="tertiary"
							disabled={!ready}
							onClick={() =>
								void copyText(
									JSON.stringify(
										steps.map(({ input, target }) =>
											input ? { ...input, tag: target?.tag } : { kind: "manual" },
										),
										null,
										2,
									),
								).then(
									() => say("Copied step summary."),
									(e) => say(String(e)),
								)
							}
						>
							Copy JSON
						</Button>
						<Button
							density="compact"
							hierarchy="tertiary"
							disabled={!steps.length}
							onClick={() => {
								setSteps([]);
								say("");
							}}
						>
							Clear
						</Button>
					</>
				) : (
					<>
						{mode === "confirm" && (
							<Button density="compact" hierarchy="primary" onClick={() => void play(0)}>
								Run steps
							</Button>
						)}
						{mode === "manual" && (
							<Button density="compact" hierarchy="primary" onClick={() => void play(index + 1)}>
								Continue
							</Button>
						)}
						<Button density="compact" hierarchy="secondary" onClick={() => stop("")}>
							{mode === "confirm" ? "Cancel" : "Stop"}
						</Button>
					</>
				)}
				<small>
					{recording ? "● Recording · " : mode === "playing" ? "Playing · " : ""}
					{steps.length} / 100
				</small>
			</div>
			{steps.length > 0 && (
				<ol ref={list} className={styles.steps}>
					{steps.map((step, i) => (
						<li
							key={step.id}
							aria-current={(mode === "playing" || mode === "manual") && index === i ? "step" : undefined}
						>
							<span>{description(step)}</span>
							{idle && (
								<>
									<button
										type="button"
										className={styles.quiet}
										disabled={!i}
										aria-label={`Move step ${i + 1} up`}
										onClick={() => move(i, -1)}
									>
										↑
									</button>
									<button
										type="button"
										className={styles.quiet}
										disabled={i === steps.length - 1}
										aria-label={`Move step ${i + 1} down`}
										onClick={() => move(i, 1)}
									>
										↓
									</button>
									<button
										type="button"
										className={styles.quiet}
										aria-label={`Remove step ${i + 1}`}
										onClick={() => {
											say("");
											setSteps(steps.filter((s) => s.id !== step.id));
										}}
									>
										×
									</button>
								</>
							)}
						</li>
					))}
				</ol>
			)}
			<output className={styles.recorderStatus}>
				{notice ||
					(mode === "confirm"
						? "Restore the starting page and scroll position. Replaying can submit forms or change site data."
						: mode === "manual"
							? "Perform this input on the page, then choose Continue."
							: mode === "playing"
								? `Running step ${index + 1}.`
								: steps.some((s) => s.failed)
									? "Remove unavailable steps before replay."
									: "Typed and pasted text stays out of the recording. Leaving Recorder clears the steps.")}
			</output>
		</>
	);
}
