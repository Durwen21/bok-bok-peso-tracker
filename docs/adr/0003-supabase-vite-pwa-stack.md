# React + Vite PWA on Supabase

The app is a React + Vite + TypeScript PWA (vite-plugin-pwa) backed by Supabase (Postgres, Auth, row-level security) and hosted on Vercel. We chose a PWA over native apps for one codebase across desktop and phone, and Supabase over a custom backend for cross-device sync with no subscription. Supabase is the lock-in point: RLS policies and Auth live there, so swapping it later means rewriting the access layer.

The chart library is intentionally undecided; it is chosen when v0.3 starts so v0.1 ships no chart dependency.
