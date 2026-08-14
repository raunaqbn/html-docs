import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'

const BLOCKED_HOSTNAMES = new Set(['localhost', 'localhost.localdomain'])

export type ValidatedPublicHttpUrl = {
  url: URL
  address: string
  family: 4 | 6
}

function isBlockedIpv4(address: string): boolean {
  const parts = address.split('.').map(Number)
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return true
  }
  const [a, b] = parts
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && parts[2] === 2) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && parts[2] === 100) ||
    (a === 203 && b === 0 && parts[2] === 113) ||
    a >= 224
  )
}

function isBlockedIpv6(address: string): boolean {
  const normalized = address.toLowerCase().split('%')[0]
  if (normalized === '::' || normalized === '::1') return true
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true
  if (/^fe[89ab]/.test(normalized)) return true
  if (normalized.startsWith('ff')) return true
  if (normalized.startsWith('2001:db8:')) return true
  const mapped = normalized.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/)
  return mapped ? isBlockedIpv4(mapped[1]) : false
}

export function isBlockedNetworkAddress(address: string): boolean {
  const family = isIP(address)
  if (family === 4) return isBlockedIpv4(address)
  if (family === 6) return isBlockedIpv6(address)
  return true
}

/** Validate scheme, hostname, and every DNS answer before a server-side fetch. */
export async function assertPublicHttpUrl(value: string): Promise<ValidatedPublicHttpUrl> {
  const parsed = new URL(value)
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only http/https URLs are supported.')
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not supported.')
  }

  const urlHostname = parsed.hostname.toLowerCase().replace(/\.$/, '')
  const hostname =
    urlHostname.startsWith('[') && urlHostname.endsWith(']')
      ? urlHostname.slice(1, -1)
      : urlHostname
  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Private network URLs are not supported.')
  }

  const literalFamily = isIP(hostname)
  if (literalFamily) {
    if (isBlockedNetworkAddress(hostname)) {
      throw new Error('Private network URLs are not supported.')
    }
    return { url: parsed, address: hostname, family: literalFamily === 6 ? 6 : 4 }
  }

  const addresses = await lookup(hostname, { all: true, verbatim: true })
  if (!addresses.length || addresses.some(({ address }) => isBlockedNetworkAddress(address))) {
    throw new Error('Private network URLs are not supported.')
  }
  const selected = addresses[0]
  return {
    url: parsed,
    address: selected.address,
    family: selected.family === 6 ? 6 : 4,
  }
}
