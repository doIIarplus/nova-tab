import { useState, useEffect, type ReactNode } from "react";
import { Lock, Fingerprint, Loader2, AlertTriangle } from "lucide-react";
import { isVaultConfigured, isVaultUnlocked, unlockVault } from "@/core/crypto/vault.js";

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
  const [status, setStatus] = useState<"checking" | "locked" | "unlocked" | "no-vault">("checking");
  const [error, setError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  useEffect(() => {
    checkVault();
  }, []);

  async function checkVault() {
    try {
      const configured = await isVaultConfigured();
      if (!configured) {
        setStatus("no-vault");
        return;
      }
      const unlocked = await isVaultUnlocked();
      setStatus(unlocked ? "unlocked" : "locked");
    } catch {
      setStatus("no-vault");
    }
  }

  async function handleUnlock() {
    setError(null);
    setUnlocking(true);
    try {
      const success = await unlockVault();
      if (success) {
        setStatus("unlocked");
      } else {
        setError("Authentication cancelled");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unlock failed");
    } finally {
      setUnlocking(false);
    }
  }

  if (status === "checking") {
    return (
      <div className="min-h-screen bg-surface-950 flex items-center justify-center">
        <div className="fixed inset-0 bg-gradient-to-br from-surface-950 via-surface-900 to-surface-950" />
        <Loader2 className="relative z-10 text-surface-500 animate-spin" size={24} />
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
      <div className="fixed inset-0 bg-[radial-gradient(ellipse_at_top,oklch(0.25_0.05_260/0.3),transparent_70%)]" />

      <div className="relative z-10 flex flex-col items-center gap-6 max-w-sm text-center px-6">
        <div className="w-16 h-16 rounded-2xl bg-surface-800/60 border border-surface-700/50 flex items-center justify-center">
          <Lock size={28} className="text-accent-400" />
        </div>

        <div>
          <h1 className="text-xl font-semibold text-surface-100">Nova Tab is locked</h1>
          <p className="text-sm text-surface-400 mt-1">
            Authenticate with your passkey to unlock your dashboard
          </p>
        </div>

        <button
          onClick={handleUnlock}
          disabled={unlocking}
          className="flex items-center gap-2 px-6 py-3 bg-accent-600 hover:bg-accent-500 disabled:opacity-50 text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
        >
          {unlocking ? (
            <Loader2 size={18} className="animate-spin" />
          ) : (
            <Fingerprint size={18} />
          )}
          {unlocking ? "Waiting for passkey..." : "Unlock with passkey"}
        </button>

        {error && (
          <div className="flex items-center gap-2 text-amber-400 text-xs">
            <AlertTriangle size={14} />
            <span>{error}</span>
          </div>
        )}

        <p className="text-[10px] text-surface-600">
          Credentials are encrypted and require authentication each browser session
        </p>
      </div>
    </div>
  );
}
