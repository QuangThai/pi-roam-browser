import { ContextMenu, usePopup } from "@earendil-works/pi-roam/v1/web";
import {
	type KeyboardEvent,
	type MouseEvent,
	type PointerEvent,
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { usePopupContainer } from "./controls.tsx";
import styles from "./pane.module.css";
import type { Command, Point, Region, Viewport } from "./protocol.ts";
import { useShortcutMatch } from "./shortcuts.ts";

type ScreenProps = {
	frame: string;
	viewport: Viewport;
	pendingSize?: React.RefObject<Viewport | undefined>;
	mode: "annotate" | "inspect" | undefined;
	human: boolean;
	action: (command: Command) => void;
	/** Fits a page this much larger or smaller than its own size to the pane. */
	zoom: number;
	onScale: (scale: number) => void;
	/** What a right click on the page offers. With Shift the click is the page's own. */
	menu: { label: string; icon: ReactNode; pick: (at: Point) => void }[];
	/** Stands over a page with nothing on it. */
	blank: ReactNode;
	children: ReactNode;
};

/** Whether a frame is white all over: an empty tab, unless Pi has written a page of its own into it. */
function isWhite(image: HTMLImageElement) {
	const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight);
	const drawing = canvas.getContext("2d");
	if (!drawing) return false;
	drawing.drawImage(image, 0, 0);
	return drawing.getImageData(0, 0, canvas.width, canvas.height).data.every((value) => value > 250);
}

// Positions on the wire and in saved annotations are Chromium CSS pixels, not sidebar pixels.
function point(event: MouseEvent | React.WheelEvent, viewport: Viewport): Point {
	const box = event.currentTarget.getBoundingClientRect();
	function pixel(offset: number, rendered: number, actual: number) {
		return Math.max(0, Math.min(actual - 1, Math.floor((offset * actual) / rendered)));
	}
	return {
		x: pixel(event.clientX - box.left, box.width, viewport.width),
		y: pixel(event.clientY - box.top, box.height, viewport.height),
	};
}

function rectangle(a: Point, b: Point): Region {
	return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
}

export function bounds(region: Region, viewport: Viewport) {
	return {
		left: `${(100 * region.x) / viewport.width}%`,
		top: `${(100 * region.y) / viewport.height}%`,
		width: `${(100 * region.width) / viewport.width}%`,
		height: `${(100 * region.height) / viewport.height}%`,
	};
}

function keyCommand(event: KeyboardEvent): Command | undefined {
	const { key, metaKey, ctrlKey, altKey, shiftKey } = event;
	if (event.nativeEvent.isComposing || ["Shift", "Control", "Alt", "Meta", "Dead", "Process"].includes(key)) return;
	if ((metaKey || ctrlKey) && key.toLowerCase() === "v") return; // paste delivers the text
	if (!ctrlKey && !metaKey && !altKey && [...key].length === 1) return { action: "type", text: key };
	const chord = [ctrlKey && "Control", metaKey && "Meta", altKey && "Alt", shiftKey && "Shift", key];
	return { action: "key", key: chord.filter(Boolean).join("+") };
}

/** A right click, or Control and a click on a Mac. */
function opensMenu(event: MouseEvent) {
	return !event.shiftKey && (event.button === 2 || (event.ctrlKey && /Mac/.test(navigator.platform)));
}

export function Screen({
	frame,
	viewport,
	pendingSize,
	mode,
	human,
	action,
	zoom,
	onScale,
	blank,
	menu,
	children,
}: ScreenProps) {
	const stage = useRef<HTMLDivElement>(null);
	const [room, setRoom] = useState<Viewport>();
	const [white, setWhite] = useState(false);
	// A page of a fixed size shrinks to fit but is never enlarged.
	const scale = Math.min(
		Math.max(1, zoom),
		...(room ? [room.width / viewport.width, room.height / viewport.height] : []),
	);
	useEffect(() => onScale(scale), [scale, onScale]);
	// Container query lengths can resolve to zero while Pi creates the split.
	useLayoutEffect(() => {
		const observer = new ResizeObserver(([{ contentRect }]) => {
			const { width, height } = contentRect;
			if (!width || !height) return;
			setRoom({ width, height });
			if (!pendingSize) return;
			const clamp = (n: number) => Math.min(4096, Math.max(100, Math.round(n)));
			pendingSize.current = { width: clamp(width / zoom), height: clamp(height / zoom) };
		});
		observer.observe(stage.current!);
		return () => {
			observer.disconnect();
			if (pendingSize) pendingSize.current = undefined;
		};
	}, [pendingSize, zoom]);
	const isShortcut = useShortcutMatch();
	const popup = usePopup();
	const container = usePopupContainer();
	const clicked = useRef<Point>({ x: 0, y: 0 });
	const start = useRef<{ id: number; origin: Point; last: Point; button: "left" | "middle" | "right" } | null>(null);
	const [selection, setSelection] = useState<Region>();
	function pointer(event: PointerEvent<HTMLDivElement>, phase: "down" | "move" | "up") {
		if (start.current && start.current.id !== event.pointerId) return;
		if (phase === "down" && !mode && opensMenu(event)) return;
		// Hover menus and tooltips should work without seizing control from Pi.
		if (phase !== "down" && !start.current && !(human && !mode && phase === "move")) return;
		const at = point(event, viewport);
		if (phase === "down") {
			event.currentTarget.focus({ preventScroll: true });
			event.currentTarget.setPointerCapture?.(event.pointerId);
			const button = event.button === 2 ? "right" : event.button === 1 ? "middle" : "left";
			start.current = { id: event.pointerId, origin: at, last: at, button };
		}
		if (start.current) start.current.last = at;
		if (!mode) {
			const button = start.current?.button ?? "left";
			action({ action: "mouse", event: phase, ...at, button });
		} else if (mode === "inspect") {
			if (phase === "up") action({ action: "inspect", ...at });
		} else {
			const region = rectangle(start.current!.origin, at);
			if (phase === "up") {
				action({ action: "annotate", ...(region.width > 3 && region.height > 3 ? region : at) });
				setSelection(undefined);
			} else setSelection(region);
		}
		if (phase === "up") start.current = null;
	}
	return (
		<div ref={stage} className={styles.stage}>
			<div
				className={styles.screen}
				style={{
					width: viewport.width * scale,
					maxWidth: "100%",
					aspectRatio: `${viewport.width}/${viewport.height}`,
				}}
			>
				<ContextMenu.Root popup={popup}>
					<ContextMenu.Trigger
						onContextMenu={(e) => {
							e.preventDefault();
							if (mode || e.shiftKey) e.preventBaseUIHandler();
							else clicked.current = point(e, viewport);
						}}
						render={
							<div
								role="application"
								aria-label="Interactive browser"
								aria-description={mode ? undefined : "Press Escape to leave the preview."}
								// biome-ignore lint/a11y/noNoninteractiveTabindex: the streamed remote application receives keyboard input here.
								tabIndex={0}
								className={styles.input}
								data-mode={mode}
								onPointerDown={(e) => pointer(e, "down")}
								onPointerMove={(e) => pointer(e, "move")}
								onPointerUp={(e) => pointer(e, "up")}
								onPointerCancel={(e) => {
									const drag = start.current;
									if (!drag || drag.id !== e.pointerId) return;
									// A cancelled pointer may report button -1 and coordinates (0, 0).
									if (!mode) action({ action: "mouse", event: "up", ...drag.last, button: drag.button });
									start.current = null;
									setSelection(undefined);
								}}
								onWheel={(e) => {
									const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? viewport.height : 1;
									action({
										action: "scroll",
										...point(e, viewport),
										dx: e.deltaX * scale,
										dy: e.deltaY * scale,
									});
								}}
								onKeyDown={(e) => {
									// The pane's own keys go on to Pi, which runs them. Every other key is the page's.
									if (mode || isShortcut(e.nativeEvent)) return;
									// Tabbing through the pane should not take control from Pi.
									if (!human && e.key === "Tab") return;
									if (e.key === "Escape" && !e.nativeEvent.isComposing) {
										e.currentTarget.blur();
										if (!human) {
											e.preventDefault();
											e.stopPropagation();
											return;
										}
									}
									const command = keyCommand(e);
									if (command) {
										e.preventDefault();
										e.stopPropagation();
										action(command);
									}
								}}
								onPaste={(e) => {
									if (!mode) {
										e.preventDefault();
										const text = e.clipboardData.getData("text/plain");
										if (text) action({ action: "type", text });
									}
								}}
							/>
						}
					>
						<img
							alt="Browser page"
							draggable={false}
							src={`data:image/jpeg;base64,${frame}`}
							onLoad={(e) => {
								if (blank) setWhite(isWhite(e.currentTarget));
							}}
						/>
					</ContextMenu.Trigger>
					<ContextMenu.Portal container={container}>
						<ContextMenu.Positioner>
							<ContextMenu.Popup>
								{menu.map(({ label, icon, pick }) => (
									<ContextMenu.Item key={label} icon={icon} onClick={() => pick(clicked.current)}>
										{label}
									</ContextMenu.Item>
								))}
							</ContextMenu.Popup>
						</ContextMenu.Positioner>
					</ContextMenu.Portal>
				</ContextMenu.Root>
				{selection && <div className={styles.region} style={bounds(selection, viewport)} />}
				{children}
			</div>
			{white && blank}
		</div>
	);
}
