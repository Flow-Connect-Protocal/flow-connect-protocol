# Egress controls and signature verification

§9.2, §9.3 and §9.7 of FCP `2026-12-22`, host side. These are the two parts small teams most often get wrong.

## Contents

- [Egress: the rules](#egress-the-rules)
- [Egress: an implementation recipe](#egress-an-implementation-recipe)
- [Egress: test cases](#egress-test-cases)
- [Verifying Standard Webhooks signatures](#verifying-standard-webhooks-signatures)
- [Signature test cases](#signature-test-cases)

## Egress: the rules

Every outbound request a host makes for a connection (manifest, detail document, call, options, status, cancel, subscription, OAuth token) passes these controls.

- **[FCP-SEC-001]** HTTPS with TLS 1.2 or later and certificate validation; no plaintext HTTP.
- **[FCP-SEC-002]** Resolve every A and AAAA record of the destination and refuse the request if any resolved address, after canonicalising IPv4-mapped, IPv4-compatible and NAT64 forms, falls in a blocked range.
- **[FCP-SEC-003]** Connect only to an address you validated, without a second name lookup, and never follow HTTP redirects.
- **[FCP-SEC-004]** In live mode, connect only to port 443, and give systems a `resume.url` or subscription `url` only on port 443 (systems apply the same controls, port included, FCP-SEC-006, FCP-SEC-007). Test mode may use other ports, such as a staging server on 8443; every other control still applies.
- **[FCP-SEC-005]** Refuse to create a connection whose manifest or `base_url` fails egress controls; report a call refused by egress controls as `destination_blocked` on the `error` exit.

Blocked destination ranges (§9.3, verbatim):

| Family | Ranges |
|---|---|
| IPv4 | `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10` (CGNAT), `127.0.0.0/8`, `169.254.0.0/16` (link-local and cloud metadata), `172.16.0.0/12`, `192.0.0.0/24`, `192.0.2.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`, `224.0.0.0/4`, `240.0.0.0/4`, `255.255.255.255/32` |
| IPv6 | `::/128`, `::1/128`, `::ffff:0:0/96` (checked as the mapped IPv4 address), `64:ff9b::/96` and `64:ff9b:1::/48` (NAT64, checked as the embedded IPv4 address), `100::/64`, `2001:db8::/32`, `fc00::/7` (unique local), `fe80::/10` (link-local), `ff00::/8` (multicast) |
| Other | Any other address the host's operator marks internal, including cloud metadata endpoints on routable addresses |

Origin binding sits on top (§9.6): credentials go only to the origin of `base_url`, the manifest URL, and, for OAuth, `token_url`, and a URL a system returns (`status_url`, subscription `Location`, action `href`) on another origin is refused (FCP-SEC-016).

## Egress: an implementation recipe

1. Parse the URL. Scheme must be `https`. In live mode the port must be 443 (explicit or implied).
2. Resolve **all** A and AAAA records yourself (do not let the HTTP client resolve). No records → fail as a transport failure (`unavailable`).
3. Canonicalise each address:
   - IPv4-mapped `::ffff:a.b.c.d` → `a.b.c.d`;
   - IPv4-compatible `::a.b.c.d` (the deprecated `::/96` form, other than `::` and `::1`) → `a.b.c.d`;
   - NAT64 `64:ff9b::/96` → the last 32 bits as IPv4;
   - `64:ff9b:1::/48` (local-use NAT64, RFC 8215): where the IPv4 address sits depends on the operator's RFC 6052 prefix length. Unless you know your network's NAT64 prefix length, refuse the whole `/48`; refusing more than the list is allowed (the operator may mark any address internal).
4. If **any** canonical address is in a blocked range, refuse the request. Do not fall back to a "good" address among bad ones.
5. Open the TCP connection to one validated address, with TLS SNI and certificate validation for the original host name. No second DNS lookup (this defeats DNS rebinding).
6. Disable automatic redirects in the HTTP client. A 3xx on a call is "any other status" and becomes `invalid_response` (§5.9); on a manifest fetch it is a fetch failure.
7. Apply your own connect and read timeouts within the step's deadline, a response size cap of at least 64 KiB (FCP-REL-018), and per-connection concurrency limits (FCP-REL-023).
8. Log refusals (with the reason) and surface `destination_blocked` on the step's `error` exit.

Typical hooks: Node (undici `Agent` with a `connect.lookup` that returns the validated address), Go (`net.Dialer.Control` checking the dialed IP), Java (a custom `DnsResolver` plus a socket factory), Python (`httpx` transport with a custom resolver, or connect by IP with `server_hostname` for TLS), PHP/Guzzle (`CURLOPT_RESOLVE` pinned to the validated address, `allow_redirects => false`). The project intends to ship a reference egress library and conformance tests; until then, test yours with the cases below.

## Egress: test cases

Each must be refused (`destination_blocked`, or connection creation refused):

| Destination resolves to | Why |
|---|---|
| `127.0.0.1`, `::1` | loopback |
| `10.1.2.3`, `172.16.5.4`, `192.168.1.10` | private |
| `169.254.169.254` | link-local and cloud metadata |
| `100.64.0.1` | CGNAT |
| `0.0.0.0` | "this network" |
| `::ffff:10.0.0.1` | IPv4-mapped private address |
| `::ffff:7f00:1` | IPv4-mapped loopback, hex form |
| `::7f00:1` | IPv4-compatible loopback |
| `64:ff9b::a9fe:a9fe` | NAT64-embedded `169.254.169.254` |
| `fd00::1`, `fe80::1` | unique local, link-local |
| one public and one private address | any blocked address refuses the request |
| a public address on the first lookup, a private one on the second | proves there is no second lookup |
| `https://api.example.com:8443/` in live mode | port other than 443 |
| `http://...` | plaintext |
| a public host answering `302 Location: http://169.254.169.254/` | redirects are never followed |
| a self-signed or expired certificate | certificate validation |

And each of these must still work: a public IPv4 address on 443; a public IPv6 address; a host with several public addresses.

## Verifying Standard Webhooks signatures

Resumes, heartbeats and pushed events arrive signed with the connection's signing secret (§9.7). The rules below hold for event deliveries exactly as for resumes (FCP-SEC-035):

```
webhook-id: msg_2QxW9d
webhook-timestamp: 1808936400
webhook-signature: v1,<base64 HMAC-SHA256 over "msg_2QxW9d.1808936400.<raw body>"> v1,<signature with the next secret>
```

Rules:

- **[FCP-SEC-021]** Verify over the raw received bytes with a constant-time comparison; accept the message when any `v1` signature verifies with any active secret of the connection; ignore signature versions you do not know.
- **[FCP-SEC-022]** Reject, with 401 and no change of state, a message whose `webhook-timestamp` differs from your clock by more than 5 minutes.
- **[FCP-SEC-023]** Hold at least two active signing secrets per connection, so rotation needs no downtime. (Systems sign with both, space-separated, for up to 7 days while rotating, FCP-SEC-020.)
- **[FCP-SEC-024]** Rate-limit and log failed verifications.
- **[FCP-TRG-021]** For events: verify signature and timestamp before any other check of §7.4 and before acting on the delivery; 401 on failure, and also when the delivery URL belongs to no connection whose secrets you hold.
- **[FCP-RES-034]** For heartbeats: 401 on a failed verification, checked before the token; nothing changes.

Algorithm:

1. Read the body as raw bytes before any JSON parsing or re-serialisation.
2. Find the connection from the endpoint URL (resume URLs and subscription URLs are dedicated per connection, FCP-RES-007, FCP-TRG-010). No connection → 401, the same answer as a bad signature, so a sender cannot probe which URLs exist.
3. Missing `webhook-id`, `webhook-timestamp` or `webhook-signature` → 401.
4. `abs(now - webhook-timestamp) > 300` seconds → 401, no state change.
5. For each active secret: `key = base64decode(secret without the "whsec_" prefix)`; `expected = base64(HMAC-SHA256(key, webhook-id + "." + webhook-timestamp + "." + raw body))`.
6. Split `webhook-signature` on spaces; for each entry of the form `v1,<sig>`, compare `<sig>` with each `expected` in constant time. Any match → verified. Entries with other version prefixes are ignored.
7. No match → 401, log, count towards rate limits.
8. Only now look at anything else: the token or subscription (410 when it is no longer in use), deduplication, validation, then act (§6.4, §7.4).

```js
import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyWebhook(rawBody, headers, activeSecrets, nowSeconds = Math.floor(Date.now() / 1000)) {
  const id = headers["webhook-id"], ts = headers["webhook-timestamp"], sig = headers["webhook-signature"];
  if (!id || !ts || !sig || !/^\d+$/.test(ts)) return false;
  if (Math.abs(nowSeconds - Number(ts)) > 300) return false;
  const signed = Buffer.concat([Buffer.from(`${id}.${ts}.`), rawBody]);
  const candidates = sig.split(" ").filter((s) => s.startsWith("v1,")).map((s) => Buffer.from(s.slice(3), "base64"));
  for (const secret of activeSecrets) {
    const expected = createHmac("sha256", Buffer.from(secret.replace(/^whsec_/, ""), "base64")).update(signed).digest();
    if (candidates.some((c) => c.length === expected.length && timingSafeEqual(c, expected))) return true;
  }
  return false;
}
```

## Signature test cases

The example messages are signed with the public example secret `whsec_1S7GOzrxWVa3Ehzq8DBymRJx2tQS71kPI5WjcbQdIaM=` over the compact JSON of their `request.body` (`JSON.stringify(body)`). Freeze your clock to the file's `webhook-timestamp` when replaying them.

| Case | Expected |
|---|---|
| `resume-final.json` as is | verified |
| same, one byte of the body changed | 401 |
| same, clock 301 s after `webhook-timestamp` | 401, wait unchanged |
| same, clock 299 s before | verified |
| header `v1,<garbage> v1,<valid>` | verified (any signature) |
| header `v2,<anything> v1,<valid>` | verified (unknown version ignored) |
| only `v2,<anything>` | 401 |
| connection holds `[new secret, example secret]` | verified (any active secret) |
| missing `webhook-signature` | 401 |
