import { Button } from "@earendil-works/elanor-react";
import { useState } from "react";
import styles from "./pane.module.css";
import type { Inspection, Point } from "./protocol.ts";
import type { Run } from "./use-browser.ts";

export async function copyText(text: string) {
	if (!navigator.clipboard?.writeText) throw new Error("Clipboard access requires a secure connection.");
	await navigator.clipboard.writeText(text);
}

function color(value: string) {
	const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(value);
	if (!rgb) return value === "rgba(0, 0, 0, 0)" ? "transparent" : value;
	return (
		"#" +
		rgb
			.slice(1)
			.map((c) => Number(c).toString(16).padStart(2, "0"))
			.join("")
			.toUpperCase()
	);
}

export type Selection = { info?: Inspection; at: Point; text: string };

type Props = {
	element: Selection;
	info: Inspection;
	tab: string;
	run: Run;
	onAsk: (at: Point, selector: string) => void;
};

export function Inspector({ element, info, tab, run, onAsk }: Props) {
	const [notice, setNotice] = useState("");
	const { styles: css, region, selector, tag, classes } = info;
	const name =
		tag +
		(selector.startsWith("#") ? selector : "") +
		(classes?.trim() ? `.${classes.trim().split(/\s+/).join(".")}` : "");
	const rows = [
		["Background", color(css["background-color"])],
		["Text", color(css.color)],
		["Font", css["font-family"]],
		["Size / line", `${css["font-size"]} / ${css["line-height"]}`],
		["Weight", css["font-weight"]],
		["Padding", css.padding],
		["Margin", css.margin],
		["Radius", css["border-radius"]],
		["Border", css.border],
		["Layout", `${css.display} / ${css.position}`],
		["Gap", css.gap],
	];
	async function copy(kind: "CSS" | "HTML" | "selector") {
		try {
			let text = selector;
			if (kind === "CSS")
				text = `${selector} {\n${Object.entries(css)
					.filter(([, v]) => v)
					.map(([k, v]) => `  ${k}: ${v};`)
					.join("\n")}\n}`;
			if (kind === "HTML") {
				const reply = await run({ action: "elementHTML", tab, ...element.at, selector });
				if (typeof reply.result !== "string") throw new Error("HTML unavailable");
				text = reply.result;
			}
			await copyText(text);
			setNotice(`Copied ${kind}`);
		} catch (e) {
			setNotice(String(e));
		}
	}
	return (
		<>
			<div className={styles.identity}>
				<button
					type="button"
					title={`Copy selector: ${selector}`}
					aria-label="Copy selector"
					onClick={() => void copy("selector")}
				>
					{name}
				</button>
				<span>
					{Math.round(region.width)} × {Math.round(region.height)}
				</span>
			</div>
			<dl className={styles.properties}>
				{rows.map(([label, value], index) => (
					<div key={label}>
						<dt>{label}</dt>
						<dd>
							{index < 2 && <i aria-hidden="true" style={{ backgroundColor: value }} />}
							{value}
						</dd>
					</div>
				))}
			</dl>
			<div className={styles.devActions}>
				{notice && <output>{notice}</output>}
				<Button density="compact" hierarchy="tertiary" onClick={() => void copy("CSS")}>
					Copy CSS
				</Button>
				<Button density="compact" hierarchy="tertiary" onClick={() => void copy("HTML")}>
					Copy HTML
				</Button>
				<span className={styles.space} />
				<Button density="compact" hierarchy="primary" onClick={() => onAsk(element.at, selector)}>
					Ask Pi
				</Button>
			</div>
		</>
	);
}
