import { Button } from "@earendil-works/elanor-react";
import { useState } from "react";
import styles from "./pane.module.css";
import type { PerformanceReport } from "./protocol.ts";
import { copyText } from "./style-utils.ts";
import type { Run } from "./use-browser.ts";

function Metrics({ rows }: { rows: [string, number | undefined, string?][] }) {
	return (
		<dl className={styles.profileMetrics}>
			{rows.map(([label, value, unit]) => (
				<div key={label}>
					<dt>{label}</dt>
					<dd>{value === undefined ? "—" : `${value}${unit ?? ""}`}</dd>
				</div>
			))}
		</dl>
	);
}

function Results({ report }: { report: PerformanceReport }) {
	const { recording: r } = report;
	const peak = Math.max(1, ...(r?.framesPerSecond ?? []));
	return (
		// biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard users need to scroll the metrics independently.
		<section className={styles.profile} aria-label="Performance metrics" tabIndex={0}>
			{r && (
				<>
					<strong>Animation frames per second</strong>
					<ol aria-label="Animation frames per second">
						{Object.entries(r.framesPerSecond).map(([second, count]) => (
							<li key={second} title={`Second ${Number(second) + 1}: ${count} frames`}>
								<span style={{ height: `${(count / peak) * 100}%` }} />
								{count}
							</li>
						))}
					</ol>
					<Metrics
						rows={[
							["Longest frame gap", r.maxFrameGapMs, " ms"],
							["Long tasks", r.longTasks],
							["Longest task", r.longestTaskMs, " ms"],
							["Blocking time", r.blockingMs, " ms"],
						]}
					/>
				</>
			)}
			<strong>Page load</strong>
			<Metrics
				rows={[
					["First byte", report.ttfbMs, " ms"],
					["First contentful paint", report.fcpMs, " ms"],
					["Largest contentful paint", report.lcpMs, " ms"],
					["Layout shift (CLS)", report.cls],
					["DOM ready", report.domReadyMs, " ms"],
					["Load event", report.loadMs, " ms"],
				]}
			/>
			<strong>Document and resources</strong>
			<Metrics
				rows={[
					["DOM elements", report.elements],
					["JS heap (estimate)", report.heapMiB, " MiB"],
					["Resources", report.resources],
					["Reported transfer", report.transferKiB, " KiB"],
					["Scripts", report.scripts],
					["Images", report.images],
				]}
			/>
			<small>Main document only. A dash means unavailable. Cached or cross-origin transfers may report zero.</small>
		</section>
	);
}

export function PerformancePanel({
	tab,
	run,
	onAnalyze,
}: {
	tab: string;
	run: Run;
	onAnalyze: (text: string) => void;
}) {
	const [report, setReport] = useState<PerformanceReport>();
	const [busy, setBusy] = useState<"snapshot" | "record">();
	const [notice, setNotice] = useState("");
	async function measure(record: boolean) {
		setReport(undefined);
		setBusy(record ? "record" : "snapshot");
		setNotice("");
		try {
			const result = await run({ action: "profile", tab, record });
			if (!result.profile) throw new Error("No profile available. Load a page and try again.");
			setReport(result.profile);
		} catch (error) {
			setNotice(String(error));
		} finally {
			setBusy(undefined);
		}
	}
	const text = JSON.stringify(report, null, 2);
	return (
		<>
			<div className={styles.filters}>
				<Button density="compact" hierarchy="secondary" disabled={!!busy} onClick={() => void measure(false)}>
					Snapshot
				</Button>
				<Button density="compact" hierarchy="primary" disabled={!!busy} onClick={() => void measure(true)}>
					Record 5s
				</Button>
			</div>
			{busy ? (
				<output className={styles.profile}>
					{busy === "record"
						? "Recording for 5 seconds. Scroll or interact with the page."
						: "Reading page metrics…"}
				</output>
			) : report ? (
				<Results report={report} />
			) : (
				<p>Take a snapshot of this page or record five seconds of interaction without reloading.</p>
			)}
			{(report || notice) && !busy && (
				<div className={`${styles.devActions} ${styles.toolActions}`}>
					{notice && <output>{notice}</output>}
					{report && (
						<>
							<Button
								density="compact"
								hierarchy="tertiary"
								onClick={() => {
									setReport(undefined);
									setNotice("");
								}}
							>
								Clear profile
							</Button>
							<span className={styles.space} />
							<Button
								density="compact"
								hierarchy="tertiary"
								onClick={() =>
									void copyText(text).then(
										() => setNotice("Copied"),
										(e) => setNotice(String(e)),
									)
								}
							>
								Copy JSON
							</Button>
							<Button density="compact" hierarchy="secondary" onClick={() => onAnalyze(text)}>
								Analyze with Pi
							</Button>
						</>
					)}
				</div>
			)}
		</>
	);
}
