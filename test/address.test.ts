import assert from "node:assert/strict";
import { it } from "node:test";
import { externalUrl, readableError, shortUrl, toUrl } from "../address.ts";

it("opens local servers over HTTP and other sites over HTTPS", () => {
	assert.equal(toUrl("localhost:3000/a"), "http://localhost:3000/a");
	assert.equal(toUrl("localhost.example.com"), "https://localhost.example.com");
	assert.equal(toUrl("http://example.com"), "http://example.com");
});

it("shortens an address without hiding that a site is not secure", () => {
	assert.equal(shortUrl("http://localhost:3000/"), "localhost:3000");
	assert.equal(shortUrl("https://example.com/a/"), "example.com/a/");
	assert.equal(shortUrl("http://example.com/"), "http://example.com/");
	assert.equal(shortUrl("http://localhost.example.com/"), "http://localhost.example.com/");
	assert.equal(shortUrl("about:blank"), "");
});

it("says what went wrong with a page load, and leaves other errors as they are", () => {
	const refused = "Error: page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:3000/\nCall log:\n  - navigating";
	assert.equal(readableError(refused), "Nothing is running at localhost:3000. Start the server, then try again.");
	assert.equal(readableError("Error: Upload a regular file"), "Upload a regular file");
});

it("offers a local server to a person's own browser only on the machine it runs on", () => {
	assert.equal(externalUrl("http://localhost:3000/", "127.0.0.1"), "http://localhost:3000/");
	assert.equal(externalUrl("http://localhost:3000/", "pi.example.com"), undefined);
	assert.equal(externalUrl("https://example.com/", "pi.example.com"), "https://example.com/");
	assert.equal(externalUrl("about:blank", "localhost"), undefined);
	assert.equal(externalUrl("chrome-error://chromewebdata/", "localhost"), undefined);
});
