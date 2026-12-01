import { Link } from "react-router-dom";
import { LoginForm } from "../../forms";
import { useLogout } from "../../hooks";
import { useAuthStore } from "../../store";
import { supabase } from "../../lib/supabase";

export function LoginPage() {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const logout = useLogout();

  return (
    <section aria-label="Supabase sign-in">
      <h2>Sign in</h2>
      <Link to="/">Back to chat</Link>

      {!supabase ? (
        <p role="status">
          Sign-in is unavailable. Configure VITE_SUPABASE_URL and
          VITE_SUPABASE_PUBLISHABLE_KEY to enable it.
        </p>
      ) : status === "checking" ? (
        <p>Checking sign-in...</p>
      ) : status === "authenticated" ? (
        <>
          <p>Signed in as {user?.email ?? "your account"}</p>
          <button
            type="button"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
          >
            {logout.isPending ? "Signing out..." : "Sign out"}
          </button>
          {logout.isError && (
            <p role="alert">Unable to sign out. Please try again.</p>
          )}
        </>
      ) : (
        <LoginForm />
      )}
    </section>
  );
}
