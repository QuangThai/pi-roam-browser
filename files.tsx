import { Button } from "@earendil-works/elanor-react";
import { CloseIcon } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { IconAction } from "./controls.tsx";
import styles from "./pane.module.css";
import type { Act } from "./use-browser.ts";

export function Files({ act, onClose }: { act: Act; onClose: () => void }) {
	const [direction, setDirection] = useState<"upload" | "download">("upload");
	const [success, setSuccess] = useState(false);
	return (
		<section className={styles.panel} aria-label="File transfer">
			<div className={styles.panelHead}>
				<strong>File transfer</strong>
				<span className={styles.space} />
				<IconAction label="Close file transfer" onClick={onClose}>
					<CloseIcon />
				</IconAction>
			</div>
			<form
				className={styles.files}
				onChange={() => setSuccess(false)}
				onSubmit={(e) => {
					e.preventDefault();
					const data = new window.FormData(e.currentTarget);
					act({ action: direction, selector: String(data.get("selector")), path: String(data.get("path")) }, () =>
						setSuccess(true),
					);
				}}
			>
				<select
					aria-label="Transfer direction"
					value={direction}
					onChange={(e) => setDirection(e.target.value === "download" ? "download" : "upload")}
				>
					<option value="upload">Upload</option>
					<option value="download">Download</option>
				</select>
				<input
					required
					aria-label="Selector"
					name="selector"
					placeholder={direction === "upload" ? "File input selector" : "Download link selector"}
				/>
				<input required aria-label="Project path" name="path" placeholder="Project-relative path" />
				<div className={styles.actions}>
					{success && <output>Done</output>}
					<Button density="compact" hierarchy="primary" type="submit">
						Transfer
					</Button>
				</div>
			</form>
		</section>
	);
}
