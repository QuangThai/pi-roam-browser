import styles from "./pane.module.css";
import type { AgentActivity, Viewport } from "./protocol.ts";
import { bounds } from "./screen.tsx";

const actions = {
	move: ["moving", "moved"],
	click: ["clicking", "clicked"],
	press: ["pressing", "pressed"],
	release: ["releasing", "released"],
	type: ["typing", "typed"],
	key: ["using keys", "used keys"],
	scroll: ["scrolling", "scrolled"],
	navigate: ["navigating", "navigated"],
	inspect: ["inspecting", "inspected"],
	read: ["reading", "read page"],
	capture: ["capturing", "captured"],
	upload: ["uploading", "uploaded"],
	download: ["downloading", "downloaded"],
	evaluate: ["evaluating", "evaluated"],
};

export function activityLabel({ kind, done }: AgentActivity) {
	const [doing, did] = actions[kind];
	return done ? `Pi ${did}` : `Pi is ${doing}`;
}

export function AgentOverlay({ activity, viewport }: { activity: AgentActivity; viewport: Viewport }) {
	const { point, region, kind, id, done } = activity;
	const cursor = point && point.x >= 0 && point.x < viewport.width && point.y >= 0 && point.y < viewport.height;
	return (
		<div className={styles.agentOverlay} data-pi-action={kind} aria-hidden="true">
			{region && <div className={styles.agentTarget} style={bounds(region, viewport)} />}
			{cursor && (
				<div
					className={styles.agentPointer}
					style={{ left: `${(100 * point.x) / viewport.width}%`, top: `${(100 * point.y) / viewport.height}%` }}
				>
					{done && kind === "click" && <span key={id} className={styles.ripple} />}
					<svg width="19" height="23" viewBox="0 0 19 23" focusable="false">
						<title>Pi</title>
						<path
							d="M1 1 17 13 10 14 14 21 10 22 6 15 1 20Z"
							fill="currentColor"
							stroke="white"
							strokeWidth="1.5"
							strokeLinejoin="round"
						/>
					</svg>
					<b data-left={point.x > viewport.width * 0.82} data-above={point.y > viewport.height * 0.8}>
						Pi
					</b>
				</div>
			)}
		</div>
	);
}
