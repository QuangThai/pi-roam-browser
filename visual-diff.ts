import type { Region, Viewport } from "./protocol.ts";

/** How far each pixel moved between two pictures, 0 to 255, over the area that covers both. */
export type Delta = Viewport & {
	before: Viewport;
	after: Viewport;
	/** Missing when the pictures are too large to compare pixel by pixel. */
	values?: Uint8Array;
};
export type Pixels = Viewport & { data: Uint8ClampedArray };
export type Difference = {
	changed: number;
	compared: number;
	percent: number;
	/** The largest changed areas, in pixels of the picture. */
	regions: Region[];
	/** 1 for a changed pixel, 2 for an ignored one. */
	mask: Uint8Array;
};

export const maxPixels = 12_000_000;
const tile = 16;

/** The largest channel difference of each pixel. Pictures are never rescaled: what only one of them covers counts as changed. */
export function delta(before: Pixels, after: Pixels): Delta {
	const width = Math.max(before.width, after.width);
	const height = Math.max(before.height, after.height);
	const values = new Uint8Array(width * height).fill(255);
	const right = Math.min(before.width, after.width);
	const bottom = Math.min(before.height, after.height);
	for (let y = 0; y < bottom; y++) {
		let a = y * before.width * 4;
		let b = y * after.width * 4;
		for (let i = y * width, end = i + right; i < end; i++, a += 4, b += 4)
			values[i] = Math.max(
				Math.abs(before.data[a] - after.data[b]),
				Math.abs(before.data[a + 1] - after.data[b + 1]),
				Math.abs(before.data[a + 2] - after.data[b + 2]),
				Math.abs(before.data[a + 3] - after.data[b + 3]),
			);
	}
	return {
		width,
		height,
		before: { width: before.width, height: before.height },
		after: { width: after.width, height: after.height },
		values,
	};
}

/** Counts the pixels that moved by more than `threshold` percent. Ignored areas count neither as changed nor as compared. */
export function difference(
	{ width, height, values }: Viewport & { values: Uint8Array },
	threshold: number,
	ignore: Region[] = [],
): Difference {
	const mask = new Uint8Array(width * height);
	for (const { x, y, width: w, height: h } of ignore) {
		const left = Math.max(0, Math.floor(x));
		const right = Math.min(width, Math.ceil(x + w));
		if (right <= left) continue;
		for (let row = Math.max(0, Math.floor(y)); row < Math.min(height, Math.ceil(y + h)); row++)
			mask.fill(2, row * width + left, row * width + right);
	}
	const limit = threshold * 2.55;
	const columns = Math.ceil(width / tile);
	const tiles = new Map<number, { left: number; top: number; right: number; bottom: number; count: number }>();
	let changed = 0;
	let compared = 0;
	for (let y = 0, i = 0; y < height; y++)
		for (let x = 0; x < width; x++, i++) {
			if (mask[i]) continue;
			compared++;
			if (values[i] <= limit) continue;
			mask[i] = 1;
			changed++;
			const key = Math.floor(y / tile) * columns + Math.floor(x / tile);
			const box = tiles.get(key);
			if (!box) tiles.set(key, { left: x, top: y, right: x, bottom: y, count: 1 });
			else {
				box.left = Math.min(box.left, x);
				box.right = Math.max(box.right, x);
				box.bottom = y;
				box.count++;
			}
		}
	// Join tiles that touch, so that a changed word is one area rather than one per letter.
	const areas: { region: Region; count: number }[] = [];
	for (const [first, box] of tiles) {
		tiles.delete(first);
		const queue = [first];
		for (let key = queue.pop(); key !== undefined; key = queue.pop()) {
			const column = key % columns;
			for (const dy of [-1, 0, 1])
				for (const dx of [-1, 0, 1]) {
					if (column + dx < 0 || column + dx >= columns) continue;
					const next = key + dy * columns + dx;
					const other = tiles.get(next);
					if (!other) continue;
					tiles.delete(next);
					queue.push(next);
					box.left = Math.min(box.left, other.left);
					box.top = Math.min(box.top, other.top);
					box.right = Math.max(box.right, other.right);
					box.bottom = Math.max(box.bottom, other.bottom);
					box.count += other.count;
				}
		}
		const { left: x, top: y, right, bottom, count } = box;
		areas.push({ region: { x, y, width: right - x + 1, height: bottom - y + 1 }, count });
	}
	return {
		changed,
		compared,
		percent: compared ? (changed / compared) * 100 : 0,
		regions: areas
			.sort((a, b) => b.count - a.count)
			.slice(0, 20)
			.map((area) => area.region),
		mask,
	};
}

/** Never says 0% of a picture that changed, nor 100% of one that kept something. */
export function percentText({ changed, compared, percent }: Pick<Difference, "changed" | "compared" | "percent">) {
	if (!compared) return "Nothing compared";
	if (!changed) return "No change";
	if (percent < 0.1) return "<0.1% changed";
	if (changed < compared && percent > 99.9) return ">99.9% changed";
	return `${percent.toFixed(1)}% changed`;
}

/** The same problem in two runs, although its line, port or query moved. */
function signature(entry: string) {
	return entry
		.split("\n")[0]
		.replace(/(https?:\/\/[^\s?#)]+)[?#][^\s)]*/gi, "$1")
		.replace(/:\d+:\d+/g, "")
		.trim();
}

/** What the later run reported and the earlier one did not, once each. */
export function newEntries(before: string[], after: string[]) {
	const seen = new Set(before.map(signature));
	return after.filter((entry) => {
		const key = signature(entry);
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}
