# EXTRA CMS notification release candidate

Apply the push schema, safe-category schema and production-configuration migration together on the target project, without changing existing accounts. The browser will not show notification controls if the service returns unavailable. Keep the default Supabase service role key server-side. The dispatcher has application-level authentication: production-origin GET returns only the public VAPID key, while POST requires a 256-bit value stored in Vault and verified inside the Edge function. Do not deploy the pilot test endpoints or invite tokens.

Verify the Edge function, the Vault configuration, and Cron on the isolated environment before release. Do not write live fixture users or use real contact names. Configure Scheduler only after the deployed endpoint rejects unauthorized requests. Never expose the runner in status output. A notification can show only its category and local date/time; clicking it opens the matching app section. Each real device must opt in. Existing user roles and sign-up are unchanged.

After signed-out/signed-in device transitions, make sure the subscription is not rotated when it already belongs to the active account. If a permission is denied, do not silently retry, create a new subscription, or send a notification. Do not alter the production authentication or 2FA settings in this release.
