# EXTRA CMS Web Push pilot

Current live release supports Home Screen installation and a privacy-safe service worker. No Push subscription or scheduled sending is active.

- Apply the additive SQL migration on an authorized test database, not unreviewed on production.
- Implement an opt-in per-device Subscribe/Disable interface; permission must follow a direct tap. Validate the signed-in owner and device association on a shared browser. Do not silently reuse a subscription when users switch.
- Add an optional local `Ora e kujtesës` field, saving an explicit timestamp using Europe/Tirane. Test date boundaries, cancelling an appointment, and changing assignee.
- Deploy the Edge Function with server-side VAPID and runner credentials. Store them only in Supabase secrets and Vault. Never add them to this branch, browser storage, or logs. Use a least-privileged invocation through a secret header; do not disable gateway checks without verifying the replacement authentication.
- Finish per-device retry and expiry behavior; make sure cancellation and reassignment cannot deliver stale jobs. Configure a minutely Supabase Cron test, no third-party push service required beyond platform endpoints.
- End-to-end gate: synthetic data and isolated iPhone + Android opt-in, assignment, reminder, try with app backgrounded, unsubscribe/sign-out and no disclosure on lock screen. No real agency notifications in the pilot.


## Pilot checkpoint, 15 December 2026

- Tested the corrected migration in an embedded PostgreSQL engine with fixture tables and synthetic users: assignment and reassignment, cancellation after claim, winter/summer Europe/Tirane offsets, device ownership policies, and a service-only claim function.
- Tested the dispatcher and service worker using synthetic transport: assignments and follow-ups, cancellation between devices, partial retry retried only the failed device, invalid runner request refused, and no custom notification text on the lock screen. Simulated switching accounts on one device: sign-out deletes/unsubscribes the original device, and the next agent must separately opt in.
- An in-flight request already accepted by a platform provider cannot be recalled; retries after an indeterminate transport failure cannot be promised exactly once. Real push delivery, real device permission and sign-out, preview origin configuration, scheduler, and secure hosted secret provisioning are still unverified. No production migration, deployment, notification, or MFA change was made.
