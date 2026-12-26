import { Button, EmptyState } from "@earendil-works/elanor-react";
import { PublicIcon } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import styles from "./pane.module.css";

/** What stands where the page would be. */
export function Empty({ title, text, children }: { title: string; text?: ReactNode; children?: ReactNode }) {
	return (
		<div className={styles.empty}>
			<EmptyState.Root>
				<EmptyState.Illustration>
					<PublicIcon aria-hidden />
				</EmptyState.Illustration>
				<EmptyState.Body>
					<EmptyState.Copy>
						<EmptyState.Title level={3}>{title}</EmptyState.Title>
						{text && <EmptyState.Description>{text}</EmptyState.Description>}
					</EmptyState.Copy>
					{children && <EmptyState.Actions>{children}</EmptyState.Actions>}
				</EmptyState.Body>
			</EmptyState.Root>
		</div>
	);
}

// The ports Next.js, Vite and most other development servers start on.
const ports = [3000, 5173, 8080];

export function Start({ open }: { open: (url: string) => void }) {
	return (
		<Empty title="Open a page" text="Enter a URL above, or ask Pi to open one. A local server is one click away.">
			{ports.map((port) => (
				<Button key={port} density="compact" hierarchy="secondary" onClick={() => open(`http://localhost:${port}`)}>
					localhost:{port}
				</Button>
			))}
		</Empty>
	);
}
