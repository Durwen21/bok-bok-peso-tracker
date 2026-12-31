# Settings "App" section: install, updates, and a hard "Clear all data"

Settings needed an install prompt, service-worker updates with a notification, an update check in Settings, and a "Clear all data" action.

## Decisions

- **Updates are user-approved.** The service worker uses `registerType: 'prompt'`, not `autoUpdate`. A silent reload could discard a half-typed Transaction. A new version shows an in-app banner ("A new version is ready. Update") and the same state in Settings. The app also checks on launch, when it returns to the foreground, and hourly.
- **Notification is in-app only.** No push, no Notifications permission prompt. Push needs a server and a permission ask that this single-user app does not warrant.
- **Install** uses the browser's `beforeinstallprompt` where it exists, and a short "Share, then Add to Home Screen" explainer on iOS Safari, which has no install API. A dismissible banner offers it once; Settings always offers it.
- **Clear all data is a hard delete, and the one exception to ADR-0002.** Everything else is soft-delete and the API role has no DELETE grant. `clear_all_data()` is a `security definer` function that deletes only `auth.uid()`'s Transactions, Transfers and Accounts, replaces Categories with the defaults, and is executable by `authenticated` only. The app then wipes this device (preferences, caches, service worker) and signs out. Irreversible, so the UI requires typing `DELETE`.
