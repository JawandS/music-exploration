# Approved work

## R3 · One unlock per browser session · Music Dev Agent

Owner confirmed successful unlock. Currently the page forgets auth on reload. Keep a browser session unlocked on the same hostname through reloads, new tabs, navigation and preview redeploys until explicit lock, browser session ends or credentials rotate. Keep the queue transient. No extra setup or paid requests.

Use a server-validated, host-only HttpOnly session cookie, secure on HTTPS, SameSite protected. No password or bearer in client storage. Prevent cross-origin paid actions and accidental demo-to-paid submissions. Restore session before enabling generation. Lock clears authorization across tabs and stops queued submissions. Preserve anonymous demo, rate limits and error recovery.

Verify refresh, second tab, lock, separate clean browser, invalid cookie, redeploy equivalent, existing phone controls and denied paid calls with fixtures. Review auth independently. Release via normal preview workflow and verify both domains. No live credits. Report any limitations.
