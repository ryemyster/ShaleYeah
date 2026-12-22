/**
 * Which network an address is on. Model endpoints and data sources both use these rules, so
 * that "public", "private" and "loopback" mean the same thing in every configuration.
 */
import { BlockList, isIP } from "node:net";

export type Network = "public" | "private" | "loopback";
type AddressType = "ipv4" | "ipv6";

function blockList(...networks: [string, number, AddressType][]): BlockList {
	const list = new BlockList();
	for (const [address, prefix, type] of networks) list.addSubnet(address, prefix, type);
	return list;
}
const LOOPBACK = blockList(["127.0.0.0", 8, "ipv4"], ["::1", 128, "ipv6"]);
const PRIVATE = blockList(
	["10.0.0.0", 8, "ipv4"],
	["172.16.0.0", 12, "ipv4"],
	["192.168.0.0", 16, "ipv4"],
	["100.64.0.0", 10, "ipv4"],
	["fc00::", 7, "ipv6"],
);
// Never a service we use: cloud metadata, unspecified, multicast and mapped addresses.
// One list per address type: Node also matches IPv4 addresses against mapped IPv6 ranges.
const NEVER = {
	ipv4: blockList(["0.0.0.0", 8, "ipv4"], ["169.254.0.0", 16, "ipv4"], ["224.0.0.0", 3, "ipv4"]),
	ipv6: blockList(["::", 128, "ipv6"], ["::ffff:0:0", 96, "ipv6"], ["fe80::", 10, "ipv6"], ["ff00::", 8, "ipv6"]),
};

/** Null means "never connect": a forbidden address, or text that is not one plain address. */
export function addressNetwork(address: string): Network | null {
	const version = isIP(address);
	if (!version) return null;
	const type = version === 6 ? "ipv6" : "ipv4";
	if (NEVER[type].check(address, type)) return null;
	if (LOOPBACK.check(address, type)) return "loopback";
	return PRIVATE.check(address, type) ? "private" : "public";
}
