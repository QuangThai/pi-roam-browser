import { Button } from "@earendil-works/elanor-react";
import { useState } from "react";
import { shortUrl } from "./address.ts";
import styles from "./pane.module.css";
import type { BrowserState, TabCheck } from "./protocol.ts";
import s from "./tab-checks.module.css";
import type { Run } from "./use-browser.ts";

type Props = {
	tabs: BrowserState["tabs"];
	active: string;
	human: boolean;
	run: Run;
	onSend: (text: string) => Promise<boolean>;
};
type Sample = { id: string; title: string; url: string; result: TabCheck };

function outcome(result: TabCheck) {
	if ("reason" in result) return result.reason;
	const r = result.report;
	if (!r.ready || r.incomplete) return "Incomplete";
	if (r.errors || r.failed || r.serverErrors || r.clientErrors || r.brokenImages || r.overflowPx) return "Review";
	return "Passed";
}
function metrics(result: TabCheck) {
	if ("reason" in result) return "";
	const r = result.report;
	return `Errors ${r.errors} · Failed requests ${r.failed + r.serverErrors + r.clientErrors} · Broken images ${r.brokenImages} · Overflow ${r.overflowPx}px`;
}
export function TabChecks({ tabs, active, human, run, onSend }: Props) {
	const available = tabs.filter((t) => !t.sleeping && /^https?:/.test(t.url));
	const [chosen, select] = useState([active]);
	const [samples, show] = useState<Sample[]>([]);
	const [busy, wait] = useState(false);
	const [notice, say] = useState("");
	const selected = available.filter((t) => chosen.includes(t.id));
	const stale = samples.some((row) => !available.some((t) => t.id === row.id && t.url === row.url));
	const measured = samples.filter((row) => "report" in row.result);
	const passed = samples.filter((row) => outcome(row.result) === "Passed").length;
	async function perform(work: () => Promise<void>) {
		wait(true);
		say("");
		try {
			await work();
		} catch {
			say("Could not complete this request. Check browser control and try again.");
		} finally {
			wait(false);
		}
	}
	async function check() {
		const pages = samples.length ? samples : selected;
		const targets = pages.map(({ id }) => {
			const previous = samples.find((row) => row.id === id)?.result;
			return { tab: id, pageId: previous && "report" in previous ? previous.report.pageId : undefined };
		});
		const reply = await run({ action: "checks", targets });
		if (!Array.isArray(reply.result)) throw new Error();
		const results = reply.result as TabCheck[];
		show(
			pages.map(({ id, title, url }) => ({
				id,
				title,
				url,
				result: results.find((r) => r.tab === id) ?? { tab: id, reason: "Unavailable" },
			})),
		);
	}
	async function analyze() {
		const reports = measured.map(({ result }) => result);
		const text = `Review these browser checks. Recheck only the supplied tab and pageId pairs with tools.quangthai__browser__tools__checks({targets}). Do not navigate, submit forms or change anything. Report unavailable or incomplete checks separately. Summarize likely causes and recommend the next verification step. Counts can overlap.\n${JSON.stringify(reports)}`;
		if (!(await onSend(text))) throw new Error();
		say("Sent to Pi. Follow the response in chat.");
	}
	return (
		<>
			<section className={styles.agentBody} aria-label="Tab checks" tabIndex={samples.length ? 0 : undefined}>
				{samples.length ? (
					<>
						<div className={s.head}>
							<strong>
								{passed} of {samples.length} passed
							</strong>
							<button
								className={styles.choice}
								type="button"
								disabled={busy}
								onClick={() => {
									show([]);
									say("");
								}}
							>
								Change tabs
							</button>
						</div>
						{samples.map((row) => (
							<div key={row.id} className={s.row}>
								<div className={s.head}>
									<span title={row.url}>{row.title || shortUrl(row.url)}</span>
									<strong data-status={outcome(row.result)}>{outcome(row.result)}</strong>
								</div>
								<small>{metrics(row.result)}</small>
							</div>
						))}
					</>
				) : (
					<>
						<div className={s.head}>
							<strong>Check open tabs</strong>
							<button
								type="button"
								className={styles.choice}
								disabled={busy || !available.length}
								onClick={() =>
									select(
										selected.length === Math.min(8, available.length)
											? []
											: available.slice(0, 8).map((t) => t.id),
									)
								}
							>
								{selected.length && selected.length === Math.min(8, available.length)
									? "Clear selection"
									: available.length > 8
										? "First 8"
										: "Select all"}
							</button>
						</div>
						<small>
							Check errors, failed requests, broken images and horizontal overflow without switching tabs.
						</small>
						{!available.length && <p>Open a web page to run checks.</p>}
						{available.map((t) => (
							<label className={s.option} key={t.id}>
								<input
									type="checkbox"
									checked={chosen.includes(t.id)}
									disabled={busy || (!chosen.includes(t.id) && selected.length >= 8)}
									onChange={(e) =>
										select(e.target.checked ? [...chosen, t.id] : chosen.filter((id) => id !== t.id))
									}
								/>
								<span title={t.url}>
									{t.title || shortUrl(t.url)}
									<small>{shortUrl(t.url)}</small>
								</span>
								<small>{t.id === active ? "Active" : t.group?.name}</small>
							</label>
						))}
					</>
				)}
			</section>
			<div className={`${styles.devActions} ${styles.agentActions}`}>
				{notice && <output>{notice}</output>}
				<small>
					{human
						? "Resume to run checks."
						: stale
							? "Tabs changed. Choose tabs again."
							: samples.length
								? "Pi receives metrics and IDs only."
								: `${selected.length} selected · Up to 8 loaded tabs`}
				</small>
				<span className={styles.space} />
				<Button
					density="compact"
					hierarchy={samples.length ? "tertiary" : "primary"}
					disabled={busy || human || stale || !selected.length}
					onClick={() => void perform(check)}
				>
					{busy ? "Working…" : samples.length ? "Recheck" : "Run checks"}
				</Button>
				{samples.length > 0 && (
					<Button
						density="compact"
						hierarchy="primary"
						disabled={busy || human || stale || !measured.length}
						onClick={() => void perform(analyze)}
					>
						Analyze with Pi
					</Button>
				)}
			</div>
		</>
	);
}
