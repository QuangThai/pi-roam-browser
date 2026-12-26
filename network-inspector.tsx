import { Button } from "@earendil-works/elanor-react";
import { useState } from "react";
import ui from "./experience.module.css";
import { curlCommand, timingRows } from "./network-view.ts";
import type { NetworkDetail, RequestTiming } from "./protocol.ts";
import { copyText } from "./style-utils.ts";

export function Waterfall({ timing, start, span }: { timing: RequestTiming; start: number; span: number }) {
	const { firstByte, total } = timing;
	const end = total ?? firstByte;
	if (end === undefined) return null;
	return (
		<span
			className={ui.waterfall}
			title={`Start +${Math.round(timing.start - start)} ms · ${total === undefined ? "First byte" : "Total"} ${end} ms`}
		>
			<span>
				<i style={{ left: `${(100 * (timing.start - start)) / span}%`, width: `${(100 * end) / span}%` }}>
					<b style={{ width: `${Math.min(100, (100 * (firstByte ?? end)) / (end || 1))}%` }} />
				</i>
			</span>
			<span>
				{total === undefined ? "≥ " : ""}
				{end} ms
			</span>
		</span>
	);
}

function Tree({ name, value, query, level = 0 }: { name: string; value: unknown; query: string; level?: number }) {
	const match = name.toLowerCase().includes(query);
	if (!match && !JSON.stringify(value).toLowerCase().includes(query)) return null;
	if (!value || typeof value !== "object")
		return (
			<div>
				<b>{name}</b> {JSON.stringify(value)}
			</div>
		);
	const items = Object.entries(value);
	return (
		<details open={level < 2 || !!query}>
			<summary>
				{name} {Array.isArray(value) ? `[${items.length}]` : `{${items.length}}`}
			</summary>
			{items.map(([key, child]) => (
				<Tree key={key} name={key} value={child} query={match ? "" : query} level={level + 1} />
			))}
		</details>
	);
}

function JsonBlock({ label, text }: { label: string; text: string }) {
	const [filter, setFilter] = useState("");
	const [notice, setNotice] = useState("");
	let data: unknown;
	try {
		data = JSON.parse(text);
	} catch {
		return (
			<>
				<h4>{label}</h4>
				<pre>{text}</pre>
			</>
		);
	}
	const query = filter.trim().toLowerCase();
	return (
		<section className={ui.json}>
			<h4>{label}</h4>
			<div className={ui.options}>
				<input
					type="search"
					placeholder="Find key or value"
					aria-label={`Search ${label}`}
					value={filter}
					onChange={(e) => setFilter(e.target.value)}
				/>
				<Button
					density="compact"
					hierarchy="secondary"
					onClick={() =>
						void copyText(text).then(
							() => setNotice("Copied"),
							(e) => setNotice(String(e)),
						)
					}
				>
					Copy JSON
				</Button>
				<output>{notice}</output>
			</div>
			{text.toLowerCase().includes(query) ? (
				<Tree key={query} name="$" value={data} query={query} />
			) : (
				<p>No matches.</p>
			)}
		</section>
	);
}

export function RequestInspector({ detail }: { detail: NetworkDetail }) {
	const [notice, setNotice] = useState("");
	const command = curlCommand(detail);
	const timings = timingRows(detail.timing);
	return (
		<>
			<h4>Timing</h4>
			{timings.length ? (
				<dl className={ui.timings}>
					{timings.map(([name, ms]) => (
						<div key={name}>
							<dt>{name}</dt>
							<dd>{ms} ms</dd>
						</div>
					))}
				</dl>
			) : (
				<p>Timing unavailable.</p>
			)}
			{command && (
				<>
					<Button
						density="compact"
						hierarchy="secondary"
						onClick={() =>
							void copyText(command).then(
								() => setNotice("Copied"),
								(e) => setNotice(String(e)),
							)
						}
					>
						Copy as cURL
					</Button>{" "}
					<output>{notice}</output>
					<p>POSIX shell · Query and credentials omitted. Review the masked payload before running.</p>
				</>
			)}
			<h4>Request headers</h4>
			<pre>{JSON.stringify(detail.request, null, 2)}</pre>
			<JsonBlock label="Request payload" text={detail.payload} />
			<h4>Response headers</h4>
			<pre>{JSON.stringify(detail.response, null, 2)}</pre>
			<JsonBlock label="Response body" text={detail.body} />
		</>
	);
}
