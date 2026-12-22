/**
 * Where a network transport may connect (#819). Two independent limits apply, both from the
 * operator's private configuration and both checked before any connection:
 *
 * - `allowedLocations`: the exact folders that sources may come from.
 * - `network`: the kind of address those hosts must have. DNS answers are checked too, so a
 *   public name that starts pointing at an internal machine is refused.
 */
import dns from "node:dns";
import { isIP, type LookupFunction } from "node:net";
import { addressNetwork, type Network } from "@shaleyeah/contracts/network";
import { reject, SourceAccessError } from "./errors.js";
import { listOf, matching, oneOf } from "./settings.js";

/** Settings that every network transport shares. */
export const allowedLocations = listOf(matching(/^[\x21-\x7e]{1,2048}$/));
export const network = oneOf("public", "private", "loopback");

/** The host to connect to. An address literal is checked here, because it needs no lookup. */
export function connectHost(url: URL, allowed: Network): string {
	const host = url.hostname.replace(/^\[|\]$/g, "");
	if (isIP(host) && addressNetwork(host) !== allowed) reject("access_denied");
	return host;
}

/** A DNS lookup that refuses the whole answer if any address is on another network. Node then
 * connects to exactly these addresses, so a second lookup cannot change the destination. */
export function guardedLookup(allowed: Network): LookupFunction {
	return (hostname, options, done) => {
		dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
			if (error) return done(error, "");
			if (!addresses.length || addresses.some(({ address }) => addressNetwork(address) !== allowed))
				return done(new SourceAccessError("access_denied"), "");
			if (options.all) return done(null, addresses);
			return done(null, addresses[0].address, addresses[0].family);
		});
	};
}

/** Read a URL that is already in its one normal form. Anything a parser would rewrite (dot
 * segments, encoded separators, default ports, user names) is refused, not repaired. */
export function parseLocation(text: string, protocol: string): URL {
	let url: URL;
	try {
		url = new URL(text);
		decodeURIComponent(url.pathname);
	} catch {
		return reject("access_denied");
	}
	const normal =
		url.href === text &&
		url.protocol === protocol &&
		!url.username &&
		!url.password &&
		/^[a-z0-9.:[\]-]+$/.test(url.host) &&
		!text.includes("#") &&
		!/%(?:[01][0-9a-f]|2e|2f|5c|7f)|\\/i.test(url.pathname);
	return normal ? url : reject("access_denied");
}

/** Check the allowlist once, then find the permitted folder for each configured source. */
export function permittedLocations(allowed: readonly string[], protocol: string) {
	const folders = allowed.map((text) => {
		const url = parseLocation(text, protocol);
		return url.pathname.endsWith("/") && !text.includes("?") ? url : reject("access_denied");
	});
	return {
		folders,
		locate(locator: string): { url: URL; folder: URL } {
			const url = parseLocation(locator, protocol);
			const folder = folders.find(({ host, pathname }) => url.host === host && url.pathname.startsWith(pathname));
			return { url, folder: folder ?? reject("access_denied") };
		},
	};
}

/** The decoded path of one file. A folder or a query is refused: on an object store those
 * mean "list" or "read the access policy", not "read this file". */
export function filePath(url: URL): string {
	if (url.href.includes("?") || url.pathname.endsWith("/")) reject("access_denied");
	return decodeURIComponent(url.pathname);
}
