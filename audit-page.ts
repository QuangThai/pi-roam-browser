import axe from "axe-core";
import type { Page } from "playwright";
import type { AuditReport } from "./protocol.ts";

// Run in a separate Chromium world so the page's own axe and globals stay untouched.
// Reduce the result before crossing the protocol boundary. Never transfer node HTML.
const expression =
	axe.source +
	`
(async () => {
 const results = await window.axe.run(document, {
   iframes:false, preload:false,
   runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]},
   resultTypes:["violations","incomplete"]
 });
 const summarize = rule => ({
   id:rule.id, help:rule.help, impact:rule.impact || "unknown",
   tags:rule.tags.filter(tag => /^wcag[1-4][0-9]+$/.test(tag)),
   count:rule.nodes.length,
   examples:rule.nodes.slice(0,5).map(n=>({
     target:n.target.flat().join(" > ").slice(0,200),
     fix:(n.failureSummary || rule.description).slice(0,450)
   }))
 });
 return {version:window.axe.version,passed:results.passes.length,violations:results.violations.map(summarize),incomplete:results.incomplete.map(summarize)};
})()
`;

export async function auditPage(page: Page): Promise<AuditReport> {
	const session = await page.context().newCDPSession(page);
	try {
		const {
			frameTree: { frame },
		} = await session.send("Page.getFrameTree");
		const { executionContextId } = await session.send("Page.createIsolatedWorld", {
			frameId: frame.id,
			worldName: "pi-roam-audit",
		});
		const { result, exceptionDetails } = await session.send("Runtime.evaluate", {
			contextId: executionContextId,
			expression,
			awaitPromise: true,
			returnByValue: true,
			timeout: 15000,
		});
		const current = await session.send("Page.getFrameTree");
		if (exceptionDetails || !result.value || frame.loaderId !== current.frameTree.frame.loaderId) throw new Error();
		return result.value as AuditReport;
	} catch {
		throw new Error("Audit interrupted. Wait for the page to finish loading and retry.");
	} finally {
		await session.detach().catch(() => {});
	}
}
