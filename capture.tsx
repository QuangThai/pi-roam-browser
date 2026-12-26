import { Button } from "@earendil-works/elanor-react";
import { CloseIcon, RefreshIcon } from "@earendil-works/pi-roam/v1/web";
import { type PointerEvent, useEffect, useEffectEvent, useRef, useState } from "react";
import { IconAction } from "./controls.tsx";
import ui from "./experience.module.css";
import styles from "./pane.module.css";
import type { Point, Region, Viewport } from "./protocol.ts";
import { contactSheet } from "./responsive.tsx";
import { bounds } from "./screen.tsx";
import type { Run } from "./use-browser.ts";

type Mode = "Viewport" | "Full page" | "Region";
type Props = {
	before?: File;
	keep: (file?: File) => void;
	run: Run;
	tab: string;
	send: (file: File, text: string) => Promise<void>;
	close: () => void;
};

function locationInImage(event: PointerEvent<HTMLImageElement>) {
	const img = event.currentTarget;
	const rect = img.getBoundingClientRect();
	return {
		x: Math.min(
			img.naturalWidth,
			Math.max(0, Math.round(((event.clientX - rect.left) * img.naturalWidth) / rect.width)),
		),
		y: Math.min(
			img.naturalHeight,
			Math.max(0, Math.round(((event.clientY - rect.top) * img.naturalHeight) / rect.height)),
		),
	};
}

function crop(image: HTMLImageElement, region: Region) {
	const canvas = document.createElement("canvas");
	const { x, y, width, height } = region;
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("Cannot crop this image.");
	ctx.drawImage(image, x, y, width, height, 0, 0, width, height);
	return new Promise<Blob>((resolve, reject) =>
		canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not create PNG."))), "image/png"),
	);
}

export function Capture({ tab, run, send, close, before, keep }: Props) {
	const [baseline, setBaseline] = useState("");
	const [compare, toggle] = useState(false);
	useEffect(() => {
		if (!before) {
			setBaseline("");
			return;
		}
		const src = URL.createObjectURL(before);
		setBaseline(src);
		return () => URL.revokeObjectURL(src);
	}, [before]);
	const dialog = useRef<HTMLDialogElement>(null);

	const [file, setFile] = useState<File>();
	const [source, setSource] = useState("");
	const [size, setSize] = useState<Viewport>();
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState("");
	const [error, setError] = useState("");
	const [note, setNote] = useState("");
	const [selecting, setSelecting] = useState(false);
	const [region, setRegion] = useState<Region>();
	const start = useRef<Point | null>(null);
	const [request, refresh] = useState({ mode: "Viewport" as Mode });
	const { mode } = request;
	const capture = useEffectEvent((full: boolean) => run({ action: "capture", tab, full }));
	useEffect(() => {
		const element = dialog.current!;
		element.showModal();
		return () => element.close();
	}, []);
	useEffect(() => {
		let live = true;
		start.current = null;
		toggle(false);
		setFile(undefined);
		setSize(undefined);
		setRegion(undefined);
		setNote("");
		setError("");
		setSelecting(request.mode === "Region");
		void capture(request.mode === "Full page")
			.then(({ png }) => {
				if (!live) return;
				if (!png) throw new Error("Screenshot unavailable.");
				const bytes = Uint8Array.from(atob(png), (char) => char.charCodeAt(0));
				setFile(new File([bytes], "browser.png", { type: "image/png" }));
			})
			.catch((reason) => {
				if (live) setError(String(reason));
			});
		return () => {
			live = false;
		};
	}, [request]);
	useEffect(() => {
		if (!file) {
			setSource("");
			return;
		}
		const href = URL.createObjectURL(file);
		setSource(href);
		return () => URL.revokeObjectURL(href);
	}, [file]);

	async function perform(work: () => Promise<void>) {
		setBusy(true);
		setError("");
		setNote("");
		try {
			await work();
		} catch (reason) {
			setError(String(reason));
		} finally {
			setBusy(false);
		}
	}
	function drag(event: PointerEvent<HTMLImageElement>, end = false) {
		if (!start.current || !selecting) return;
		const from = start.current;
		const to = locationInImage(event);
		const rect = {
			x: Math.min(from.x, to.x),
			y: Math.min(from.y, to.y),
			width: Math.abs(to.x - from.x),
			height: Math.abs(to.y - from.y),
		};
		setRegion(rect);
		if (!end) return;
		start.current = null;
		setRegion(undefined);
		if (rect.width < 2 || rect.height < 2) return;
		const image = event.currentTarget;
		void perform(async () => {
			const result = await crop(image, rect);
			setSize(undefined);
			setFile(new File([result], "browser.png", { type: "image/png" }));
			setSelecting(false);
		});
	}
	function comparison() {
		return contactSheet([
			{ src: baseline, label: "Before" },
			{ src: source, label: "After" },
		]);
	}
	const ready = file && size && source && !selecting && !busy;
	return (
		<dialog
			ref={dialog}
			className={styles.capture}
			aria-label="Screenshot"
			onCancel={(e) => {
				e.preventDefault();
				if (!busy) close();
			}}
		>
			<div className={styles.panelHead}>
				{(["Viewport", "Full page", "Region"] as const).map((item) => (
					<button
						type="button"
						key={item}
						aria-pressed={mode === item}
						disabled={busy}
						onClick={() => refresh({ mode: item })}
					>
						{item}
					</button>
				))}
				<span className={styles.space} />
				<IconAction label="Retake screenshot" disabled={busy} onClick={() => refresh({ mode })}>
					<RefreshIcon />
				</IconAction>
				<IconAction label="Close screenshot" disabled={busy} onClick={close}>
					<CloseIcon />
				</IconAction>
			</div>
			<div className={styles.preview} data-full={mode === "Full page" && !compare} data-comparing={compare}>
				{compare && (
					<figure className={ui.before}>
						<figcaption>Before</figcaption>
						<img src={baseline} alt="Before changes" />
					</figure>
				)}
				{source ? (
					<div className={styles.paper}>
						{compare && <div className={ui.after}>After</div>}
						<img
							src={source}
							alt="Screenshot preview"
							draggable={false}
							data-selecting={selecting}
							onLoad={(e) =>
								setSize({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })
							}
							onPointerDown={(event) => {
								if (!selecting || !size || busy || event.button !== 0) return;
								event.currentTarget.setPointerCapture(event.pointerId);
								start.current = locationInImage(event);
							}}
							onPointerMove={(event) => drag(event)}
							onPointerUp={(event) => drag(event, true)}
							onPointerCancel={() => {
								start.current = null;
								setRegion(undefined);
							}}
						/>
						{region && size && <div className={styles.region} style={bounds(region, size)} />}
					</div>
				) : (
					!error && <span>Capturing…</span>
				)}
			</div>
			<div className={ui.compare}>
				<Button
					density="compact"
					hierarchy="tertiary"
					disabled={!ready}
					onClick={() => {
						keep(file);
						toggle(false);
						setNote("Before saved for this tab");
					}}
				>
					{before ? "Replace before" : "Keep as before"}
				</Button>
				{before && (
					<>
						<Button
							density="compact"
							hierarchy="secondary"
							disabled={!ready || !baseline}
							onClick={() => toggle(!compare)}
						>
							{compare ? "Single view" : "Compare"}
						</Button>
						<Button
							density="compact"
							hierarchy="tertiary"
							disabled={busy}
							onClick={() => {
								toggle(false);
								keep();
							}}
						>
							Discard before
						</Button>
					</>
				)}
			</div>
			<div className={styles.captureFoot}>
				{error && <div role="alert">{error}</div>}
				<output>
					{selecting
						? "Drag over the preview to select a region"
						: note || (size && `PNG · ${size.width} × ${size.height}`)}
				</output>
				<textarea
					aria-label="Screenshot message"
					placeholder="Ask Pi about this screenshot…"
					rows={2}
					value={message}
					disabled={busy}
					onChange={(event) => setMessage(event.target.value)}
				/>
				<div className={styles.captureActions}>
					<Button
						density="compact"
						hierarchy="secondary"
						disabled={!ready}
						onClick={() =>
							void perform(async () => {
								if (!navigator.clipboard?.write || !window.ClipboardItem)
									throw new Error("Clipboard unavailable. Save the PNG instead.");
								await navigator.clipboard.write([
									new ClipboardItem({ "image/png": compare ? comparison() : file! }),
								]);
								setNote("Copied to clipboard");
							})
						}
					>
						Copy
					</Button>
					<Button
						density="compact"
						hierarchy="secondary"
						disabled={!ready}
						onClick={() =>
							void perform(async () => {
								const link = document.createElement("a");
								const href = compare ? URL.createObjectURL(await comparison()) : source;
								link.href = href;
								link.download = compare ? "comparison.png" : "browser.png";
								link.click();
								if (compare) setTimeout(() => URL.revokeObjectURL(href), 30000);
							})
						}
					>
						Save PNG
					</Button>
					<span className={styles.space} />
					<Button
						density="compact"
						hierarchy="primary"
						disabled={!ready}
						onClick={() =>
							void perform(async () => {
								if (compare)
									await send(
										await comparison(),
										message.trim() ||
											"Compare these before and after screenshots. Identify visual changes and likely regressions.",
									);
								else await send(file!, message);
								close();
							})
						}
					>
						{compare ? "Send comparison" : "Send to Chat"}
					</Button>
				</div>
			</div>
		</dialog>
	);
}
