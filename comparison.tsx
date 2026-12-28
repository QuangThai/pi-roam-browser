import { Button } from "@earendil-works/elanor-react";
import { type PointerEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import ui from "./experience.module.css";
import { comparePictures, paintChanges } from "./pixels.ts";
import type { Point, Region } from "./protocol.ts";
import { bounds } from "./screen.tsx";
import { type Delta, type Difference, difference, percentText } from "./visual-diff.ts";

/** Compares two pictures whenever either changes. */
export function useDelta(before: string, after: string) {
	const [result, setResult] = useState<{ delta?: Delta; error?: string }>({});
	useEffect(() => {
		setResult({});
		if (!before || !after) return;
		let live = true;
		comparePictures(before, after).then(
			(delta) => live && setResult({ delta }),
			(reason) => live && setResult({ error: String(reason) }),
		);
		return () => {
			live = false;
		};
	}, [before, after]);
	return result;
}

export function useDifference(delta: Delta | undefined, threshold: number, ignore: Region[]) {
	return useMemo(
		() => (delta?.values ? difference({ ...delta, values: delta.values }, threshold, ignore) : undefined),
		[delta, threshold, ignore],
	);
}

const modes = ["Highlight", "Slider", "Side by side"] as const;

type Props = {
	before: string;
	after: string;
	delta: Delta;
	/** Missing when the pictures are too large to compare pixel by pixel. */
	difference: Difference | undefined;
	threshold: number;
	onThreshold: (threshold: number) => void;
	ignore: Region[];
	onIgnore: (ignore: Region[]) => void;
};

export function Comparison({ before, after, delta, difference, threshold, onThreshold, ignore, onIgnore }: Props) {
	const [mode, setMode] = useState<(typeof modes)[number]>(difference ? "Highlight" : "Slider");
	const [position, setPosition] = useState(50);
	const [marking, setMarking] = useState(false);
	const [region, setRegion] = useState<Region>();
	const start = useRef<Point | undefined>(undefined);
	const canvas = useRef<HTMLCanvasElement>(null);
	const toggle = useRef<HTMLButtonElement>(null);
	const id = useId();
	const highlight = mode === "Highlight";
	useEffect(() => {
		if (highlight && canvas.current && difference) paintChanges(canvas.current, delta, difference);
	}, [highlight, delta, difference]);
	// Escape leaves the marking, not the dialog with its pictures. Pressing on the picture may have moved the focus.
	useEffect(() => {
		if (!marking) return;
		function cancel(event: KeyboardEvent) {
			if (event.key !== "Escape") return;
			event.preventDefault();
			event.stopPropagation();
			start.current = undefined;
			setRegion(undefined);
			setMarking(false);
		}
		document.addEventListener("keydown", cancel, true);
		return () => document.removeEventListener("keydown", cancel, true);
	}, [marking]);

	function at(event: PointerEvent<HTMLElement>): Point {
		const box = event.currentTarget.getBoundingClientRect();
		return {
			x: Math.min(delta.width, Math.max(0, ((event.clientX - box.left) * delta.width) / box.width)),
			y: Math.min(delta.height, Math.max(0, ((event.clientY - box.top) * delta.height) / box.height)),
		};
	}
	function drag(event: PointerEvent<HTMLElement>) {
		if (!start.current) return;
		const to = at(event);
		if (!marking) {
			if (mode === "Slider") setPosition(Math.round((to.x / delta.width) * 100));
			return;
		}
		const from = start.current;
		const x = Math.floor(Math.min(from.x, to.x));
		const y = Math.floor(Math.min(from.y, to.y));
		const next = {
			x,
			y,
			width: Math.ceil(Math.max(from.x, to.x)) - x,
			height: Math.ceil(Math.max(from.y, to.y)) - y,
		};
		if (event.type !== "pointerup") return setRegion(next);
		if (next.width >= 4 && next.height >= 4) {
			onIgnore([...ignore, next]);
			setMarking(false);
		}
	}
	function release() {
		start.current = undefined;
		setRegion(undefined);
	}
	const share = (size: number, of: number) => ({ width: `${(size / of) * 100}%` });
	const resized = delta.before.width !== delta.after.width || delta.before.height !== delta.after.height;
	return (
		<div className={ui.comparison}>
			<div className={ui.options}>
				{modes.map((item) => (
					<button
						key={item}
						type="button"
						aria-pressed={mode === item}
						onClick={() => {
							setMode(item);
							setMarking(false);
						}}
					>
						{item}
					</button>
				))}
				<output>{difference ? percentText(difference) : "Too large to measure"}</output>
			</div>
			{difference && (
				<div className={ui.options}>
					<div className={ui.tolerance}>
						<label htmlFor={id}>Color tolerance</label>
						<input
							id={id}
							type="range"
							min={0}
							max={50}
							value={threshold}
							aria-valuetext={`${threshold}%`}
							onChange={(event) => onThreshold(Number(event.target.value))}
						/>
						<output>{threshold}%</output>
					</div>
					<Button
						ref={toggle}
						density="compact"
						hierarchy="tertiary"
						aria-pressed={marking}
						onClick={() => {
							if (mode === "Side by side") setMode("Highlight");
							setMarking(!marking);
						}}
					>
						Ignore area
					</Button>
					{!!ignore.length && (
						<Button
							density="compact"
							hierarchy="tertiary"
							onClick={() => {
								onIgnore([]);
								toggle.current?.focus();
							}}
						>
							Clear ignored ({ignore.length})
						</Button>
					)}
				</div>
			)}
			{marking && (
				<>
					<p>Drag over content that changes on its own, such as a clock or an advert, or choose a changed area.</p>
					<fieldset className={ui.options} aria-label="Changed areas to ignore">
						{difference?.regions.map((area) => (
							<button
								key={`${area.x}-${area.y}-${area.width}-${area.height}`}
								type="button"
								onClick={() => {
									onIgnore([...ignore, area]);
									setMarking(false);
									toggle.current?.focus();
								}}
							>
								{area.width} × {area.height} at {area.x}, {area.y}
							</button>
						))}
					</fieldset>
				</>
			)}
			{mode === "Slider" && (
				<label className={ui.slide}>
					<span>Before</span>
					<input
						type="range"
						aria-label="Comparison position"
						aria-valuetext={`${position}% before`}
						value={position}
						onChange={(event) => setPosition(Number(event.target.value))}
					/>
					<span>After</span>
				</label>
			)}
			{mode === "Side by side" ? (
				<div className={ui.pair} style={{ maxWidth: delta.width * 2 + 12 }}>
					{(
						[
							["Before", before, delta.before],
							["After", after, delta.after],
						] as const
					).map(([label, src, size]) => (
						<figure key={label}>
							<figcaption>{label}</figcaption>
							<img src={src} alt={`${label} changes`} style={share(size.width, delta.width)} />
						</figure>
					))}
				</div>
			) : (
				<div
					className={ui.stage}
					data-marking={marking}
					data-mode={mode}
					style={{ aspectRatio: `${delta.width} / ${delta.height}`, maxWidth: delta.width }}
					onPointerDown={(event) => {
						if (event.button !== 0 || (highlight && !marking)) return;
						event.currentTarget.setPointerCapture(event.pointerId);
						start.current = at(event);
						drag(event);
					}}
					onPointerMove={drag}
					onPointerUp={(event) => {
						drag(event);
						release();
					}}
					onPointerCancel={release}
				>
					{!highlight && (
						<img
							src={before}
							alt="Before changes"
							draggable={false}
							style={share(delta.before.width, delta.width)}
						/>
					)}
					<div className={ui.over} style={highlight ? undefined : { clipPath: `inset(0 0 0 ${position}%)` }}>
						<img
							src={after}
							alt="After changes"
							draggable={false}
							style={share(delta.after.width, delta.width)}
						/>
					</div>
					{highlight && <canvas ref={canvas} />}
					{!highlight && <div className={ui.divider} aria-hidden="true" style={{ left: `${position}%` }} />}
					{[...ignore, ...(region ? [region] : [])].map((area, i) => (
						<div
							// biome-ignore lint/suspicious/noArrayIndexKey: areas are only appended or all removed
							key={i}
							className={ui.ignored}
							aria-hidden="true"
							style={bounds(area, delta)}
						/>
					))}
				</div>
			)}
			{resized && (
				<p>
					The size changed from {delta.before.width} × {delta.before.height} to {delta.after.width} ×{" "}
					{delta.after.height}. Areas that appear in only one picture count as changed.
				</p>
			)}
		</div>
	);
}
