# 2FA pilot: disabled until the complete recovery test passes

This branch only stages database and backend recovery code. It does not enroll anyone, change production policy, or install a function.

Before any rollout:
1. Review and migrate a test project. Register optional TOTP in the app with the provider's enroll/challenge/verify flows. Prompt AAL2 before loading business data and never save/display TOTP secrets after enrollment. Recovery must require a fresh TOTP from an active CRM administrator, secure verification of the agent, and an audit log.
2. Add per-target atomic locking to the recovery audit (the current preliminary check is not a concurrency lock). Handle an interrupted password rotation before allowing a retry. Prove cold starts and deployment compatibility in preview. Allow the exact preview origin only in the isolated pilot.
3. Prove that old access and refresh sessions fail after administrative password rotation and before reset; the staged data policy checks the live session and enforces AAL2 if a verified factor exists. Confirm multi-factor list/delete and SMTP reset are supported in the deployed GoTrue version. Do not expose any service-role credential or reset links.
4. Verify a real browser flow for TOTP enrollment, two accounts, wrong/expired TOTP, non-admin and cross-agent denial, lost-device recovery, audit, and re-enrollment. Use synthetic accounts only and no real agents. After the test, remove all temporary profiles, factors, and data; only then decide whether to publish as opt-in.
