import assert from "node:assert/strict";
import { createServer, type RequestListener } from "node:http";
import { type AddressInfo, createServer as createSocket, type Server } from "node:net";
import { it, type TestContext } from "node:test";
import { devServers } from "../dev-servers.ts";

async function listen(t: TestContext, server: Server, host = "127.0.0.1") {
	await new Promise<void>((done, failed) => server.once("error", failed).listen(0, host, done));
	t.after(() => server.close());
	return (server.address() as AddressInfo).port;
}

const answer =
	(status: number, type: string, body = ""): RequestListener =>
	(_request, response) => {
		response.writeHead(status, { "content-type": type });
		response.end(body);
	};

it("finds pages on either loopback address, and leaves out everything that is not one", async (t) => {
	const page = await listen(t, createServer(answer(200, "text/html", "<title>Shop &amp;\n Co</title>")));
	const six = await listen(t, createServer(answer(404, "text/html; charset=utf-8", "no title")), "::1");
	const api = await listen(t, createServer(answer(200, "application/json", "{}")));
	const refusing = await listen(t, createServer(answer(403, "text/html", "<title>No</title>")));
	const silent = await listen(
		t,
		createSocket((socket) => socket.on("error", () => {}).unref()),
	);
	const closed = createSocket();
	const gone = await listen(t, closed);
	await new Promise((done) => closed.close(done));

	const started = performance.now();
	assert.deepEqual(await devServers([page, six, api, refusing, silent, gone]), [
		{ url: `http://localhost:${page}/`, title: "Shop & Co" },
		{ url: `http://localhost:${six}/`, title: "" },
	]);
	assert.ok(performance.now() - started < 3000);
});
