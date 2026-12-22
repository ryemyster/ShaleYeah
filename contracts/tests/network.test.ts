import assert from "node:assert/strict";
import { test } from "node:test";
import { addressNetwork } from "../src/network.js";

test("every address belongs to one network, or to none that may be contacted", () => {
	const expected = {
		public: ["8.8.8.8", "172.15.0.1", "172.32.0.1", "100.128.0.1", "2606:4700::1111"],
		private: ["10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "100.64.0.1", "fd12::1"],
		loopback: ["127.0.0.1", "127.8.8.8", "::1"],
	};
	for (const [network, addresses] of Object.entries(expected))
		for (const address of addresses) assert.equal(addressNetwork(address), network, address);
	const never = [
		"169.254.169.254",
		"0.0.0.0",
		"224.0.0.1",
		"255.255.255.255",
		"::",
		"fe80::1",
		"ff02::1",
		"::ffff:127.0.0.1",
		"::ffff:8.8.8.8",
	];
	for (const address of [...never, "", "localhost", "2130706433", "0x7f.1", "127.1", "[::1]"])
		assert.equal(addressNetwork(address), null, address);
});
