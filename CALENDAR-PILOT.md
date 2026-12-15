# EXTRA CMS calendar pilot (Google and Apple)

No opt-ins or real account connections are created by this change. The pilot
defaults off for everyone. CRM is the only place to edit. For the first trial,
both providers subscribe to a private ICS calendar: **Apple** uses the iPhone
subscription prompt and **Google** uses Calendar on the web → Other calendars
→ + → From URL. The subscribed Google calendar can then be made visible on
the same Google account on the phone. These are subscriptions, not one-time
imports or Google OAuth. Google and Apple each control their refresh cadence;
existing CRM push notifications remain separate.

## Staging only
1. Apply the additive migration in an isolated Supabase project with the CRM
   schema. Deploy `cms-calendar` with gateway JWT verification disabled
   for this function only: calendar providers authenticate by secret link.
   Never use a production service key in a test project. Confirm valid GET and
   HEAD return `text/calendar`, missing and revoked links return 404, and
   anonymous RPC access to feed data is denied.
2. Run a stage frontend pointed at this project. Add only authorized pilot
   users to the private allow-list. Use fictional entries. Desktop and mobile
   show **Cilësime → Kalendari** only for allowed active accounts that meet
   the existing sign-in/2FA requirements.
3. Subscribe once on Google Calendar web and show the calendar on Android.
   Subscribe from Apple Calendar on an iPhone without needing a Google account.
   Create and reschedule one fictional task and one timed follow-up. Check
   reassignment, completion, deletion, revocation, no duplicates, and that
   another account sees none of the first account's entries. Record actual
   refresh intervals without promising an instantaneous calendar update.
4. Delete synthetic appointments and disable/remove test subscriptions after
   the trial. Do not merge or roll out to the team before the device tests.

The feeds contain an allowlisted label, opaque UID, date/time, and a link back
to sign-in. No names, addresses, free text, attendees, alarms or contact IDs.
Each provider has a separate 256-bit key; only a digest is stored. Anyone with
the original link can fetch that provider's stripped calendar until revoked;
treat it as a password. Turning off a feed prevents future reads; unsubscribe
in the calendar client to remove local copies. Revoking one provider does not
affect the other.
