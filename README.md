# Clinical Recall — PGY2

Australian junior-doctor revision with 500 MCQs/short answers, daily spaced repetition and optional per-account Supabase sync.

## Hosting

Use GitHub Pages: Settings → Pages → Deploy from a branch → main → /(root).
Expected address after Pages is enabled: https://qbixtips-dot.github.io/clinical-recall/

## Supabase

1. Run `supabase-setup.sql` in the dedicated Clinical Recall project SQL Editor.
2. In Authentication → URL Configuration, add `https://qbixtips-dot.github.io/clinical-recall/` as an allowed redirect URL. It can also be the Site URL if this is the primary deployment.
3. Open the website, select Sign in & sync, and create or sign into your Clinical Recall account. Use the same account on every device. Import previous JSON backups after signing in.

The browser uses a publishable key only. Row-level security protects each account's progress. Never add service-role keys or database passwords to this repository. Do not enter patient-identifiable information into revision notes.

Educational material only, not a clinical decision tool. Check current local protocols and senior advice.
