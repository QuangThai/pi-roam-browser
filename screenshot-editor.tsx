import { type PointerEvent, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import s from "./editor.module.css";
import { area, type Mark, position, render, type Tool, tools, visibleArea } from "./markup.ts";
import { loadImage } from "./pixels.ts";

const colors = {
	Red: "#d92d45",
	Blue: "#1764dc",
	Green: "#08785f",
	Yellow: "#ffd43b",
	White: "#ffffff",
	Black: "#111318",
};
type Props = { source: string; apply: (file: File) => void; cancel: () => void; before: boolean };
export function ScreenshotEditor({ source, apply, cancel, before }: Props) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const [image, load] = useState<HTMLImageElement>();
	const [tool, choose] = useState<Tool | "Pan">("Arrow");
	const pan = useRef<{ id: number; x: number; y: number } | null>(null);
	const [color, ink] = useState<string>(colors.Red);
	const [weight, thick] = useState(4);
	const [text, label] = useState("");
	const [zoom, scale] = useState(0);
	const [marks, setMarks] = useState<Mark[]>([]);
	const [cursor, seek] = useState(0);
	const [error, fail] = useState("");
	const [busy, pending] = useState(false);
	const [discard, confirm] = useState(false);
	const keepEditing = useRef<HTMLButtonElement>(null);
	useLayoutEffect(() => {
		if (discard) keepEditing.current?.focus();
	}, [discard]);
	const drawing = useRef<{ id: number; mark: Mark } | null>(null);
	const frame = useRef(0);
	const active = useMemo(() => marks.slice(0, cursor), [marks, cursor]);
	const region = useMemo(
		() => visibleArea({ x: 0, y: 0, width: image?.naturalWidth ?? 0, height: image?.naturalHeight ?? 0 }, active),
		[active, image],
	);
	useEffect(() => {
		let live = true;
		void loadImage(source).then(
			(img) => {
				if (live) load(img);
			},
			() => {
				if (live) fail("Unable to load the screenshot.");
			},
		);
		return () => {
			live = false;
			cancelAnimationFrame(frame.current);
		};
	}, [source]);
	function draw(draft?: Mark) {
		if (!image || !canvas.current) return;
		try {
			render(canvas.current, image, region, active, draft);
		} catch (e) {
			fail(String(e));
		}
	}
	useLayoutEffect(() => {
		cancelAnimationFrame(frame.current);
		if (image && canvas.current) {
			try {
				render(canvas.current, image, region, active);
			} catch (e) {
				fail(String(e));
			}
		}
	}, [image, region, active]);
	const shortcut = useEffectEvent((e: KeyboardEvent) => {
		if (busy || e.isComposing) return;
		if (e.key === "Escape") {
			e.preventDefault();
			if (e.repeat) return;
			if (cursor) confirm(!discard);
			else cancel();
			return;
		}
		if (e.target instanceof HTMLInputElement || !(e.ctrlKey || e.metaKey) || discard) return;
		if (["z", "y"].includes(e.key.toLowerCase())) {
			e.preventDefault();
			e.stopPropagation();
			move(e.shiftKey || e.key.toLowerCase() === "y" ? 1 : -1);
		}
	});
	useEffect(() => {
		document.addEventListener("keydown", shortcut, true);
		return () => document.removeEventListener("keydown", shortcut, true);
	}, []);
	function move(delta: number) {
		if (!busy && !drawing.current) seek((i) => Math.max(0, Math.min(marks.length, i + delta)));
	}
	function point(e: PointerEvent<HTMLCanvasElement>) {
		return position(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect(), region);
	}
	function start(e: PointerEvent<HTMLCanvasElement>) {
		if (!image || busy || discard || drawing.current || pan.current || e.button !== 0) return;
		if (tool === "Pan") {
			const stage = e.currentTarget.parentElement!;
			pan.current = { id: e.pointerId, x: e.clientX + stage.scrollLeft, y: e.clientY + stage.scrollTop };
			e.currentTarget.setPointerCapture(e.pointerId);
			return;
		}
		if (tool === "Text" && !text.trim()) {
			fail("Enter a label first, then click the image.");
			return;
		}
		if (cursor >= 100) {
			fail("Limit reached. Apply these edits before adding more.");
			return;
		}
		fail("");
		e.currentTarget.setPointerCapture(e.pointerId);
		drawing.current = {
			id: e.pointerId,
			mark: {
				tool,
				color,
				weight,
				points: [point(e)],
				text:
					tool === "Number"
						? String(1 + active.filter((m) => m.tool === "Number").length)
						: tool === "Text"
							? text.trim()
							: "",
			},
		};
	}
	function drag(e: PointerEvent<HTMLCanvasElement>, finish = false) {
		if (pan.current?.id === e.pointerId) {
			e.currentTarget.parentElement!.scrollTo(pan.current.x - e.clientX, pan.current.y - e.clientY);
			if (finish) pan.current = null;
			return;
		}
		const state = drawing.current;
		if (!state || state.id !== e.pointerId) return;
		const m = state.mark;
		const p = point(e);
		if (m.tool === "Pen") {
			if (m.points.length < 8192) m.points.push(p);
			else m.points[m.points.length - 1] = p;
		} else m.points[1] = p;
		cancelAnimationFrame(frame.current);
		if (!finish) {
			frame.current = requestAnimationFrame(() => draw(m));
			return;
		}
		drawing.current = null;
		const { width, height } = area(m);
		if (
			!["Text", "Number", "Pen"].includes(m.tool) &&
			(m.tool === "Arrow" ? width + height < 3 : width < 2 || height < 2)
		) {
			draw();
			return;
		}
		setMarks([...active, m]);
		seek(cursor + 1);
	}
	async function save() {
		if (!canvas.current || !image || drawing.current) return;
		pending(true);
		try {
			render(canvas.current, image, region, active);
			const blob = await new Promise<Blob | null>((resolve) => canvas.current!.toBlob(resolve, "image/png"));
			if (!blob || blob.size > 8 * 1024 * 1024)
				throw new Error("PNG unavailable or over 8 MiB. Crop a smaller area.");
			apply(new File([blob], "browser.png", { type: "image/png" }));
		} catch (e) {
			fail(String(e));
			pending(false);
		}
	}
	const hint =
		tool === "Pan"
			? "Zoom in and drag to move around the image"
			: tool === "Text"
				? "Click to place the label"
				: tool === "Number"
					? "Click to place a numbered marker"
					: tool === "Redact"
						? "Drag to cover sensitive pixels with solid black"
						: tool === "Crop"
							? "Drag to keep a region"
							: "Drag on the image to draw";
	return (
		<div className={s.editor}>
			<div className={s.bar} inert={discard || busy}>
				<strong>Screenshot editor</strong>
				<span className={s.space} />
				<button type="button" disabled={!cursor || busy} onClick={() => move(-1)}>
					Undo
				</button>
				<button type="button" disabled={cursor === marks.length || busy} onClick={() => move(1)}>
					Redo
				</button>
				<select aria-label="Image zoom" value={zoom} onChange={(e) => scale(Number(e.target.value))}>
					<option value={0}>Fit</option>
					{[50, 100, 150, 200].map((z) => (
						<option key={z} value={z}>
							{z}%
						</option>
					))}
				</select>
			</div>
			<div className={s.bar} inert={discard || busy}>
				{([...tools, "Pan"] as const).map((name) => (
					<button
						key={name}
						type="button"
						aria-pressed={tool === name}
						disabled={busy}
						onClick={() => {
							choose(name);
							fail("");
							if (name === "Highlight") ink(colors.Yellow);
						}}
					>
						{name}
					</button>
				))}
			</div>
			<div className={s.bar} inert={discard || busy}>
				{tool === "Crop" || tool === "Redact" || tool === "Pan" ? (
					<span>{hint}</span>
				) : (
					<>
						{Object.entries(colors).map(([name, value]) => (
							<button
								type="button"
								key={name}
								className={s.swatch}
								title={name}
								aria-label={name}
								aria-pressed={color === value}
								onClick={() => ink(value)}
							>
								<i style={{ backgroundColor: value }} />
							</button>
						))}
						{tool !== "Highlight" && (
							<select
								aria-label="Stroke and label size"
								value={weight}
								onChange={(e) => thick(Number(e.target.value))}
							>
								<option value="2">Fine</option>
								<option value="4">Medium</option>
								<option value="8">Bold</option>
							</select>
						)}
						{tool === "Text" && (
							<input
								aria-label="Text label"
								placeholder="Enter label"
								maxLength={120}
								value={text}
								onChange={(e) => {
									label(e.target.value);
									fail("");
								}}
							/>
						)}
						<span className={s.hint}>{hint}</span>
					</>
				)}
			</div>
			<div className={s.stage}>
				<canvas
					aria-label="Edit screenshot"
					ref={canvas}
					data-pan={tool === "Pan"}
					style={zoom ? { width: (region.width * zoom) / 100, maxWidth: "none", maxHeight: "none" } : undefined}
					onPointerDown={start}
					onPointerMove={(e) => drag(e)}
					onPointerUp={(e) => drag(e, true)}
					onLostPointerCapture={(e) => {
						if (pan.current?.id === e.pointerId) pan.current = null;
						if (drawing.current?.id === e.pointerId) {
							drawing.current = null;
							cancelAnimationFrame(frame.current);
							draw();
						}
					}}
				/>
			</div>
			{before && active.some((m) => m.tool === "Redact") && (
				<p>Redaction applies only to this image. The saved before image is unchanged.</p>
			)}
			{error && <p role="alert">{error}</p>}
			<div className={s.bar}>
				<output>
					{discard
						? "Discard edits?"
						: `${region.width} × ${region.height} · ${cursor} ${cursor === 1 ? "edit" : "edits"}`}
				</output>
				<span className={s.space} />
				<button
					ref={keepEditing}
					type="button"
					disabled={busy}
					onClick={() => (cursor ? confirm(!discard) : cancel())}
				>
					{discard ? "Keep editing" : "Cancel"}
				</button>
				<button
					type="button"
					className={s.primary}
					disabled={!cursor || busy}
					onClick={() => (discard ? cancel() : void save())}
				>
					{discard ? "Discard" : "Apply edits"}
				</button>
			</div>
		</div>
	);
}
