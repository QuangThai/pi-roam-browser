import { Button } from "@earendil-works/elanor-react";
import { useState } from "react";
import { LiveCSS } from "./live-css.tsx";
import styles from "./pane.module.css";
import type { Inspection, Point, Reply } from "./protocol.ts";
import { color, copyText } from "./style-utils.ts";
import type { Run } from "./use-browser.ts";
export type Selection = { info?: Inspection; at: Point; text: string };

type Props = {
	url: string;
	onPreview: (id: string, box: Reply["preview"]) => void;
	onSend: (message: string) => Promise<boolean>;
	element: Selection;
	info: Inspection;
	tab: string;
	run: Run;
	onAsk: (at: Point, selector: string) => void;
};

export function Inspector({ element, info, tab, run, onAsk, url, onPreview, onSend }: Props) {
	const [editing, edit] = useState(false);
	const [notice, setNotice] = useState("");
	const [view, setView] = useState("Summary");
	const [filter, setFilter] = useState("");
	const extra = info.advanced;
	const { styles: css, region, selector, tag, classes } = info;
	const name =
		tag +
		(selector.startsWith("#") ? selector : "") +
		(classes?.trim() ? `.${classes.trim().split(/\s+/).join(".")}` : "");
	const summary = [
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
	const rows =
		extra && view === "Computed"
			? Object.entries(extra.computed).filter((pair) =>
					pair.join(" ").toLowerCase().includes(filter.trim().toLowerCase()),
				)
			: extra && view === "DOM"
				? [["Path", extra.path.join(" › ")], ["Selector", selector], ...Object.entries(extra.attributes)]
				: summary;
	async function copyDeclaration(key: string, value: string) {
		try {
			await copyText(`${key}: ${value};`);
			setNotice(`Copied ${key}`);
		} catch (error) {
			setNotice(String(error));
		}
	}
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
					aria-label={`Copy selector: ${name}`}
					onClick={() => void copy("selector")}
				>
					{name}
				</button>
				<span className={styles.space} />
				<span>
					{Math.round(region.width)} × {Math.round(region.height)}
				</span>
				{info.selection && (
					<Button density="compact" hierarchy="secondary" onClick={() => edit(!editing)}>
						{editing ? "Done" : "Edit CSS"}
					</Button>
				)}
			</div>
			{editing && info.selection ? (
				<LiveCSS {...{ tab, run, info, url, onSend, onPreview, selection: info.selection }} />
			) : (
				<>
					{extra && (
						<div className={`${styles.filters} ${styles.inspectorTabs}`}>
							{["Summary", "Box model", "Computed", "DOM"].map((label) => (
								<button
									type="button"
									key={label}
									className={styles.choice}
									aria-pressed={view === label}
									onClick={() => {
										setView(label);
										setNotice("");
									}}
								>
									{label}
								</button>
							))}
							{view === "Computed" && (
								<input
									type="search"
									style={{ flexBasis: 120 }}
									aria-label="Filter computed styles"
									placeholder="Property or value"
									value={filter}
									onChange={(e) => setFilter(e.target.value)}
								/>
							)}
						</div>
					)}
					{extra && view === "Box model" ? (
						<BoxModel css={extra.computed} />
					) : rows.length === 0 ? (
						<p>No matching styles.</p>
					) : (
						<section
							key={view}
							aria-label={`${view} properties`}
							className={styles.propertyList}
							tabIndex={view === "Computed" ? undefined : 0}
						>
							<dl className={styles.properties}>
								{rows.map(([label, value], index) => (
									<div key={label}>
										<dt>{label}</dt>
										<dd>
											{view === "Summary" && index < 2 && (
												<i aria-hidden="true" style={{ backgroundColor: value }} />
											)}
											{view === "Computed" ? (
												<button
													type="button"
													className={styles.declaration}
													title={`Copy ${label}`}
													onClick={() => void copyDeclaration(label, value)}
												>
													{value}
												</button>
											) : (
												value
											)}
										</dd>
									</div>
								))}
							</dl>
						</section>
					)}
					<div className={`${styles.devActions} ${styles.toolActions}`}>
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
			)}
		</>
	);
}

function BoxModel({ css }: { css: Record<string, string> }) {
	function edge(layer: string, side: string) {
		return css[`${layer}-${side}${layer === "border" ? "-width" : ""}`];
	}
	function dimension(axis: string, sides: string[]) {
		if (!css[axis]?.endsWith("px")) return "auto";
		let size = Number.parseFloat(css[axis]);
		if (css["box-sizing"] === "border-box") {
			for (const side of sides)
				for (const layer of ["border", "padding"]) size -= Number.parseFloat(edge(layer, side));
		}
		return Number(Math.max(0, size).toFixed(2));
	}
	const layers = ["padding", "border", "margin"];
	const sides = ["top", "right", "bottom", "left"];
	const content = `${dimension("width", ["left", "right"])} × ${dimension("height", ["top", "bottom"])}`;
	let diagram = <strong title="Content width × height">{content}</strong>;
	for (const layer of layers) {
		diagram = (
			<div className={styles.boxLayer} data-layer={layer}>
				<span>{layer}</span>
				{sides.map((side) => (
					<span key={side} style={{ gridArea: side }} title={`${layer} ${side}`}>
						{edge(layer, side)?.replace(/px$/, "")}
					</span>
				))}
				{diagram}
			</div>
		);
	}
	return (
		// biome-ignore lint/a11y/noNoninteractiveTabindex: the scrollable diagram has no interactive descendants.
		<section className={styles.boxModel} aria-label="Box measurements" tabIndex={0}>
			{diagram}
			<table className={styles.boxValues}>
				<caption>
					Content <strong>{content}</strong>
				</caption>
				<thead>
					<tr>
						<th scope="col">Layer</th>
						{sides.map((side) => (
							<th key={side} scope="col">
								{side}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{layers.map((layer) => (
						<tr key={layer}>
							<th scope="row">{layer}</th>
							{sides.map((side) => (
								<td key={side}>{edge(layer, side)?.replace(/px$/, "") ?? "—"}</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
			<small>CSS pixels · {css["box-sizing"]}</small>
		</section>
	);
}
