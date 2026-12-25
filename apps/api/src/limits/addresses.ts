import { BlockList, isIP } from 'node:net';

/** Names for the networks that never carry a stranger's address. */
const NAMED_NETWORKS: Record<string, string[]> = {
  loopback: ['127.0.0.0/8', '::1/128'],
  linklocal: ['169.254.0.0/16', 'fe80::/10'],
  uniquelocal: ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', 'fc00::/7'],
};

/** Tells whether an address belongs to a machine of ours, such as a load balancer. */
export type Trusts = (address: string | undefined) => boolean;

/**
 * Reads a list of addresses, networks (`10.0.0.0/8`) and the names above.
 * Throws on anything else, so that a slip in the settings stops the server
 * instead of quietly trusting nobody.
 */
export function trustedNetworks(entries: readonly string[]): Trusts {
  const list = new BlockList();
  for (const entry of entries.flatMap((name) => NAMED_NETWORKS[name] ?? [name])) {
    const [address, prefix] = entry.split('/');
    const version = isIP(address);
    const bits = prefix === undefined ? (version === 6 ? 128 : 32) : Number(prefix);
    if (!version || !Number.isInteger(bits)) {
      throw new Error(`TRUSTED_PROXIES: "${entry}" is not an address or a network`);
    }
    list.addSubnet(address, bits, version === 6 ? 'ipv6' : 'ipv4');
  }
  return (address) => {
    const version = address ? isIP(address) : 0;
    return version !== 0 && list.check(address!, version === 6 ? 'ipv6' : 'ipv4');
  };
}

/**
 * What stands for one visitor when their requests are counted. A home or a
 * phone is handed a whole IPv6 network of 2^64 addresses, so those count as
 * one; otherwise a script could use a new address for every request.
 */
export function visitorOf(address: string): string {
  if (isIP(address) !== 6) return address;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return mapped[1];
  const [head, tail = ''] = address.split('%')[0].split('::');
  const start = head ? head.split(':') : [];
  const end = tail ? tail.split(':') : [];
  const zeros = Array<string>(Math.max(0, 8 - start.length - end.length)).fill('0');
  const network = [...start, ...zeros, ...end].slice(0, 4);
  return `${network.map((group) => Number.parseInt(group, 16).toString(16)).join(':')}::/64`;
}
