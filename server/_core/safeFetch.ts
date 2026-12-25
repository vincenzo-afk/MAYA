import dns from "node:dns";
import net from "node:net";
import { Agent, fetch as undiciFetch } from "undici";

const blocked = new net.BlockList();
for (const [address, prefix] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]] as const) blocked.addSubnet(address, prefix, "ipv4");
// Transition ranges can carry a private IPv4 address inside a public-looking IPv6 one.
for (const [address, prefix] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16]] as const) blocked.addSubnet(address, prefix, "ipv6");
const globalIpv6 = new net.BlockList();
globalIpv6.addSubnet("2000::", 3, "ipv6");

/** True only for addresses on the open internet. */
export function isPublicAddress(address: string) {
  const version = net.isIP(address);
  if (version === 4) return !blocked.check(address, "ipv4");
  return version === 6 && globalIpv6.check(address, "ipv6") && !blocked.check(address, "ipv6");
}

export class PrivateAddressError extends Error {
  constructor() { super("That address is not on the public internet."); }
}

// Checking inside the lookup means the address that was checked is the one that is connected to.
const publicOnly = new Agent({
  connect: {
    lookup: (hostname, options, callback) => {
      dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
        if (error) { callback(error, "", 0); return; }
        if (!addresses.length || !addresses.every((entry) => isPublicAddress(entry.address))) { callback(new PrivateAddressError(), "", 0); return; }
        if (options.all) (callback as unknown as (error: null, addresses: dns.LookupAddress[]) => void)(null, addresses);
        else callback(null, addresses[0].address, addresses[0].family);
      });
    },
  },
});

/** Fetches an address a user typed in. It must be public HTTPS, and redirects are never followed. */
export async function fetchPublicUrl(address: string, init: RequestInit): Promise<Response> {
  const url = new URL(address);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (url.protocol !== "https:" || (net.isIP(host) && !isPublicAddress(host))) throw new PrivateAddressError();
  return await undiciFetch(url, { ...(init as object), redirect: "manual", dispatcher: publicOnly }) as unknown as Response;
}
