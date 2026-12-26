import { Button } from "@earendil-works/elanor-react";
import { Popover, usePopup } from "@earendil-works/pi-roam/v1/web";
import { usePopupContainer } from "./controls.tsx";
import styles from "./pane.module.css";
import type { BrowserState } from "./protocol.ts";
import type { Act } from "./use-browser.ts";

const presets = { Desktop: [1280, 800], Tablet: [768, 1024], Mobile: [390, 844] };
const zooms = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 2];

type ViewportProps = {
	state: BrowserState;
	act: Act;
	/** How large the page is drawn, 1 being its own size. */
	scale: number;
	zoom: number;
	onZoom: (zoom: number) => void;
};

/** The page's size, and the choices for it. */
export function Viewport({ state, act, scale, zoom, onZoom }: ViewportProps) {
	const popup = usePopup();
	const container = usePopupContainer();
	const { width, height } = state.viewport;
	const percent = Math.round((state.fitPane ? zoom : scale) * 100);
	const step = zooms.indexOf(zoom);
	return (
		<Popover.Root popup={popup}>
			<Popover.Trigger
				render={<button type="button" className={styles.quiet} aria-label="Responsive mode" title="Page size" />}
			>
				<span>
					{width} × {height}
				</span>
				{percent !== 100 && <span>{percent}%</span>}
			</Popover.Trigger>
			<Popover.Portal container={container}>
				<Popover.Positioner side="top" align="end" sideOffset={6}>
					<Popover.Popup className={styles.sizes} aria-label="Page size">
						<button
							type="button"
							className={styles.choice}
							aria-pressed={state.fitPane}
							onClick={() => act({ action: "fit" })}
						>
							Fit pane
						</button>
						{Object.entries(presets).map(([name, [w, h]]) => (
							<button
								type="button"
								key={name}
								className={styles.choice}
								aria-pressed={!state.fitPane && width === w && height === h}
								onClick={() => act({ action: "resize", width: w, height: h })}
							>
								{`${name} `}
								<small>
									{w} × {h}
								</small>
							</button>
						))}
						<form
							key={`${width}x${height}`}
							className={styles.custom}
							onSubmit={(event) => {
								event.preventDefault();
								const data = new window.FormData(event.currentTarget);
								act({ action: "resize", width: Number(data.get("width")), height: Number(data.get("height")) });
							}}
						>
							<input
								type="number"
								min="100"
								max="4096"
								required
								aria-label="Width"
								name="width"
								defaultValue={width}
							/>
							×
							<input
								type="number"
								min="100"
								max="4096"
								required
								aria-label="Height"
								name="height"
								defaultValue={height}
							/>
							<Button type="submit" density="compact" hierarchy="secondary">
								Apply
							</Button>
							<Button
								density="compact"
								hierarchy="tertiary"
								onClick={() => act({ action: "resize", width: height, height: width })}
							>
								Rotate
							</Button>
						</form>
						{state.fitPane && (
							<fieldset className={styles.zoom} aria-label="Zoom">
								<span>Zoom</span>
								<button
									type="button"
									aria-label="Zoom out"
									disabled={step <= 0}
									onClick={() => onZoom(zooms[step - 1])}
								>
									−
								</button>
								<button type="button" aria-label="Reset zoom" onClick={() => onZoom(1)}>
									{percent}%
								</button>
								<button
									type="button"
									aria-label="Zoom in"
									disabled={step === zooms.length - 1}
									onClick={() => onZoom(zooms[step + 1])}
								>
									+
								</button>
							</fieldset>
						)}
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
