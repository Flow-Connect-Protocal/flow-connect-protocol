# 9. Security

FCP connects automated runs to systems that move money, book clinics and hold personal data, so its baseline is mandatory for both roles at the `core` level. The baseline is deliberately ordinary: HTTPS, per-connection credentials, one signing scheme, safe outbound HTTP, data minimisation and an audit trail. The one hard part for small teams is safe outbound HTTP for hosts; the project intends to ship a reference egress library and conformance tests for it.

## 9.1 Threats this chapter addresses

- A host tricked into calling internal addresses (server-side request forgery) through a manifest URL, `base_url`, `status_url` or redirect.
- Forged or replayed resumes and events that steer runs.
- Credentials leaking across tenants, into logs, or to a different origin.
- Flows sending more personal data than an action needs.
- A host or tenant that can set `contact.phone` claiming someone else's phone number, to impersonate the person who holds it.
- A system misdescribing its actions (claimed read-only, but writes).
- Manifest text used for injection into builder interfaces or assistants.

A full threat model is a pending deliverable before 1.0.

## 9.2 Transport

- **[FCP-SEC-001]** _(both · core)_ Every FCP request and delivery MUST use HTTPS with TLS 1.2 or later and certificate validation, and plaintext HTTP MUST NOT be used.

## 9.3 Egress controls

Every outbound request a host makes on behalf of a connection goes through egress controls ([OWASP SSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)). The egress controls are the four rules of FCP-SEC-002 to FCP-SEC-004: resolve the destination and refuse blocked ranges, connect only to the validated address, follow no redirects, and in live mode use port 443 only.

The same controls protect systems. A system that sends a resume, heartbeat or event to a URL the host supplied applies all of them, the port rule included (FCP-SEC-006, FCP-SEC-007). So in live mode both roles connect only to port 443, whichever way the request goes, and a host gives systems only URLs on port 443. Test mode may use other ports, for example a staging server on port 8443; every other egress control still applies.

| Blocked destination ranges |
|---|
| IPv4 `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10` (CGNAT), `127.0.0.0/8`, `169.254.0.0/16` (link-local and cloud metadata), `172.16.0.0/12`, `192.0.0.0/24`, `192.0.2.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`, `224.0.0.0/4`, `240.0.0.0/4`, `255.255.255.255/32` |
| IPv6 `::/128`, `::1/128`, `::ffff:0:0/96` (checked as the mapped IPv4 address), `64:ff9b::/96` and `64:ff9b:1::/48` (NAT64, checked as the embedded IPv4 address), `100::/64`, `2001:db8::/32`, `fc00::/7` (unique local), `fe80::/10` (link-local), `ff00::/8` (multicast) |
| Any other address the host's operator marks internal, including cloud metadata endpoints on routable addresses |

- **[FCP-SEC-002]** _(host · core)_ A host MUST send every outbound FCP request (manifest, detail document, call, options, status, cancel, subscription, OAuth token) through egress controls that resolve every A and AAAA record of the destination and refuse the request if any resolved address, after canonicalising IPv4-mapped, IPv4-compatible and NAT64 forms, falls in a blocked range of section 9.3.
- **[FCP-SEC-003]** _(host · core)_ A host MUST connect only to an address it validated, without a second name lookup, and MUST NOT follow HTTP redirects.
- **[FCP-SEC-004]** _(host · core)_ In live mode a host MUST connect only to port 443, and MUST give systems a `resume.url` or subscription `url` only on port 443.
- **[FCP-SEC-005]** _(host · core)_ A host MUST refuse to create a connection whose manifest or `base_url` fails egress controls, and MUST report a call refused by egress controls as `destination_blocked` on the `error` exit.
- **[FCP-SEC-006]** _(system · async)_ A system MUST apply the egress controls of section 9.3, including port 443 only in live mode, before sending anything to a host-supplied `resume.url`.
- **[FCP-SEC-007]** _(system · triggers)_ A system MUST apply the egress controls of section 9.3, including port 443 only in live mode, before sending anything to a host-supplied subscription `url`.

## 9.4 Authentication

A manifest lists the methods a system accepts. Credentials belong to one connection, which belongs to one tenant.

| `type` | Host sends | Members |
|---|---|---|
| `api_key` | `{name}: {prefix}{key}` | `in` (always `"header"`), `name`, `prefix`, `setup_url` |
| `oauth2_client_credentials` | `Authorization: Bearer {access token}` from the client credentials grant | `token_url`, `scopes`, `audience`, `client_auth`, `setup_url` |
| `none` | nothing | test mode only |

- **[FCP-SEC-008]** _(host · core)_ For `api_key`, a host MUST send the key only in the declared header, preceded by `prefix` when one is declared.
- **[FCP-SEC-009]** _(host · core)_ For `oauth2_client_credentials`, a host MUST obtain access tokens from `token_url` with the client credentials grant and the declared scopes, MUST cache each token until shortly before it expires, and MUST use it only with the system whose manifest declared that `token_url`.
- **[FCP-SEC-010]** _(both · core)_ Auth type `none` MUST be used only for test-mode calls to a system that lists `test_mode`.
- **[FCP-SEC-011]** _(system · core)_ A system MUST accept only credentials it issued (for OAuth, only access tokens issued for itself as the audience), and MUST scope each credential to one account.

## 9.5 Credentials and secrets

- **[FCP-SEC-012]** _(host · core)_ A host MUST keep credentials, signing secrets and access tokens per connection, MUST NOT share them across tenants, and MUST store them encrypted in a vault from which users cannot read them back after entry.
- **[FCP-SEC-013]** _(host · core)_ A host MUST NOT place credentials, signing secrets, `x-fcp-secret` values or resume tokens in flow definitions, URLs, logs, traces, idempotency keys or exported flows.
- **[FCP-SEC-014]** _(system · core)_ A system MUST let an account owner rotate credentials and signing secrets without downtime.

## 9.6 Origin binding

Credentials go only where the connection points. A system cannot redirect a host's credentials elsewhere by returning a URL on another origin.

- **[FCP-SEC-015]** _(system · core)_ Every URL a system gives a host for a connection (`status_url`, subscription `Location`, action `href`) MUST have the same origin as `base_url`.
- **[FCP-SEC-016]** _(host · core)_ A host MUST send connection credentials only to the origin of `base_url`, to the manifest URL, and, for OAuth, to `token_url`, and MUST refuse a URL returned by a system whose origin differs from that of `base_url`.

## 9.7 Signing system-to-host messages

Resumes and events are signed with [Standard Webhooks](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md) v1, using the connection's signing secret:

```http
webhook-id: msg_2QxW9d
webhook-timestamp: 1808936400
webhook-signature: v1,<base64 HMAC-SHA256 over "msg_2QxW9d.1808936400.<raw body>"> v1,<signature with the next secret>
```

The system issues the signing secret with the account's credentials (`whsec_` followed by base64 of at least 24 random bytes) and shows it once; the user enters it in the host when creating the connection. Host-to-system calls are authenticated by credentials; the `http_signatures` profile adds RFC 9421 signatures for regulated systems ([13.5](13-profiles.md#135-http_signatures-provisional)).

The rules below apply to every signed message: resumes and heartbeats (level `async`) and event deliveries (level `triggers`). A requirement belongs to one level, so the rules are written for `async` and restated for `triggers` by FCP-SEC-018, FCP-SEC-034 and FCP-SEC-035. A system or host that implements only `triggers` meets them all the same.

- **[FCP-SEC-017]** _(system · async)_ A system MUST sign every resume and heartbeat with Standard Webhooks v1: `webhook-id`, `webhook-timestamp` in Unix seconds, and `webhook-signature` holding `v1,` plus the base64 HMAC-SHA256 of `{webhook-id}.{webhook-timestamp}.{raw body}` keyed with the connection's signing secret.
- **[FCP-SEC-018]** _(system · triggers)_ A system MUST sign every event delivery as FCP-SEC-017 specifies for resumes.
- **[FCP-SEC-019]** _(system · async)_ A signing secret MUST consist of at least 24 random bytes, written `whsec_` followed by their base64 encoding, and MUST be issued per connection and shown to the account owner only once.
- **[FCP-SEC-020]** _(system · async)_ While a signing secret is being rotated, a system MUST sign each message with both the old and the new secret, as space-separated signatures, for an overlap of at most 7 days.
- **[FCP-SEC-021]** _(host · async)_ A host MUST verify signatures over the raw received bytes with a constant-time comparison, MUST accept a message when any `v1` signature verifies with any active secret of the connection, and MUST ignore signature versions it does not know.
- **[FCP-SEC-022]** _(host · async)_ A host MUST reject, with 401 and no change of state, a message whose `webhook-timestamp` differs from its clock by more than 5 minutes.
- **[FCP-SEC-023]** _(host · async)_ A host MUST hold at least two active signing secrets per connection so that rotation needs no downtime.
- **[FCP-SEC-024]** _(host · async)_ A host SHOULD rate-limit and log failed signature verifications.
- **[FCP-SEC-034]** _(system · triggers)_ A system that delivers events MUST meet FCP-SEC-019 and FCP-SEC-020 for the signing secrets it signs them with.
- **[FCP-SEC-035]** _(host · triggers)_ A host that receives events MUST meet FCP-SEC-021, FCP-SEC-022 and FCP-SEC-023 for event deliveries, and SHOULD meet FCP-SEC-024.

## 9.8 Data minimisation

The webhook-era habit of posting "the whole session" to any URL is how personal data leaks. FCP sends only what an action declares.

- **[FCP-SEC-025]** _(host · core)_ A host MUST send only the action's declared inputs and the context the action requested and the host permits, and MUST NOT send whole sessions, conversations, contact records or undeclared variables.
- **[FCP-SEC-026]** _(system · core)_ A system SHOULD mark every personal-data member of its input, output and payload schemas with `x-fcp-sensitive`.

## 9.9 Metadata is advisory

Effects, latency classes and manifest text are claims by the system. They help hosts and authors decide; they do not replace the host's own policy.

Confirmation is for the effects that carry real weight. `writes` alone does not call for it: a quote, a cart or a hold that a later call consumes is `writes` ([2.9](02-data-model.md#29-effects)), and a host that asked for confirmation of every draft would teach authors and people to confirm without reading.

- **[FCP-SEC-027]** _(host · core)_ A host MUST treat `effects`, latency classes and all manifest text as advisory claims, and its local policy MUST take precedence over them.
- **[FCP-SEC-028]** _(host · core)_ A host MUST require explicit confirmation by the flow author or an administrator before publishing a flow version that uses an action whose effects include `money`, `irreversible`, or an effect value the host does not recognise.
- **[FCP-SEC-029]** _(system · core)_ A system MUST declare effects truthfully, and an action declared `["reads"]` MUST NOT change any state that another call could observe.
- **[FCP-SEC-030]** _(host · core)_ A host MUST display manifest text as plain text, never as markup, and MUST treat it as untrusted data rather than as instructions to any person or automated assistant.

## 9.10 Audit

- **[FCP-SEC-031]** _(host · core)_ A host MUST keep an append-only audit record of every call, resume and event, holding at least the time, tenant, connection, action or trigger and its revision, run and step, Idempotency-Key or event id, outcome or problem type, signature verification result, and trace id.
- **[FCP-SEC-032]** _(host · core)_ Audit records MUST NOT contain request or response bodies unless an administrator enables it, and then MUST apply `x-fcp-sensitive` masking.
- **[FCP-SEC-033]** _(system · core)_ A system SHOULD keep an equivalent audit record of the calls it receives and the deliveries it sends.

## 9.11 Phone numbers as identity

Many systems find a person's account by phone number, so `contact.phone` ([13.1](13-profiles.md#131-conversational)) is tempting to use as a login. It is not one. Any host, and any tenant on a host, that can call an action can put any number in `contact.phone`. A system that takes the number as proof of identity lets that host or tenant impersonate whoever holds the number: read their data, or act on their account.

`contact.phone_attestation` says how the host knows that the number is the person's ([Phone number attestation](13-profiles.md#phone-number-attestation)), but it is the host's assertion, authenticated only by the connection's credentials. A system limits the risk in three ways:

- **Trust per connection.** It accepts `channel` or `host` as proof of control only from connections it has chosen to trust for that claim, and treats every other number as unverified (FCP-PROF-041).
- **Step-up for money.** Before it moves money or does anything that cannot be undone, it proves control directly, for example with a mobile-money PIN prompt sent to the number or a one-time code, and checks for recycled numbers and recent SIM swaps where the operator offers that check (FCP-PROF-042).
- **Rate limits on account creation.** It limits how many accounts or enrolments one connection, and one number, can create in a period, so that a host or tenant that misuses `contact.phone` cannot enrol numbers at scale.
