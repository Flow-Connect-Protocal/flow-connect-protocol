# Worked example: clinic bookings in the UK

System: the example manifest `examples/manifests/clinic-uk` ("Lakeside Clinic Scheduling", system id `example.lakeside-clinic`, languages `en` then `cy` (Welsh), capabilities `core`, `triggers`, `options`, `conversational`, `test_mode`). All names, numbers and times are fictional.

## Contents

- [The actions and outcomes](#the-actions-and-outcomes)
- [Decision](#decision)
- [Booking over SMS or WhatsApp](#booking-over-sms-or-whatsapp)
- [Cancelling](#cancelling)
- [When the clinic cancels](#when-the-clinic-cancels)
- [Testing](#testing)

## The actions and outcomes

| Action | Effects | Latency | Outcomes (class) |
|---|---|---|---|
| `find_slots` (rev 2) | reads | interactive | `slots_found` (success: `choices`, `first_starts_at`), `no_slots` (negative: `next_available_on`) |
| `book_appointment` (rev 3) | writes, notifies_person | interactive | `booked` (success: `appointment_id`, `starts_at`, `clinician`), `slot_taken` (negative: up to 3 `alternatives` with `slot_id`, `starts_at`), `not_registered` (negative, optional: `registration_url`) |
| `cancel_appointment` (rev 1) | writes, notifies_person | interactive | `cancelled` (success), `not_found` (negative), `too_late` (negative: `cancellation_fee`, `starts_at`) |

- `find_slots` requests the `channel` context field so it can return shorter labels for SMS, USSD and voice; `book_appointment` requests `contact.ref` to link repeat bookings without learning who the patient is.
- `service_id` and `clinician_id` are **options** fields: at design time the builder fetches the clinic's services and clinicians to pick from (chapter 8). `clinician_id` depends on `service_id`.

Trigger `example.lakeside-clinic.appointment.cancelled_by_clinic`: subject and correlation `/appointment_id`; payload `appointment_id`, `starts_at`, `service_id`, `reason_code` (`clinician_unavailable`, `facility_closed`, `other`), `patient_phone`; the conversational profile names `/patient_phone` as the person.

## Decision

Finding and booking a slot follows fixed rules: a **flow**. A patient who writes "I've had a sore knee for weeks, which service should I book?" needs judgement: **hybrid** if the clinic only wants the message sorted into one of its services (AI picks from the closed list of service ids, the patient confirms, the flow books), or hand over to a person. Medical advice is neither flow nor a general AI's job; route it to clinical staff.

## Booking over SMS or WhatsApp

```
Start    keyword BOOK (SMS) or "Book an appointment" button (WhatsApp)
Ask      service (WhatsApp list of the services the author picked; SMS numbered menu)
Step A   find_slots { service_id, earliest: today, max_results: 5 }           reads, interactive
  slots_found → render output.choices: SMS "Reply 1 Tue 6 Apr 09:15, 2 Tue 6 Apr 10:30 …"; WhatsApp list rows
                the reply maps to the chosen choice's id (FCP-PROF-010)
  no_slots    → "No free times. The next free day is Mon 12 Apr. Reply YES to see times then."
                (YES runs Step A again with earliest = output.next_available_on)
  error / timeout → "Sorry, booking is unavailable right now. Please call 01632 960 000." end
Step B   book_appointment { patient_phone, service_id, slot_id: chosen id }    writes, notifies_person
  booked         → "Booked: Tue 6 Apr 09:15 with {clinician}. Ref {appointment_id}. Reply CANCEL to cancel."
  slot_taken     → "That time has just gone. Nearest free times:" + output.alternatives
                   (WhatsApp: up to three buttons fit exactly; SMS: numbered) → Step B again with the new slot_id
  not_registered → "Please register first: {registration_url}"  (optional outcome; wire it, the link helps)
  error          → "We could not book that. Please call 01632 960 000." end
  timeout        → "We could not confirm your booking yet. Please don't book again; reception will text you." hand to reception
```

Notes:

- `patient_phone` is an input: map it from the conversation's phone number. It is marked `last4` in the manifest, so run logs show only the last four digits.
- Show `starts_at` in the patient's time zone (`Europe/London`) and the session's language. The manifest offers Welsh (`cy`), so a Welsh conversation gets Welsh titles from the system and the flow's own Welsh wording.
- Going back from `slot_taken` to Step B is a new visit with a new idempotency key (§10.2). That is right here: it books a different slot. What must never loop automatically is a retry after `timeout` on the same booking.
- `timeout` on `book_appointment`: the booking may exist (FCP-OUT-015). There is no read action to check, so hand over to reception rather than calling again.
- Add a limit to the `slot_taken` loop (for example three rounds), then offer a call back.

## Cancelling

```
Start    reply CANCEL to the booking message (the run kept appointment_id) or keyword CANCEL A-20931
Confirm  "Cancel your appointment on Tue 6 Apr 09:15? Reply YES or NO."
Step C   cancel_appointment { appointment_id, reason_code: "patient_request" }   writes, notifies_person
  cancelled → "Cancelled. Reply BOOK to choose another time."
  not_found → "We couldn't find that appointment. Please check the reference."
  too_late  → "It's too late to cancel free of charge: a fee of £25.00 applies for the appointment at 14:00. Please call reception to cancel."
              (fee from output.cancellation_fee: GBP amount_minor 2500 → £25.00)
  error / timeout → "We couldn't cancel online. Please call 01632 960 000."
```

`reason_code` is a labelled list in the manifest (`patient_request`, `feeling_better`, `other`); ask the patient only if the clinic wants it, otherwise use the default.

## When the clinic cancels

The trigger `appointment.cancelled_by_clinic` can be used two ways:

1. **Start a run** per event: "Sorry, the clinic had to cancel your appointment on Tue 6 Apr 09:15 ({reason_code} as your own wording). Reply BOOK to choose a new time." The person comes from the payload's `patient_phone` (the conversational contact pointer), and the builder applies consent and opt-out rules before sending (FCP-PROF-012). Map `reason_code` to your own text; never show raw codes.
2. **Wake a waiting run**: a reminder run created at booking waits for `cancelled_by_clinic` with correlation `/appointment_id` = the booked `appointment_id`, and a timeout set to the reminder time (for example 24 hours before `starts_at`).
   - event → the run apologises and offers new times (Step A).
   - timeout → the run sends the reminder ("Reminder: your appointment is tomorrow at 09:15").
   An appointment id is unique to one booking, so no two runs wait on the same value (FCP-TRG-028).

If both are published, one event both wakes the reminder run and starts a new run (the acknowledgement says `woke`, which wins over `started`, §7.4). Make sure only one of the two designs messages the patient.

## Testing

- Simulate each outcome offline from the manifest examples (FCP-CONF-008).
- The clinic lists `test_mode`: in test mode nothing is booked and nobody is messaged by the clinic (FCP-PROF-018). Force `slot_taken` with `test_outcome` to test the alternatives loop; the example exchange `call-test-mode.json` does exactly that.
- Test the cancellation event with a test subscription (FCP-PROF-024).
- Check SMS length with real slot labels, and that WhatsApp shows the three alternatives as buttons.
