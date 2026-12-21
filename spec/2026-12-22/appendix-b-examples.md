# Appendix B. Examples

_This appendix is non-normative._

All examples live in [`/examples`](../../examples/) and are checked by `npm run validate` on every change: manifests against the schemas and the manifest checks of [3.7](03-discover.md#37-manifest-checks), messages against their schemas and against the manifests they refer to (declared outcomes, output schemas, origins, signatures, problem statuses). Every system, domain and person in them is fictional; domains use the reserved `.example` top-level domain.

## B.1 Example manifests

Nine fictional systems in eight sectors and eight countries. None is the API of any real organisation.

| Folder | Sector, country | Languages | Capabilities | Shows |
|---|---|---|---|---|
| [`clinic-uk`](../../examples/manifests/clinic-uk/manifest.json) | Health, United Kingdom | en, cy | core, triggers, options, conversational, test_mode | Dependent pickers, `choices`, an optional outcome, a trigger with a person pointer, two auth methods. |
| [`water-utility-kenya`](../../examples/manifests/water-utility-kenya/manifest.json) | Water, Kenya | en, sw | core, triggers, conversational, realtime | USSD-sized actions, `enabled_by`, short titles, two triggers. |
| [`water-utility-tanzania`](../../examples/manifests/water-utility-tanzania/manifest.json) | Water and sanitation, Tanzania | sw, en | core, async, triggers, realtime | Payment control numbers, a leak report that waits for an inspection, a payment event that wakes the run, a state read with an optional outcome, examples per locale (`context.locale`). |
| [`electricity-utility-tanzania`](../../examples/manifests/electricity-utility-tanzania/manifest.json) | Prepaid electricity, Tanzania | sw, en | core, async, triggers, realtime, test_mode | A mobile-money purchase that waits for the payer's PIN, then issues a token; outage triggers. |
| [`coop-lender-brazil`](../../examples/manifests/coop-lender-brazil/manifest.json) | Credit cooperative, Brazil | pt-BR, en | core, async, options, test_mode, http_signatures | A deferred action with a pending outcome resolving to four outcomes, one enabled by a flag. |
| [`parcel-carrier-mexico`](../../examples/manifests/parcel-carrier-mexico/manifest.json) | Logistics, Mexico | es-MX, en | core, triggers, options, conversational | Five-outcome tracking, `x-fcp-secret`, webhook and poll delivery, two correlation keys. |
| [`school-fees-nigeria`](../../examples/manifests/school-fees-nigeria/manifest.json) | Education, Nigeria | en | core, triggers, conversational, test_mode | A requested phone number with a purpose, fee balances in NGN, a payment event. |
| [`civic-registry-india`](../../examples/manifests/civic-registry-india/manifest.json) | Public registry, India | en, hi | core, async, realtime, http_signatures | Consent that waits for the resident, required signed requests. |
| [`retail-stock-indonesia`](../../examples/manifests/retail-stock-indonesia/manifest.json) | Retail, Indonesia | id, en | core, triggers, options, conversational, test_mode | `per_item_of`, a deprecated revision beside its successor, an action index entry with `href`. |

## B.2 Example messages

Each file in [`/examples/messages`](../../examples/messages/) is one exchange: the request (who sends it, method, URL, headers, body) and the response. Signed examples use the public example secret `whsec_1S7GOzrxWVa3Ehzq8DBymRJx2tQS71kPI5WjcbQdIaM=`; `npm run sign-examples` recomputes their signatures. RFC 9421 signatures in the `http_signatures` examples are placeholders.

| Verb | File | Shows |
|---|---|---|
| Discover | [`manifest-fetch.json`](../../examples/messages/manifest-fetch.json) | Fetching a manifest with `ETag` and `Cache-Control`. |
| | [`manifest-revalidate.json`](../../examples/messages/manifest-revalidate.json) | Revalidation answered with 304. |
| Call | [`call-success.json`](../../examples/messages/call-success.json) | A success outcome on a USSD menu. |
| | [`call-negative.json`](../../examples/messages/call-negative.json) | A negative outcome is HTTP 200, not 404. |
| | [`call-bill-swahili.json`](../../examples/messages/call-bill-swahili.json) | A bill in TZS (minor unit 2) for a Kiswahili menu. |
| | [`call-control-number.json`](../../examples/messages/call-control-number.json) | Issuing a payment control number. |
| | [`call-enabled-by.json`](../../examples/messages/call-enabled-by.json) | An outcome that exists only because of an input flag. |
| | [`call-per-item.json`](../../examples/messages/call-per-item.json) | One exit per configured item, and the `item` member. |
| | [`call-choices.json`](../../examples/messages/call-choices.json) | The conversational `choices` convention. |
| | [`call-requested-phone.json`](../../examples/messages/call-requested-phone.json) | A context field requested with a purpose; the phone number arrives with its attestation. |
| | [`call-test-mode.json`](../../examples/messages/call-test-mode.json) | Test mode with a forced outcome. |
| | [`call-realtime-ussd.json`](../../examples/messages/call-realtime-ussd.json) | A meter check with a 2-second deadline. |
| Problems | [`problem-unavailable.json`](../../examples/messages/problem-unavailable.json), [`problem-rate-limited.json`](../../examples/messages/problem-rate-limited.json), [`problem-in-flight.json`](../../examples/messages/problem-in-flight.json) | Retryable problems with `Retry-After`. |
| | [`problem-invalid-input.json`](../../examples/messages/problem-invalid-input.json), [`problem-malformed-idempotency-key.json`](../../examples/messages/problem-malformed-idempotency-key.json), [`problem-idempotency-mismatch.json`](../../examples/messages/problem-idempotency-mismatch.json), [`problem-partial-failure.json`](../../examples/messages/problem-partial-failure.json), [`problem-unsupported-version.json`](../../examples/messages/problem-unsupported-version.json), [`problem-unknown-revision.json`](../../examples/messages/problem-unknown-revision.json) | Problems that are never retried. |
| Resume | [`call-pending.json`](../../examples/messages/call-pending.json) | A 202 pending result with an operation and a resume target. |
| | [`status-pending.json`](../../examples/messages/status-pending.json), [`status-final.json`](../../examples/messages/status-final.json) | Polling until the final outcome. |
| | [`resume-final.json`](../../examples/messages/resume-final.json) | A signed push of the final outcome. |
| | [`resume-heartbeat.json`](../../examples/messages/resume-heartbeat.json) | Asking for more time. |
| | [`call-pending-realtime.json`](../../examples/messages/call-pending-realtime.json), [`status-final-registry.json`](../../examples/messages/status-final-registry.json), [`status-cancel.json`](../../examples/messages/status-cancel.json), [`resume-late.json`](../../examples/messages/resume-late.json) | Pending on a real-time channel, cancellation, and a late resume answered 410. |
| | [`status-cancel-after-final.json`](../../examples/messages/status-cancel-after-final.json) | A cancel that arrives after the final result: 410 `gone`, the result stands, and the host polls for it (6.6). |
| | [`call-pending-leak.json`](../../examples/messages/call-pending-leak.json) | A leak report held until the inspection result. |
| | [`call-pending-token.json`](../../examples/messages/call-pending-token.json), [`resume-token-issued.json`](../../examples/messages/resume-token-issued.json) | A prepaid purchase (B.3). |
| | [`call-test-mode-pending.json`](../../examples/messages/call-test-mode-pending.json) | Test mode reaching a final outcome through the pending outcome, within seconds. |
| Trigger | [`subscribe.json`](../../examples/messages/subscribe.json), [`subscription-renew.json`](../../examples/messages/subscription-renew.json), [`subscription-delete.json`](../../examples/messages/subscription-delete.json) | The subscription lifecycle. |
| | [`event-woke.json`](../../examples/messages/event-woke.json), [`event-bill-paid.json`](../../examples/messages/event-bill-paid.json) | Events that wake a waiting run by correlation. |
| | [`event-started.json`](../../examples/messages/event-started.json), [`event-outage-started.json`](../../examples/messages/event-outage-started.json) | Events that start a run. |
| | [`event-ignored.json`](../../examples/messages/event-ignored.json) | An event that matches nothing. |
| | [`event-poll.json`](../../examples/messages/event-poll.json) | Poll delivery with a cursor. |
| Options | [`options-depends-on.json`](../../examples/messages/options-depends-on.json), [`options-search.json`](../../examples/messages/options-search.json) | Dependent and searchable pickers. |

## B.3 Walk-through: buying prepaid electricity on a USSD menu

A person dials a USSD code to buy electricity. The flow belongs to the host; the utility is an FCP system (`electricity-utility-tanzania`).

1. **Check the meter.** The menu asks for the meter number and calls `validate_meter` with `deadline_ms: 2000` ([`call-realtime-ussd.json`](../../examples/messages/call-realtime-ussd.json)). The answer is `valid`, with the customer's name partly masked; the menu shows it so the person can confirm the right meter. Had the answer been `invalid_meter` or `meter_blocked`, the flow would follow those exits instead. No AI is involved, and no guessing.
2. **Start the purchase.** The flow calls `buy_token` for TZS 20,000.00 (`amount_minor: 2000000`). Because the action declares a pending outcome, the host includes a resume target minted for this wait. The system sends a mobile-money prompt to the payer's phone and answers at once with HTTP 202, `awaiting_payment`, and an operation ([`call-pending-token.json`](../../examples/messages/call-pending-token.json)). The USSD session can end here; the run waits durably.
3. **The payer approves.** On their phone, the payer enters their mobile-money PIN. The utility issues the token and pushes the final outcome `token_issued` to the host's resume URL, signed with the connection's secret ([`resume-token-issued.json`](../../examples/messages/resume-token-issued.json)). The host verifies the signature and the timestamp, checks that the token belongs to this wait and that `token_issued` is in the pending outcome's `resolves_to`, validates the output, and answers 200.
4. **Continue.** The run leaves the step on the `token_issued` exit. The 20-digit token is masked to its last four digits in every log (`x-fcp-sensitive: last4`); the flow sends it to the person by SMS in its own wording. Had the payer not answered, the system would have resolved to `payment_expired`; had the push never arrived, the host would have polled the status URL, and at expiry taken the `timeout` exit.

Every branch of this flow was drawn from declarations: the author never wrote a condition on raw JSON.
