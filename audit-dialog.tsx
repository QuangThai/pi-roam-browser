import { Button } from "@earendil-works/elanor-react";
import { CloseIcon } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import s from "./audit.module.css";
import { IconAction } from "./controls.tsx";
import ui from "./experience.module.css";
import type { AuditFinding, AuditReport } from "./protocol.ts";
import { copyText } from "./style-utils.ts";
import type { Run } from "./use-browser.ts";

type Props = {
	tab: string;
	url: string;
	run: Run;
	human: boolean;
	close: () => void;
	send: (text: string) => Promise<boolean>;
};
const levels = ["critical", "serious", "moderate", "minor", "unknown"];
function summary(report: AuditReport) {
	const lines = (rows: AuditFinding[]) =>
		rows
			.map(
				(r) =>
					`- ${r.id} (${r.impact}) · ${r.count} ${r.count === 1 ? "element" : "elements"} · ${r.tags.join(", ")}`,
			)
			.join("\n") || "None";
	return `Accessibility audit with axe-core ${report.version}. WCAG A/AA automated checks, main document only. ${report.passed} rules passed.
Violations
${lines(report.violations)}
Manual review
${lines(report.incomplete)}`;
}

export function AuditDialog({ tab, url, run, human, close, send }: Props) {
	const ref = useRef<HTMLDialogElement>(null);
	const [report, setReport] = useState<AuditReport>();
	const [busy, setBusy] = useState(true);
	const [manual, review] = useState(false);
	const [impact, filter] = useState("");
	const [notice, say] = useState("");
	const [draft, write] = useState("");
	const [sending, pending] = useState(false);
	const [revision, bump] = useState(0);
	useLayoutEffect(() => {
		const node = ref.current!;
		node.showModal();
		return () => node.close();
	}, []);
	async function scan() {
		setBusy(true);
		say("");
		filter("");
		review(false);
		try {
			const { audit } = await run({ action: "audit", tab, url });
			if (!audit) throw new Error();
			if (report) {
				const old = new Set(report.violations.map((r) => r.id));
				const added = audit.violations.filter((r) => !old.has(r.id)).length;
				say(
					`Rechecked · ${added} new rules failing · ${old.size + added - audit.violations.length} no longer failing`,
				);
			}
			setReport(audit);
		} catch {
			setReport(undefined);
			say("Could not audit this page. Wait until it loads and retry.");
		} finally {
			setBusy(false);
		}
	}
	const initialScan = useEffectEvent(scan);
	useEffect(() => {
		void initialScan();
	}, []);
	const rows = (manual ? report?.incomplete : report?.violations) ?? [];
	const visible = rows
		.filter((r) => !impact || r.impact === impact)
		.sort((a, b) => levels.indexOf(a.impact) - levels.indexOf(b.impact));
	async function submit() {
		pending(true);
		try {
			if (await send(draft)) {
				close();
				return;
			}
			say("Could not send the report.");
		} finally {
			pending(false);
		}
	}
	return (
		<dialog ref={ref} className={`${ui.dialog} ${s.audit}`} aria-label="Accessibility audit" onCancel={close}>
			<header>
				<strong>Accessibility audit</strong>
				<IconAction label="Close audit" onClick={close}>
					<CloseIcon />
				</IconAction>
			</header>
			<div className={ui.content} key={revision} aria-busy={busy}>
				{busy ? (
					<output>Checking the current page…</output>
				) : (
					report &&
					(draft ? (
						<>
							<p>Pi receives rule names and counts. Page addresses, selectors and HTML are excluded.</p>
							<textarea aria-label="Audit request" readOnly value={draft} />
						</>
					) : (
						<>
							<div className={s.tally}>
								<button
									type="button"
									aria-pressed={!manual}
									onClick={() => {
										review(false);
										filter("");
									}}
								>
									Violations <b>{report.violations.length}</b>
								</button>
								<button
									type="button"
									aria-pressed={manual}
									onClick={() => {
										review(true);
										filter("");
									}}
								>
									Manual review <b>{report.incomplete.length}</b>
								</button>
								<span>
									Passed <b>{report.passed}</b>
								</span>
							</div>
							<div className={s.filter}>
								<label>
									Impact{" "}
									<select value={impact} onChange={(e) => filter(e.target.value)}>
										<option value="">All</option>
										{levels.map((level) => (
											<option value={level} key={level}>
												{level}
											</option>
										))}
									</select>
								</label>
								<small>axe-core {report.version}</small>
							</div>
							{manual && <p>These rules need a person to verify the result.</p>}
							{!visible.length && (
								<p>
									{impact
										? "No rules match this impact."
										: manual
											? "No checks flagged for manual review."
											: "No automated violations found."}
								</p>
							)}
							{visible.map((r) => (
								<details className={s.rule} key={r.id}>
									<summary>
										<span data-impact={r.impact}>{r.impact}</span>
										{r.help}
									</summary>
									<div className={s.meta}>
										{r.id} · {r.count} {r.count === 1 ? "element" : "elements"}{" "}
										{r.tags.map((tag) => ` · WCAG ${tag.slice(4).split("").join(".")}`)}
									</div>
									{r.examples.map(({ target, fix }, i) => (
										<div key={`${i}-${target}`} className={s.example}>
											<code>{target}</code>
											<div>{fix}</div>
										</div>
									))}
									{r.count > r.examples.length && (
										<small>Showing the first {r.examples.length} elements.</small>
									)}
								</details>
							))}
							<div className={s.note}>
								Automated WCAG A/AA checks cover the main document only. Verify keyboard and screen reader
								behavior manually.
							</div>
						</>
					))
				)}
			</div>
			<footer>
				{notice && <output className={s.notice}>{notice}</output>}
				{draft ? (
					<>
						<Button density="compact" hierarchy="tertiary" disabled={sending} onClick={() => write("")}>
							Back
						</Button>
						<Button
							density="compact"
							hierarchy="primary"
							disabled={sending || human}
							onClick={() => void submit()}
						>
							Send to Pi
						</Button>
					</>
				) : (
					<>
						<Button
							density="compact"
							hierarchy="tertiary"
							disabled={busy}
							onClick={() => {
								bump((n) => n + 1);
								void scan();
							}}
						>
							{report ? "Recheck" : "Retry"}
						</Button>
						{report && !busy && (
							<>
								<Button
									density="compact"
									hierarchy="tertiary"
									onClick={() =>
										void copyText(summary(report)).then(
											() => say("Summary copied."),
											() => say("Clipboard unavailable."),
										)
									}
								>
									Copy summary
								</Button>
								<Button
									density="compact"
									hierarchy="primary"
									onClick={() => {
										say("");
										write(
											`Prioritize these findings and suggest fixes and manual verification steps. Do not change anything.\n${summary(report)}`,
										);
									}}
								>
									Review with Pi
								</Button>
							</>
						)}
					</>
				)}
				{draft && human && <small>Resume browser control before sending.</small>}
			</footer>
		</dialog>
	);
}
