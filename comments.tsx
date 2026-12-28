import { Button } from "@earendil-works/elanor-react";
import { CloseIcon } from "@earendil-works/pi-roam/v1/web";
import { useRef } from "react";
import { IconAction } from "./controls.tsx";
import styles from "./pane.module.css";
import type { Annotation, BrowserState } from "./protocol.ts";
import { bounds } from "./screen.tsx";

export type Note = {
	id: number;
	tab: string;
	annotation: Annotation;
	/** Goes to Pi by itself as soon as it is written. `resume`: Pi had the browser before, and gets it back. */
	ask?: { resume: boolean };
};

type PinProps = { note: Note; index: number; state: BrowserState; edit: () => void; selected: boolean };

export function Pin({ note, index, state, edit, selected }: PinProps) {
	const { region, scroll, url, viewport, comment } = note.annotation;
	if (
		note.tab !== state.active ||
		state.tabs.find((t) => t.id === state.active)?.url !== url ||
		viewport.width !== state.viewport.width ||
		viewport.height !== state.viewport.height
	)
		return null;
	const x = region.x + (scroll?.x ?? 0) - (state.scroll?.x ?? 0);
	const y = region.y + (scroll?.y ?? 0) - (state.scroll?.y ?? 0);
	return (
		<div className={styles.anchor} data-selected={selected} style={bounds({ ...region, x, y }, viewport)}>
			<button type="button" title={comment} aria-label={`Edit comment ${index}`} onClick={edit}>
				{index}
			</button>
		</div>
	);
}

type CommentsProps = {
	notes: Note[];
	draft: Note | undefined;
	message: string;
	sending: boolean;
	onMessage: (message: string) => void;
	onEdit: (note: Note | undefined) => void;
	onSave: (note: Note) => void;
	onDelete: (note: Note) => void;
	onSend: () => void;
};

export function Comments({
	notes,
	draft,
	message,
	sending,
	onMessage,
	onEdit,
	onSave,
	onDelete,
	onSend,
}: CommentsProps) {
	const form = useRef<HTMLFormElement>(null);
	return (
		<section className={styles.panel} aria-label="Comments">
			{draft ? (
				<form
					key={draft.id}
					ref={form}
					className={styles.compose}
					onSubmit={(event) => {
						event.preventDefault();
						const comment = String(new window.FormData(event.currentTarget).get("comment")).trim();
						if (comment) onSave({ ...draft, annotation: { ...draft.annotation, comment } });
					}}
				>
					<textarea
						ref={focus}
						name="comment"
						rows={2}
						required
						aria-label={draft.ask ? "Message about this element" : "Comment"}
						disabled={sending}
						placeholder={draft.ask ? "Ask Pi about this element…" : "Describe the change…"}
						defaultValue={draft.annotation.comment}
						onKeyDown={(event) => {
							// The IME owns Escape and Enter until composition ends.
							if (event.nativeEvent.isComposing) return;
							if (event.key === "Escape") onEdit(undefined);
							if (event.key !== "Enter" || event.shiftKey) return;
							event.preventDefault();
							form.current?.requestSubmit();
						}}
					/>
					<div className={styles.actions}>
						<Button density="compact" hierarchy="tertiary" onClick={() => onEdit(undefined)}>
							Cancel
						</Button>
						<Button density="compact" hierarchy="primary" type="submit" pending={sending}>
							{draft.ask ? "Send to Pi" : "Save comment"}
						</Button>
					</div>
				</form>
			) : (
				<>
					{!notes.length && (
						<p>
							Click an element or drag over a region to comment on it. Each comment includes a screenshot of the
							page.
						</p>
					)}
					{notes.map((note, i) => (
						<div key={note.id} className={styles.note}>
							<button type="button" title={note.annotation.url} disabled={sending} onClick={() => onEdit(note)}>
								<b>{i + 1}</b>
								<span>{note.annotation.comment}</span>
							</button>
							<IconAction label={`Delete comment ${i + 1}`} disabled={sending} onClick={() => onDelete(note)}>
								<CloseIcon />
							</IconAction>
						</div>
					))}
					{notes.length > 0 && (
						<div className={styles.compose}>
							<textarea
								rows={1}
								aria-label="Message to Pi"
								placeholder="Add a message (optional)"
								value={message}
								disabled={sending}
								onChange={(event) => onMessage(event.target.value)}
							/>
							<div className={styles.actions}>
								<Button density="compact" hierarchy="primary" pending={sending} onClick={onSend}>
									Send to Pi
								</Button>
							</div>
						</div>
					)}
				</>
			)}
		</section>
	);
}

function focus(field: HTMLTextAreaElement | null) {
	field?.focus({ preventScroll: true });
	field?.setSelectionRange(field.value.length, field.value.length);
}
