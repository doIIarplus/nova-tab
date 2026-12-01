import { useState, useRef, useEffect } from "react";
import { Lock, KeyRound, ShieldCheck, AlertCircle } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { buttonClass } from "@/components/ui/button-styles.js";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
import { getPageLockConfig, setPageLockConfig } from "@/core/auth/page-lock-store.js";
import { sha256 } from "@/core/auth/page-lock-crypto.js";
import { usePageSecurityStore } from "@/stores/page-security-store.js";
import { usePageStore } from "@/stores/page-store.js";
import * as OTPAuth from "otpauth";
import type { PageLockConfig } from "@/core/auth/page-lock-store.js";

interface PageUnlockModalProps {
  pageId: string;
  pageName: string;
  lockType: "pin" | "totp";
  onClose: () => void;
  onUnlocked: () => void;
}

export function PageUnlockModal({
  pageId,
  pageName,
  lockType,
  onClose,
  onUnlocked,
}: PageUnlockModalProps) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [shake, setShake] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [cooldown, setCooldown] = useState(false);
  const [showRecovery, setShowRecovery] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [config, setConfig] = useState<PageLockConfig | null>(null);
  const [configMissing, setConfigMissing] = useState(false);
  const [checking, setChecking] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const unlock = usePageSecurityStore((s) => s.unlock);
  const setCurrentPage = usePageStore((s) => s.setCurrentPage);

  useEffect(() => {
    let cancelled = false;
    getPageLockConfig(pageId)
      .then((c) => {
        if (cancelled) return;
        setConfig(c);
        setConfigMissing(c === null);
      })
      .catch(() => {
        if (!cancelled) setConfigMissing(true);
      });
    return () => { cancelled = true; };
  }, [pageId]);

  // Refocus after switching modes and after the cooldown re-enables the
  // input (disabling it drops focus to <body>).
  useEffect(() => {
    if (!cooldown) inputRef.current?.focus();
  }, [showRecovery, cooldown]);

  const triggerError = (msg: string) => {
    setError(msg);
    // Select the wrong entry so the next attempt just overwrites it.
    requestAnimationFrame(() => inputRef.current?.select());
    setShake(true);
    setTimeout(() => setShake(false), 500);
    setAttempts((a) => {
      const next = a + 1;
      if (next >= 3) {
        setCooldown(true);
        setTimeout(() => setCooldown(false), 2000);
      }
      return next;
    });
  };

  const handleSubmit = async () => {
    if (!config || cooldown || checking) return;
    setChecking(true);
    try {
      await verify(config);
    } finally {
      setChecking(false);
    }
  };

  const verify = async (config: PageLockConfig) => {
    if (showRecovery) {
      const hash = await sha256(recoveryCode.toUpperCase());
      const idx = config.recoveryCodes?.findIndex((h) => h === hash) ?? -1;
      if (idx >= 0) {
        // Remove used recovery code
        const updated = { ...config, recoveryCodes: config.recoveryCodes!.filter((_, i) => i !== idx) };
        await setPageLockConfig(updated);
        await unlock(pageId);
        setCurrentPage(pageId);
        onUnlocked();
        return;
      }
      triggerError("Invalid recovery code");
      return;
    }

    if (lockType === "pin") {
      const hash = await sha256(code);
      if (hash === config.pinHash) {
        await unlock(pageId);
        setCurrentPage(pageId);
        onUnlocked();
        return;
      }
      triggerError("Incorrect PIN");
    } else {
      if (!config.totpSecret) {
        triggerError("This lock's authenticator setup is incomplete — use a recovery code");
        return;
      }
      const totp = new OTPAuth.TOTP({
        issuer: "Nova Tab",
        label: pageName,
        algorithm: "SHA1",
        digits: 6,
        period: 30,
        secret: OTPAuth.Secret.fromBase32(config.totpSecret),
      });
      const delta = totp.validate({ token: code, window: 1 });
      if (delta !== null) {
        await unlock(pageId);
        setCurrentPage(pageId);
        onUnlocked();
        return;
      }
      triggerError("Incorrect code");
    }
  };

  const maxLength = lockType === "pin" ? 6 : showRecovery ? 8 : 6;
  const placeholder = lockType === "pin"
    ? "Enter PIN"
    : showRecovery
      ? "Recovery code"
      : "6-digit code";

  return (
    <DialogOverlay onClose={onClose} label={`Unlock ${pageName}`} className="fixed inset-0 z-[200] flex items-center justify-center" style={{ fontSize: "16px" }}>
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div
        className={cn(
          "relative bg-surface-900 ring-1 ring-surface-700/50 rounded-xl shadow-2xl shadow-black/60 p-6 w-full max-w-xs mx-4 transition-transform",
          shake && "animate-[shake_0.5s_ease-in-out]",
        )}
      >
        {/* Header */}
        <div className="flex flex-col items-center gap-3 mb-6">
          <div className="w-12 h-12 rounded-full bg-surface-800 ring-1 ring-surface-700/50 flex items-center justify-center">
            <Lock size={20} className="text-surface-300" aria-hidden />
          </div>
          <div className="text-center">
            <h3 className="text-lg font-semibold text-surface-50">{pageName}</h3>
            <p className="text-sm text-surface-400 mt-1">
              {showRecovery
                ? "Enter one of your recovery codes."
                : lockType === "pin"
                  ? "Enter your PIN to unlock."
                  : "Enter the code from your authenticator app."}
            </p>
          </div>
        </div>

        {configMissing && (
          <p role="alert" className="mb-3 text-sm text-warning-default text-center">
            This page's lock settings aren't stored in this browser profile, so it
            can't be unlocked here. If it was locked on another device, its
            widgets live there too.
          </p>
        )}

        {/* Input */}
        <div className="space-y-3">
          <input
            ref={inputRef}
            type={showRecovery ? "text" : lockType === "pin" ? "password" : "text"}
            inputMode={showRecovery ? "text" : "numeric"}
            value={showRecovery ? recoveryCode : code}
            onChange={(e) => {
              const val = showRecovery
                ? e.target.value.toUpperCase().slice(0, maxLength)
                : e.target.value.replace(/\D/g, "").slice(0, maxLength);
              if (showRecovery) setRecoveryCode(val);
              else setCode(val);
              setError("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSubmit();
            }}
            aria-label={showRecovery ? "Recovery code" : lockType === "pin" ? "PIN" : "Authenticator code"}
            aria-invalid={!!error}
            placeholder={placeholder}
            disabled={cooldown}
            className={cn(
              "w-full px-4 py-3 rounded-xl bg-surface-800 border text-center text-lg tracking-[0.3em] font-mono",
              "text-surface-100 placeholder:text-surface-500 placeholder:tracking-normal placeholder:text-sm",
              "focus:outline-none focus:ring-2 focus:ring-accent-500/50 transition-colors",
              error ? "border-danger-default/60" : "border-surface-700/50",
              cooldown && "opacity-50 cursor-not-allowed",
            )}
            autoComplete="off"
          />

          {error && (
            <div role="alert" className="flex items-center gap-1.5 text-xs text-danger-default">
              <AlertCircle size={12} />
              <span>{error}</span>
            </div>
          )}

          <button
            onClick={handleSubmit}
            disabled={!config || checking || cooldown || (showRecovery ? !recoveryCode : !code)}
            className={buttonClass("primary", "md", "w-full")}
          >
            {cooldown ? "Too many attempts — wait a moment" : checking ? "Checking…" : "Unlock"}
          </button>
        </div>

        {/* Recovery code toggle (TOTP only) */}
        {lockType === "totp" && (
          <button
            onClick={() => {
              setShowRecovery(!showRecovery);
              setCode("");
              setRecoveryCode("");
              setError("");
            }}
            className="w-full mt-3 py-1 rounded-md text-xs text-surface-400 hover:text-surface-200 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
          >
            {showRecovery ? (
              <span className="flex items-center justify-center gap-1">
                <ShieldCheck size={12} />
                Use authenticator code
              </span>
            ) : (
              <span className="flex items-center justify-center gap-1">
                <KeyRound size={12} />
                Use recovery code
              </span>
            )}
          </button>
        )}
      </div>

      <style>{`
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          10%, 30%, 50%, 70%, 90% { transform: translateX(-4px); }
          20%, 40%, 60%, 80% { transform: translateX(4px); }
        }
      `}</style>
    </DialogOverlay>
  );
}
