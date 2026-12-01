import { useState, useEffect, type ReactNode } from "react";
import { Lock, Fingerprint, Loader2, AlertTriangle } from "lucide-react";
import { isVaultConfigured, isVaultUnlocked, unlockVault } from "@/core/crypto/vault.js";
import { useThemeStore } from "@/stores/theme-store.js";
import { buttonClass } from "@/components/ui/button-styles.js";

interface VaultGateProps {
  children: ReactNode;
}

/**
 * Gates the dashboard behind passkey authentication when the vault is configured.
 * If no vault is set up, renders children immediately.
 * If vault is set up but locked (new browser session), shows unlock prompt.
 * If vault is unlocked, renders children.
 */
export function VaultGate({ children }: VaultGateProps) {
  // Start in "checking" so a locked dashboard never flashes on screen (and
  // its widgets never mount) before the vault check resolves. The check is a
  // single storage read, so the blank frame is imperceptible.
  const [status, setStatus] = useState<"checking" | "locked" | "unlocked" | "no-vault">("checking");
  const [error, setError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  const vaultTimeout = useThemeStore((s) => s.vaultTimeout);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const configured = await isVaultConfigured();
        if (cancelled) return;
        if (!configured) {
          setStatus("no-vault");
          return;
        }
        const unlocked = await isVaultUnlocked(vaultTimeout ?? 0);
        if (cancelled) return;
        setStatus(unlocked ? "unlocked" : "locked");
      } catch {
        if (!cancelled) setStatus("no-vault");
      }
    })();
    return () => { cancelled = true; };
  }, [vaultTimeout]);

  async function handleUnlock() {
    setError(null);
    setUnlocking(true);
    try {
      const success = await unlockVault();
      if (success) {
        setStatus("unlocked");
      } else {
        setError("Passkey prompt was cancelled — try again when you're ready");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't unlock — try your passkey again");
    } finally {
      setUnlocking(false);
    }
  }

  if (status === "checking") {
    return (
      <div className="min-h-screen bg-surface-950">
        <div className="fixed inset-0 bg-gradient-to-br from-surface-950 via-surface-900 to-surface-950" />
      </div>
    );
  }

  if (status === "no-vault" || status === "unlocked") {
    return <>{children}</>;
  }

  // Locked state — show unlock prompt
  return (
    <div className="min-h-screen bg-surface-950 flex items-center justify-center">
      <div className="fixed inset-0 bg-gradient-to-br from-surface-950 via-surface-900 to-surface-950" />
      <div className="fixed inset-0 bg-[radial-gradient(ellipse_at_top,color-mix(in_oklch,var(--color-accent-500)_12%,transparent),transparent_70%)]" />

      <div className="relative z-10 flex flex-col items-center gap-6 max-w-sm text-center px-6" style={{ fontSize: "16px" }}>
        <div className="w-12 h-12 rounded-xl bg-surface-800/60 ring-1 ring-surface-700/50 flex items-center justify-center">
          <Lock size={20} className="text-accent-400" aria-hidden />
        </div>

        <div>
          <h1 className="text-xl font-semibold text-surface-50">Nova Tab is locked</h1>
          <p className="text-sm text-surface-400 mt-2">
            Use your passkey to unlock your dashboard.
          </p>
        </div>

        <button
          onClick={handleUnlock}
          disabled={unlocking}
          autoFocus
          className={buttonClass("primary", "lg", "min-w-[220px]")}
        >
          {unlocking ? (
            <Loader2 size={20} className="animate-spin" aria-hidden />
          ) : (
            <Fingerprint size={20} aria-hidden />
          )}
          {unlocking ? "Waiting for passkey…" : "Unlock with passkey"}
        </button>

        {error && (
          <div role="alert" className="flex items-center gap-2 text-warning-default text-sm">
            <AlertTriangle size={16} aria-hidden />
            <span>{error}</span>
          </div>
        )}

        <p className="text-xs text-surface-500">
          Credentials are encrypted and need a passkey once per browser session.
        </p>
      </div>
    </div>
  );
}
