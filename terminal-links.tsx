import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import type { SideCommandsProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { type RefObject, useEffect, useEffectEvent, useRef } from "react";
import { bindChatLinks } from "./chat-links.ts";
import { localLinks } from "./terminal-url.ts";
import type { Act } from "./use-browser.ts";

// Pi 1.11 draws terminal output as styled spans, without a link provider. Read only the
// logical line under the pointer. Leave the nodes intact for selection and redraws.
function linkAt(event: PointerEvent) {
	if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || !(event.target instanceof Element))
		return;
	const span = event.target.closest<HTMLElement>("[data-terminal-screen] > div:first-child > div > span");
	const row = span?.parentElement;
	const node = span?.firstChild;
	if (!span || !row || !(node instanceof Text)) return;
	let first: Element = row;
	while (first.previousElementSibling?.hasAttribute("data-wrapped")) first = first.previousElementSibling;
	let line = "";
	let offset = 0;
	for (let part: Element | null = first; part; part = part.nextElementSibling) {
		if (part === row) {
			offset = line.length;
			for (let prev = span.previousElementSibling; prev; prev = prev.previousElementSibling)
				offset += prev.textContent?.length ?? 0;
		}
		line += part.textContent;
		if (!part.hasAttribute("data-wrapped")) break;
	}
	for (const { start, end, url } of localLinks(line)) {
		const from = Math.max(0, start - offset);
		const to = Math.min(node.length, end - offset);
		if (from >= to) continue;
		const range = document.createRange();
		range.setStart(node, from);
		range.setEnd(node, to);
		const box = range.getBoundingClientRect();
		if (
			event.clientX >= box.left &&
			event.clientX < box.right &&
			event.clientY >= box.top &&
			event.clientY < box.bottom
		)
			return { span, url };
	}
}

// A side part may still be mounting. Keep the destination out of Pi's route and
// deliver it once, only to the matching conversation in this session frame.
const pending = new WeakMap<Element, { conversation: string; url: string }>();
const changed = "quangthai-browser-open";

export function TerminalLinks({ session, conversation, open }: SideCommandsProps<ConversationKey | undefined>) {
	const marker = useRef<HTMLSpanElement>(null);
	const show = useEffectEvent(() => open(conversation));
	useEffect(() => {
		const frame = marker.current?.closest<HTMLElement>("[data-coding-session]");
		if (!frame || frame.dataset.codingSession !== session) return;
		let hovered: HTMLElement | undefined;
		function clear() {
			if (!hovered) return;
			hovered.style.removeProperty("cursor");
			hovered.removeAttribute("title");
			hovered = undefined;
		}
		function move(event: PointerEvent) {
			const link = linkAt(event);
			if (link?.span === hovered && hovered?.title === link?.url) return;
			clear();
			if (link) {
				hovered = link.span;
				hovered.style.cursor = "pointer";
				hovered.title = link.url;
			}
		}
		const press = (event: PointerEvent) => {
			if (event.button !== 0 || !event.isTrusted) return;
			const link = linkAt(event);
			if (!link) return;
			event.preventDefault();
			event.stopPropagation();
			clear();
			visit(link.url);
		};
		const visit = (url: string) => {
			pending.set(frame, { conversation, url });
			show();
			frame.dispatchEvent(new Event(changed));
		};
		const unbind = bindChatLinks(frame, conversation, visit);
		frame.addEventListener("pointerdown", press, true);
		frame.addEventListener("pointermove", move, true);
		frame.addEventListener("pointerleave", clear);
		window.addEventListener("keyup", clear);
		return () => {
			clear();
			unbind();
			pending.delete(frame);
			frame.removeEventListener("pointerdown", press, true);
			frame.removeEventListener("pointermove", move, true);
			frame.removeEventListener("pointerleave", clear);
			window.removeEventListener("keyup", clear);
		};
	}, [session, conversation]);
	return <span hidden ref={marker} />;
}

export function useTerminalLinks(
	pane: RefObject<HTMLElement | null>,
	conversation: string | undefined,
	ready: boolean,
	act: Act,
) {
	const visit = useEffectEvent((url: string) => act({ action: "openLink", url }));
	useEffect(() => {
		const frame = pane.current?.closest("[data-coding-session]");
		if (!frame || !ready || !conversation) return;
		const take = () => {
			const entry = pending.get(frame);
			if (entry?.conversation !== conversation) return;
			pending.delete(frame);
			visit(entry.url);
		};
		frame.addEventListener(changed, take);
		take();
		return () => frame.removeEventListener(changed, take);
	}, [pane, conversation, ready]);
}
