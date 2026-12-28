import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner,
	type TestServer,
	targetPath,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";

// Only the model is scripted. Its calls go through code mode, the session worker and the plugin's server facet.
export async function session(server: TestServer, url: string, demoClick = false) {
	const user = await owner(server, context);
	const by = { kind: "person", person: user.person } as const;
	const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const evaluate = callAnswer("codemode", {
		code: `return await tools.quangthai__browser__tools__evaluate({script:"fetch('/probe').then(r => r.ok)"})`,
	});
	const provider = await testModelProvider(
		server,
		{
			workspace: pi,
			by: user,
			script: [
				callAnswer("codemode", {
					code: `return await tools.quangthai__browser__tools__navigate({url:${JSON.stringify(url)}})`,
				}),
				"Navigation complete",
				...(demoClick
					? [
							callAnswer("codemode", {
								code: 'return await tools.quangthai__browser__tools__click({selector:"#explore"})',
							}),
							"Clicked explore",
							callAnswer("codemode", {
								code: `const {active}=await tools.quangthai__browser__tools__tabs({});
								await tools.quangthai__browser__tools__new({url:${JSON.stringify(new URL("/routes", url).href)}});
								return tools.quangthai__browser__tools__select({tab:active});`,
							}),
							"Routes ready",
						]
					: []),
				evaluate,
				"First attempt complete",
				evaluate,
				"Second attempt complete",
				"Feedback received",
				evaluate,
				"Question answered",
				`[Local preview](${url}/preview?q=test#section) and \`${url}/plain\``,
				"Screenshot received",
				"CSS request received",
				"Comparison received",
				"Responsive check received",
				"Verification received",
				"Failure report received",
				"Analysis received",
				callAnswer("codemode", {
					code: `const scan=await tools.quangthai__browser__tools__debug({});
					return tools.quangthai__browser__tools__debug({tab:scan.tab,pageId:scan.pageId});`,
				}),
				"Debug scan received",
				callAnswer("codemode", {
					code: `const tree=await tools.quangthai__browser__tools__read({refs:true,waitFor:"#hero",timeout:3000});
					return tree.includes("[ref=pi-ref:");`,
				}),
				"Agent review received",
				callAnswer("codemode", {
					code: `const {active}=await tools.quangthai__browser__tools__tabs({});
					const result=await tools.quangthai__browser__tools__checks({targets:[{tab:active}]});
					if(!result[0].report) throw new Error("Check missing");
					return result[0].report.ready;`,
				}),
				"Tab checks received",
				"Accessibility report received",
			],
		},
		context,
	);
	const token = await signIn(server);
	return server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const { workspace: project } = await makeWorkspace(
			things,
			Project,
			{ workspace: pi, name: "Test project", input: { folder: server.home, private: true }, by },
			ctx,
		);
		const { workspace } = await makeWorkspace(
			things,
			SessionWorkspace,
			{
				workspace: project,
				name: "Test session",
				input: { shared: false, model: { provider, model: ids.model("faux-1"), thinking: "off" } },
				by,
			},
			ctx,
		);
		return {
			token,
			path: targetPath([pi, project, workspace], { kind: "workspace", workspace }, { kind: "app", app: CodingApp }),
		};
	}, context);
}
export async function signIn(server: TestServer) {
	const user = await owner(server, context);
	return server.host.root(async (ctx) => {
		const { token } = await (await ctx.get(SignIns, {})).issue(
			{
				person: user.person,
				name: user.name,
				provider: "test",
				subject: user.person,
				label: "browser test",
				kind: "browser",
			},
			ctx,
		);
		return token;
	}, context);
}
