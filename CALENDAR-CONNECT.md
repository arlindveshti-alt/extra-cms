# One-time calendar connection: pilot (not production)

The **Lidhe kalendarin** sheet replaces the manual Google URL flow.

- Google signs in and grants only calendar.app.created. Extra CMS creates and
  manages a secondary calendar. Only times and generic labels are sent. Timed
  entries request a ten-minute Calendar reminder, subject to device settings.
- Apple opens a revocable subscription in Calendar. If the browser does not
  open Calendar automatically, the visible **Hape në Apple Calendar** action
  opens it directly. The address is only a fallback. Apple controls refresh
  and can suppress calendar reminders. Extra CMS never collects an Apple login.
- CRM push is unchanged. Reminders for every self-created Agenda event are not
  part of this calendar connection.

## Isolated setup and test

1. Enable Calendar API in an authorized Google Cloud trial project. Use an
   External Testing consent app, add only willing test accounts, and register
   the isolated Edge callback ending in /cms-calendar-google/google-callback
   on a Web Application client. External Testing grants expire in seven days.
2. Apply both migrations to the isolated project. Deploy both edge functions
   with gateway JWT verification disabled for these two functions only. The
   Google actions still check the CRM signed session and exact front end
   origin; the callback uses single-use state and PKCE. Put
   CMS_CALENDAR_APP_ORIGIN, CMS_GOOGLE_CLIENT_ID, CMS_GOOGLE_CLIENT_SECRET,
   CMS_GOOGLE_ENCRYPTION_KEY (64 lowercase hex characters), CMS_GOOGLE_RUNNER
   (32+ random characters) in stage secrets. Never expose these to the frontend.
3. Call the Google worker via POST with x-cms-calendar-runner. Test an empty
   queue, then one connected synthetic owner. Configure any minutely stage
   scheduler only after passing that test; keep the runner in Vault. Do not
   start production jobs or authorize extra agents.
4. Confirm the browser and OS prompts on real devices with fictional events.
   Verify create, reschedule, cancellation, retry duplicates, disconnect and
   notifications. Google calls in automated tests are mocked. Apple refresh
   and notice preferences need their own on-device check.
5. Disconnect stops future writes and erases the saved credential. It does
   not delete calendars or copies already in the provider. Remove trial
   calendars via the provider. Do not merge before real-device proof.
