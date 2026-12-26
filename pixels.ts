import type { Region } from "./protocol.ts";
import { type Delta, type Difference, delta, maxPixels, type Pixels } from "./visual-diff.ts";

export async function loadImage(src: string) {
	const image = new Image();
	image.src = src;
	await image.decode();
	return image;
}

function read(image: HTMLImageElement): Pixels {
	const { naturalWidth: width, naturalHeight: height } = image;
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext("2d", { willReadFrequently: true });
	if (!context) throw new Error("Image comparison unavailable.");
	context.drawImage(image, 0, 0);
	return { width, height, data: context.getImageData(0, 0, width, height).data };
}

export async function comparePictures(before: string, after: string): Promise<Delta> {
	const [a, b] = await Promise.all([loadImage(before), loadImage(after)]);
	const width = Math.max(a.naturalWidth, b.naturalWidth);
	const height = Math.max(a.naturalHeight, b.naturalHeight);
	if (width * height > maxPixels)
		return {
			width,
			height,
			before: { width: a.naturalWidth, height: a.naturalHeight },
			after: { width: b.naturalWidth, height: b.naturalHeight },
		};
	return delta(read(a), read(b));
}

/** Paints changed pixels over a picture, with a frame around each area so that a single pixel is found too. */
export function paintChanges(canvas: HTMLCanvasElement, { width, height }: Delta, { mask, regions }: Difference) {
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext("2d");
	if (!context) return;
	const image = context.createImageData(width, height);
	const pixels = new Uint32Array(image.data.buffer);
	// Not a theme colour: it lies on the page's own colours. Little endian, so alpha, blue, green, red.
	for (let i = 0; i < mask.length; i++) if (mask[i] === 1) pixels[i] = 0xa0_80_00_ff;
	context.putImageData(image, 0, 0);
	context.lineJoin = "round";
	const line = Math.max(2, Math.round(width / 500));
	for (const region of regions) {
		// The white edge keeps the frame visible where the dimmed page is as bright as the frame itself.
		context.strokeStyle = "#fff";
		context.lineWidth = line + 2;
		frame(context, region);
		context.strokeStyle = "#ff0080";
		context.lineWidth = line;
		frame(context, region);
	}
}

function frame(context: CanvasRenderingContext2D, { x, y, width, height }: Region) {
	context.strokeRect(x - 3, y - 3, width + 6, height + 6);
}

export function changesOverlay(delta: Delta, difference: Difference) {
	const canvas = document.createElement("canvas");
	paintChanges(canvas, delta, difference);
	return canvas;
}
