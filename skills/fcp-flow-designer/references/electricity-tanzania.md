# Worked example: prepaid electricity in Tanzania

System: the example manifest `examples/manifests/electricity-utility-tanzania` (system id `example.national-power`, languages `sw` then `en`, capabilities `core`, `async`, `triggers`, `realtime`, `test_mode`). All names, numbers and amounts are fictional.

## Contents

- [The actions and outcomes](#the-actions-and-outcomes)
- [Decision](#decision)
- [USSD: buy a token](#ussd-buy-a-token)
- [The same job on WhatsApp](#the-same-job-on-whatsapp)
- [The same job by SMS](#the-same-job-by-sms)
- [Outage notices with triggers](#outage-notices-with-triggers)
- [Testing](#testing)

## The actions and outcomes

| Action | Effects | Latency | Outcomes (class) |
|---|---|---|---|
| `validate_meter` | reads | instant | `valid` (success: `customer_name_masked`, `tariff_code`, `meter_status`), `invalid_meter` (negative), `meter_blocked` (negative: `reason`) |
| `buy_token` | money, writes, notifies_person | slow | `awaiting_payment` (pending: `payment_ref`, `prompt_expires_at`; resolves to the next three), `token_issued` (success: `token`, `units_kwh`, `receipt_number`, `vat`, `debt_recovered`), `payment_failed` (negative: `reason` = `insufficient_funds` / `declined_by_payer` / `wallet_error`), `payment_expired` (negative), `amount_too_low` (negative: `minimum`), `invalid_meter` (negative, optional) |
| `report_outage` | writes | interactive | `reported` (success: `ticket_id`), `known_outage` (negative: `area_code`, `expected_restore_at`) |

| Trigger | Subject | Correlation | Payload |
|---|---|---|---|
| `example.national-power.outage.started` | `/area_code` | `/area_code` | `area_code`, `at`, `affected_estimate` |
| `example.national-power.outage.restored` | `/area_code` | `/area_code` | `area_code`, `at`, `affected_estimate` |

## Decision

Buying a token moves money and must give the same answer every time: a **flow**. Reporting an outage takes an area code and an optional meter number: a **flow**. A customer who writes "my power keeps cutting out at night, what should I do?" needs explanation: hand over to an **AI** agent or a person, with a menu option to go back to "Nunua LUKU" (buy a token).

## USSD: buy a token

USSD sessions are short and every screen is a round trip, so use the `instant` action live and let the pending payment finish after the session.

```
Screen 1  "Karibu. 1 Nunua LUKU  2 Ripoti kukatika kwa umeme"          (Welcome. 1 Buy token 2 Report outage)
Screen 2  "Weka namba ya mita (tarakimu 11):"                          (Enter meter number, 11 digits)
          → check locally against ^[0-9]{11}$ before calling; three tries, then end
Step A    validate_meter { meter_number }                               instant, reads
  valid          → Screen 3 "Mita ya J*** M******. Weka kiasi (TZS):"   (Meter of …. Enter amount)
  invalid_meter  → "Namba ya mita haitambuliki." back to Screen 2      (Meter number not recognised)
  meter_blocked  → reason → "Mita imezuiwa. Piga 0800 000 000."  end   (Meter blocked. Call …)
  error          → "Huduma haipatikani kwa sasa. Jaribu tena baadaye." end
  timeout        → same as error (a read: safe to try again later)
Screen 4  "Lipa TZS 20,000 kwa mita 14702238815 kutoka 0700***123? 1 Ndiyo 2 Hapana"   (confirm)
Step B    buy_token { meter_number, amount: { amount_minor: 2000000, currency: "TZS" }, payer_phone }
  amount_too_low   → "Kiwango cha chini ni TZS 1,000." back to Screen 3     (minimum from output.minimum)
  awaiting_payment → hold; end the session with
                     "Thibitisha malipo kwa PIN kwenye simu yako. Tokeni itatumwa kwa SMS."
                     (Approve the payment with your PIN. The token will come by SMS.)
     token_issued    → SMS "Tokeni: 5719 2046 8831 0472 9916. kWh 57.9. Risiti RCP-2027-0414-88213."
     payment_failed  → SMS by reason: insufficient_funds "Salio halitoshi." / declined_by_payer "Umesitisha malipo." / wallet_error "Tatizo la mtandao wa malipo."
     payment_expired → SMS "Ombi la malipo limeisha muda. Piga *150*00# kujaribu tena."
     timeout (wait expired) → SMS "Hatujapata jibu la malipo. Usilipe tena; tutakujulisha." and hand to support
  invalid_meter (optional) → wire to the same message as Step A's invalid_meter
  error / timeout of the call itself → see below
```

Notes:

- `payer_phone` is an **input** (the mobile-money number to charge), mapped from the session's phone number or asked for. It is marked `last4`, so logs show only the last four digits.
- Amount entry: the person types `20000`; TZS has two minor digits in ISO 4217, so the flow sends `amount_minor: 2000000` (§2.6). Show amounts without decimals if that is local practice, but compute with the minor unit.
- The step holds on `awaiting_payment` (FCP-RES-030). On many networks a mobile-money prompt cannot appear while the person's own USSD session is open, so ending the session right after the pending result is part of the design, not a failure.
- The final messages go by SMS because the USSD session is gone. Keep the token readable: groups of four digits.
- **Timeout or `effect_unknown` on `buy_token`**: the payment may have started (FCP-OUT-015). Do not call `buy_token` again from the flow: a new visit means a new idempotency key and possibly a second charge. Send "Tunathibitisha malipo yako; usilipe tena" (We are checking your payment; do not pay again) and route the case to support with the meter number and time.
- `deadline_ms` on USSD: the builder sends at most 5000 ms for the whole step on real-time channels (FCP-PROF-016); the example call uses 2000 ms for `validate_meter` and 3000 ms for `buy_token`, and the system answers the 202 at once.

## The same job on WhatsApp

The actions, exits and rules are the same; only the rendering changes.

- Start from a button or keyword ("LUKU"). Ask for the meter number as text; validate the pattern before calling.
- After `valid`, show the masked name and offer amounts as list rows (TZS 5,000 / 10,000 / 20,000 / 50,000 / Other), at most ten rows.
- Confirm with two buttons: "Lipa" (Pay) and "Ghairi" (Cancel).
- On `awaiting_payment`, send "Tumetuma ombi la malipo kwa 0700***123. Thibitisha kwa PIN." and hold. The conversation stays open, so the final outcome can arrive in the same chat; most payments resolve within minutes, well inside WhatsApp's 24-hour reply window. If the wait could outlast it, the final message needs an approved template.
- `token_issued`: send the token as its own message so it is easy to copy.

## The same job by SMS

- Command format: `LUKU <meter> <amount>`, for example `LUKU 14702238815 20000`. Parse the command with a strict pattern in the flow; anything else gets a help reply ("Tuma: LUKU <namba ya mita> <kiasi>"). This is the flow reading the person's structured input, not parsing a system response.
- Call `validate_meter`, then reply with the masked name and ask for confirmation ("Jibu NDIYO kulipa TZS 20,000"). Only then call `buy_token`.
- Pending, final and error messages as for USSD.

## Outage notices with triggers

`outage.started` and `outage.restored` carry no person; the payload is about an area. Design:

```
Flow "Outage notice" starts on trigger outage.started (filter: area_codes the utility office serves)
  1. Look up customers who opted in to notices for data.area_code (the builder's own contact list)
  2. Send each: "Umeme umekatika eneo KIN-04 tangu 19:42. Tunashughulikia."   (Power is off in KIN-04 since 19:42. We are working on it.)
  3. Wait for event outage.restored, correlation /area_code = data.area_code, limit 48 hours
       event   → send "Umeme umerudi eneo KIN-04." to the same list; end
       timeout → alert the utility's operations desk; end
```

- One run per area waits on `/area_code`, so no two waits share a value (FCP-TRG-028). The example exchange `event-outage-started.json` shows the host answering `started` for this design.
- Do **not** make each person's "report outage" run wait for `outage.restored` on their area code: many runs would wait on the same value, and the builder must refuse that flow or wake only the earliest run. Let the area run notify everyone instead.
- Messages from an event-started run go through the tenant's consent and opt-out rules (FCP-PROF-012); a notice list should hold only people who asked for it.
- Events may arrive out of order (FCP-TRG-029): if `restored` arrives before `started` for the same area, the "started" run should check whether a restore already happened, or the builder can keep unmatched events for a documented time (FCP-TRG-030).

Reporting an outage (`report_outage`): ask for the area code (a list of the person's usual areas, or typed), optionally the meter number; `reported` → "Asante. Tiketi T-…"; `known_outage` → "Tunajua kuhusu tatizo eneo hili; tunatarajia umeme kurudi saa …" using `expected_restore_at`; `error`/`timeout` → apologise and offer to try later (this write is not money; a second report is harmless, but still do not loop automatically).

## Testing

- Simulate each exit offline from the manifest's examples: there is one example per `buy_token` outcome, including `token_issued` and `payment_expired` (FCP-CONF-008, FCP-DISC-025).
- The system lists `test_mode`: run the flow in test mode (no payment prompt is sent, FCP-PROF-018) and force synchronous outcomes such as `amount_too_low` and `invalid_meter` with `test_outcome` (FCP-PROF-020).
- Force the *final* outcome of the pending payment with `test_outcome` too: `"test_outcome": "payment_failed"` gets `awaiting_payment` at once, with `poll_after_s` of at most 10, and then `payment_failed` on the next poll or resume push, so the flow's wait and its SMS paths run end to end (FCP-PROF-036). The example exchange `call-test-mode-pending.json` does this for `token_issued`.
- Test outage flows with a test subscription (FCP-PROF-024); test events never start live runs (FCP-PROF-025).
- Walk the USSD screens on a real handset: screen length, session timeout, and that the payment prompt arrives after the session ends.
