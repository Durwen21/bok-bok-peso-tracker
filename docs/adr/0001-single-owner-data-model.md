# Single-owner data model, no households

Every row is owned by exactly one user (`user_id`), and row-level security is a plain owner check. We deliberately did not add a household/workspace layer, even though it would ease sharing with a partner later: the app is for one person, and the extra tables and policies would cost complexity in v0.1 for a feature that may never be used. If sharing is ever wanted, it is a migration, not a rewrite of the access model assumptions in the UI.
