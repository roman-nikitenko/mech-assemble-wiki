import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/useAuth";

const BUTTON = "flex min-h-11 items-center rounded-lg bg-accent px-4 font-semibold text-bg hover:brightness-110 disabled:opacity-60";

/** "+ New build" on the public feed: straight to the editor when signed in,
    otherwise a note that builds need an account. */
export function NewBuildButton() {
  const { isAuthenticated, isLoading } = useAuth();
  const [asking, setAsking] = useState(false);

  if (isAuthenticated) {
    return <Link to="/profile/builds/new" className={BUTTON}>+ New build</Link>;
  }

  return (
    <>
      {/* Disabled until we know who this is, so a signed-in player who clicks
          early isn't told to log in. */}
      <button type="button" disabled={isLoading} onClick={() => setAsking(true)} className={BUTTON}>
        + New build
      </button>
      {asking && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Log in to create a build"
          className="fixed inset-0 z-50 flex items-center justify-center bg-bg/80 p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-edge bg-surface p-6 text-center">
            <h2 className="text-lg font-bold">Log in to create a build</h2>
            <p className="mt-2 text-sm text-ink-dim">Builds are saved to your account, so you need to sign in first.</p>
            <div className="mt-4 flex justify-center gap-2">
              <button type="button" onClick={() => setAsking(false)} className="min-h-11 rounded-lg border border-edge px-4 text-sm">
                Not now
              </button>
              <Link to="/login" className={BUTTON}>Log in</Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
