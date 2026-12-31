# Last-write-wins sync, client-generated IDs, soft deletes

Offline edits (v0.4) resolve conflicts with whole-row last-write-wins using `updated_at`. We chose this over field-level merge or manual conflict prompts because there is one user on two devices, so true conflicts are rare and a simple, explainable rule is enough.

Because this is hard to retrofit, v0.1 already adopts the shape it needs: every table uses client-generated UUID primary keys, every row has `updated_at`, and deletes are soft (`deleted_at`) so a delete can sync like any other edit. Queries must exclude soft-deleted rows.
