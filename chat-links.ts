import styles from "./pane.module.css";
import { localLinks } from "./terminal-url.ts";

// Always use the actual destination, never a Markdown link's display text.
function hit(event: MouseEvent, conversation: string) {
	const el = event.target;
	if (
		!(el instanceof Element) ||
		el.closest("[data-transcript]")?.getAttribute("data-transcript") !== conversation ||
		el.closest("textarea,input,button,[contenteditable=true]")
	)
		return;
	const anchor = el.closest("a");
	if (anchor) {
		const href = anchor.getAttribute("href");
		if (!href || !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?([/?#]|$)/i.test(href) || !URL.canParse(href))
			return;
		const url = new URL(href);
		if (url.port === "0" || url.origin === location.origin || url.username || url.password) return;
		return { url: url.href, rect: anchor.getBoundingClientRect(), anchor: true };
	}
	// Plain code and tool output have no anchors. Test only the text node under the pointer.
	const caret = document.caretPositionFromPoint?.(event.clientX, event.clientY);
	const node = caret?.offsetNode;
	if (!caret || !(node instanceof Text) || !el.contains(node)) return;
	// Avoid scanning an entire build log on each pointer move.
	const from = node.data.lastIndexOf("\n", caret.offset - 1) + 1;
	const newline = node.data.indexOf("\n", caret.offset);
	const line = node.data.slice(from, newline < 0 ? undefined : newline);
	if (line.length > 65536) return;
	for (const link of localLinks(line)) {
		const { url } = link;
		const start = from + link.start;
		const end = from + link.end;
		if (caret.offset < start || caret.offset > end || new URL(url).origin === location.origin) continue;
		const range = document.createRange();
		range.setStart(node, start);
		range.setEnd(node, end);
		for (const rect of range.getClientRects()) {
			if (
				event.clientX >= rect.left &&
				event.clientX <= rect.right &&
				event.clientY >= rect.top &&
				event.clientY <= rect.bottom
			)
				return { url, rect, anchor: false };
		}
	}
}

export function bindChatLinks(frame: HTMLElement, conversation: string, visit: (url: string) => void) {
	const button = document.createElement("button");
	button.type = "button";
	button.popover = "manual";
	button.className = styles.openBrowser;
	button.textContent = "Open in Browser";
	let url = "";
	let source: PointerEvent | undefined;
	function scrolled(event: Event) {
		// A delayed scroll event can arrive after hover, even when the link hasn't moved.
		if (
			!source ||
			!(event.target instanceof Element) ||
			!(source.target instanceof Element) ||
			!event.target.contains(source.target)
		)
			return;
		if (hit(source, conversation)?.url !== url) leave();
	}
	let timer: ReturnType<typeof setTimeout> | undefined;
	function hide() {
		clearTimeout(timer);
		source = undefined;
		button.remove();
		url = "";
	}
	function leave() {
		clearTimeout(timer);
		if (url) timer = setTimeout(hide, 220);
	}
	function move(e: PointerEvent) {
		if (e.target === button) {
			clearTimeout(timer);
			return;
		}
		const link = hit(e, conversation);
		if (!link || e.buttons || e.pointerType === "touch" || !button.showPopover) {
			leave();
			return;
		}
		clearTimeout(timer);
		if (link.url === url) return;
		source = e;
		url = link.url;
		button.title = url;
		frame.append(button);
		button.showPopover();
		const { width, height } = button.getBoundingClientRect();
		button.style.left = `${Math.max(4, Math.min(link.rect.left, innerWidth - width - 6))}px`;
		button.style.top = `${link.rect.top > height + 8 ? link.rect.top - height - 4 : link.rect.bottom + 4}px`;
	}
	function click(e: MouseEvent) {
		if (!e.isTrusted || e.button !== 0 || e.altKey || e.shiftKey) return;
		const link = e.target === button ? { url, anchor: true } : hit(e, conversation);
		if (!link?.url || (!link.anchor && !e.ctrlKey && !e.metaKey)) return;
		e.preventDefault();
		e.stopPropagation();
		hide();
		visit(link.url);
	}
	frame.addEventListener("click", click, true);
	frame.addEventListener("pointermove", move);
	frame.addEventListener("pointerleave", leave);
	frame.addEventListener("scroll", scrolled, true);
	return () => {
		hide();
		frame.removeEventListener("click", click, true);
		frame.removeEventListener("pointermove", move);
		frame.removeEventListener("pointerleave", leave);
		frame.removeEventListener("scroll", scrolled, true);
	};
}
