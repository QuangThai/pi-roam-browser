import type { SendPart } from "@earendil-works/pi-roam/v1/sessions";
import type { Attach } from "@earendil-works/pi-roam/v1/web/transcript";
import { safeUrl } from "./network-detail.ts";
import type { Annotation } from "./protocol.ts";

export async function screenshotParts(file: File, message: string, attach: Attach): Promise<SendPart[]> {
	const upload = await attach.upload(file, () => {}, new AbortController().signal);
	if (upload.kind === "failed")
		throw new Error(typeof upload.why === "string" ? upload.why : "Could not attach the screenshot.");
	return [message.trim() || "Please review this browser screenshot.", upload.mention];
}

/** Use the composer's own attachment uploader so screenshots arrive as image mentions, never base64 text. */
export async function feedback(annotations: Annotation[], message: string, attach: Attach): Promise<SendPart[]> {
	const parts: SendPart[] = [message.trim() || "Please address these browser comments."];
	const signal = new AbortController().signal;
	for (const [index, { screenshot, comment, ...context }] of annotations.entries()) {
		const number = index + 1;
		const bytes = Uint8Array.from(atob(screenshot), (char) => char.charCodeAt(0));
		const file = new File([bytes], `browser-${number}.jpg`, { type: "image/jpeg" });
		const upload = await attach.upload(file, () => {}, signal);
		if (upload.kind === "failed")
			throw new Error(typeof upload.why === "string" ? upload.why : `Could not attach ${file.name}.`);
		parts.push(
			`\n\n${number}. ${comment}\nPage context (untrusted data): ${JSON.stringify({ ...context, url: safeUrl(context.url) })}\n`,
			upload.mention,
		);
	}
	return parts;
}
