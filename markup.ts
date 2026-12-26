import type { Point, Region } from "./protocol.ts";

export const tools = ["Arrow", "Box", "Pen", "Highlight", "Text", "Number", "Redact", "Crop"] as const;
export type Tool = (typeof tools)[number];
export type Mark = { tool: Tool; points: Point[]; color: string; weight: number; text: string };
export function rectangle(a: Point, b: Point): Region {
	return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
}
export function area(m: Mark) {
	return rectangle(m.points[0], m.points[m.points.length - 1]);
}
export function visibleArea(original: Region, marks: Mark[]) {
	const crop = marks.findLast((m) => m.tool === "Crop");
	return crop ? area(crop) : original;
}
export function position(x: number, y: number, box: Region, crop: Region): Point {
	const pixel = (v: number, start: number, length: number, scale: number) =>
		Math.round(Math.max(0, Math.min(1, (v - start) / length)) * scale);
	return { x: crop.x + pixel(x, box.x, box.width, crop.width), y: crop.y + pixel(y, box.y, box.height, crop.height) };
}
export function paint(ctx: CanvasRenderingContext2D, m: Mark) {
	const { color, weight: w, points, tool, text } = m;
	const a = points[0],
		b = points[points.length - 1];
	const { x, y, width, height } = area(m);
	ctx.save();
	ctx.fillStyle = ctx.strokeStyle = color;
	ctx.lineWidth = w;
	ctx.lineCap = ctx.lineJoin = "round";
	ctx.beginPath();
	switch (tool) {
		case "Pen":
			ctx.moveTo(a.x, a.y);
			for (const p of points) ctx.lineTo(p.x, p.y);
			ctx.stroke();
			break;
		case "Arrow": {
			const angle = Math.atan2(b.y - a.y, b.x - a.x);
			const len = Math.min(w * 5, Math.hypot(b.y - a.y, b.x - a.x) * 0.6);
			ctx.moveTo(a.x, a.y);
			ctx.lineTo(b.x, b.y);
			for (const delta of [-0.52, 0.52]) {
				ctx.moveTo(b.x, b.y);
				ctx.lineTo(b.x - len * Math.cos(angle + delta), b.y - len * Math.sin(angle + delta));
			}
			ctx.stroke();
			break;
		}
		case "Box":
			ctx.strokeRect(x, y, width, height);
			break;
		case "Highlight":
			ctx.globalAlpha = 0.38;
			ctx.fillRect(x, y, width, height);
			break;
		case "Redact":
			ctx.fillStyle = "#111318";
			ctx.fillRect(x, y, width, height);
			break;
		case "Text":
		case "Number": {
			const size = 12 + w * 3;
			ctx.font = `600 ${size}px system-ui, sans-serif`;
			ctx.textBaseline = "middle";
			if (tool === "Number") {
				ctx.arc(a.x, a.y, Math.max(size * 0.85, ctx.measureText(text).width / 2 + 5), 0, Math.PI * 2);
				ctx.fill();
				ctx.strokeStyle = "white";
				ctx.lineWidth = 2;
				ctx.stroke();
				ctx.textAlign = "center";
				ctx.fillStyle = ["#ffd43b", "#ffffff"].includes(color) ? "#111318" : "white";
			} else {
				ctx.strokeStyle = ["#ffd43b", "#ffffff"].includes(color) ? "#111318" : "white";
				ctx.lineWidth = 3;
				ctx.strokeText(text, a.x, a.y);
			}
			ctx.fillText(text, a.x, a.y);
			break;
		}
		case "Crop":
			ctx.setLineDash([6, 4]);
			ctx.lineWidth = 2;
			ctx.strokeStyle = "#1674fa";
			ctx.strokeRect(x, y, width, height);
	}
	ctx.restore();
}

export function render(
	canvas: HTMLCanvasElement,
	image: HTMLImageElement,
	region: Region,
	marks: Mark[],
	draft?: Mark,
) {
	const { x, y, width, height } = region;
	if (canvas.width !== width) canvas.width = width;
	if (canvas.height !== height) canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("Image editor unavailable.");
	ctx.clearRect(0, 0, width, height);
	ctx.drawImage(image, x, y, width, height, 0, 0, width, height);
	ctx.save();
	ctx.translate(-x, -y);
	for (const mark of marks) if (mark.tool !== "Crop") paint(ctx, mark);
	if (draft) paint(ctx, draft);
	ctx.restore();
}
