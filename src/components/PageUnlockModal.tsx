import { useState, useRef, useEffect } from "react";
import { Lock, KeyRound, ShieldCheck, AlertCircle } from "lucide-react";
import { cn } from "@/lib/cn.js";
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
  const inputRef = useRef<HTMLInputElement>(null);
  const unlock = usePageSecurityStore((s) => s.unlock);
  const setCurrentPage = usePageStore((s) => s.setCurrentPage);

  useEffect(() => {
    getPageLockConfig(pageId).then(setConfig);
  }, [pageId]);

  useEffect(() => {
    if (inputRef.current) inputRef.current.focus();
  }, [showRecovery]);

  const triggerError = (msg: string) => {
    setError(msg);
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
    if (!config || cooldown) return;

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
        triggerError("TOTP not configured");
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
    <DialogOverlay onClose={onClose} label="Unlock page" className="fixed inset-0 z-[200] flex items-center justify-center" style={{ fontSize: "16px" }}>
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div
        className={cn(
          "relative bg-surface-900 border border-surface-700/50 rounded-2xl shadow-2xl p-6 w-full max-w-xs mx-4 transition-transform",
          shake && "animate-[shake_0.5s_ease-in-out]",
        )}
      >
        {/* Header */}
        <div className="flex flex-col items-center gap-3 mb-6">
          <div className="w-12 h-12 rounded-full bg-surface-800 border border-surface-700/50 flex items-center justify-center">
            <Lock size={20} className="text-surface-400" />
          </div>
          <div className="text-center">
            <h3 className="text-base font-medium text-surface-100">{pageName}</h3>
            <p className="text-xs text-surface-500 mt-1">
              {lockType === "pin" ? "Enter your PIN to unlock" : "Enter code from your authenticator app"}
            </p>
          </div>
        </div>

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
              if (e.key === "Escape") onClose();
            }}
            placeholder={placeholder}
            disabled={cooldown}
            className={cn(
              "w-full px-4 py-3 rounded-xl bg-surface-800 border text-center text-lg tracking-[0.3em] font-mono",
              "text-surface-100 placeholder:text-surface-600 placeholder:tracking-normal placeholder:text-sm",
              "focus:outline-none focus:ring-2 focus:ring-accent-500/50 transition-colors",
              error ? "border-red-500/50" : "border-surface-700/50",
              cooldown && "opacity-50 cursor-not-allowed",
            )}
            autoComplete="off"
          />

          {error && (
            <div className="flex items-center gap-1.5 text-xs text-red-400">
              <AlertCircle size={12} />
              <span>{error}</span>
            </div>
          )}

          <button
            onClick={handleSubmit}
            disabled={cooldown || (showRecovery ? !recoveryCode : !code)}
            className={cn(
              "w-full py-2.5 rounded-xl text-sm font-medium transition-colors",
              "bg-accent-500/20 text-accent-400 hover:bg-accent-500/30",
              "disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer",
            )}
          >
            {cooldown ? "Please wait..." : "Unlock"}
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
            className="w-full mt-3 text-xs text-surface-500 hover:text-surface-300 transition-colors cursor-pointer"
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
