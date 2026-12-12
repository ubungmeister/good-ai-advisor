# Good AI Advisor UI

The React + TypeScript client for Good AI Advisor.

## Development

```powershell
Copy-Item .env.example .env
npm install
npm run dev
```

Before starting the UI, set these values in `.env`:

- `VITE_API_URL`: the running FastAPI API (by default, `http://localhost:8000`).
- `VITE_SUPABASE_URL`: the Supabase project URL.
- `VITE_SUPABASE_PUBLISHABLE_KEY`: the Supabase publishable key.

The example file leaves Supabase values blank. The app can render without
Supabase configuration, but sign-in is unavailable until both settings are
provided. These Vite variables are public browser configuration; never put a
Supabase service-role key in the UI environment.

For a Vercel deployment, set the project root directory to `ui/`; `vercel.json`
contains the SPA fallback rewrite for direct React Router URLs. Set the same
variables in the project's environment settings and redeploy so they are
included in the frontend build.

Useful commands:

```powershell
npm run lint
npm run build
```

For the full project overview and backend setup, see the
[root README](../README.md).
