import { useState, useRef, useEffect } from "react";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
import {
  Lock,
  KeyRound,
  Smartphone,
  Copy,
  Check,
  ArrowLeft,
  ArrowRight,
  ShieldOff,
  AlertCircle,
} from "lucide-react";
import { cn } from "@/lib/cn.js";
import {
  getPageLockConfig,
  setPageLockConfig,
  deletePageLockConfig,
} from "@/core/auth/page-lock-store.js";
import {
  sha256,
  generateRecoveryCodes,
  hashRecoveryCodes,
} from "@/core/auth/page-lock-crypto.js";
import { usePageStore } from "@/stores/page-store.js";
import { usePageSecurityStore } from "@/stores/page-security-store.js";
import * as OTPAuth from "otpauth";
import QRCode from "qrcode";
import type { PageLockConfig } from "@/core/auth/page-lock-store.js";

interface PageLockSetupModalProps {
  pageId: string;
  pageName: string;
  onClose: () => void;
}

type Step =
  | "choose"
  | "verify-current"
  | "pin-set"
  | "totp-scan"
  | "totp-verify"
  | "recovery-codes"
  | "remove-auth"
  | "done";

export function PageLockSetupModal({
  pageId,
  pageName,
  onClose,
}: PageLockSetupModalProps) {
  const updatePage = usePageStore((s) => s.updatePage);
  const lock = usePageSecurityStore((s) => s.lock);

  const [step, setStep] = useState<Step>("choose");
  const [existingConfig, setExistingConfig] = useState<PageLockConfig | null>(null);
  const [loading, setLoading] = useState(true);

  // PIN state
  const [pin, setPin] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [pinError, setPinError] = useState("");

  // TOTP state
  const [totpSecret, setTotpSecret] = useState("");
  const [totpUri, setTotpUri] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [verifyCode, setVerifyCode] = useState("");
  const [totpError, setTotpError] = useState("");
  const [secretCopied, setSecretCopied] = useState(false);

  // Recovery codes
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [savedAck, setSavedAck] = useState(false);
  const [codesCopied, setCodesCopied] = useState(false);

  // Verify current lock before allowing changes
  const [verifyCurrentCode, setVerifyCurrentCode] = useState("");
  const [verifyCurrentError, setVerifyCurrentError] = useState("");
  const [pendingAction, setPendingAction] = useState<"pin" | "totp" | null>(null);

  // Remove auth
  const [removeCode, setRemoveCode] = useState("");
  const [removeError, setRemoveError] = useState("");

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getPageLockConfig(pageId).then((c) => {
      setExistingConfig(c);
      setLoading(false);
    });
  }, [pageId]);

  useEffect(() => {
    if (inputRef.current) inputRef.current.focus();
  }, [step]);

  // Require verification of current lock before changing it
  const startChangeLock = (action: "pin" | "totp") => {
    if (existingConfig) {
      setPendingAction(action);
      setVerifyCurrentCode("");
      setVerifyCurrentError("");
      setStep("verify-current");
    } else if (action === "pin") {
      setStep("pin-set");
    } else {
      initTotp();
    }
  };

  const handleVerifyCurrent = async () => {
    if (!existingConfig) return;

    if (existingConfig.lockType === "pin") {
      const hash = await sha256(verifyCurrentCode);
      if (hash !== existingConfig.pinHash) {
        setVerifyCurrentError("Incorrect PIN");
        return;
      }
    } else {
      const totp = new OTPAuth.TOTP({
        issuer: "Nova Tab",
        label: pageName,
        algorithm: "SHA1",
        digits: 6,
        period: 30,
        secret: OTPAuth.Secret.fromBase32(existingConfig.totpSecret!),
      });
      const delta = totp.validate({ token: verifyCurrentCode, window: 1 });
      if (delta === null) {
        setVerifyCurrentError("Incorrect code");
        return;
      }
    }

    // Verified — proceed to the pending action
    if (pendingAction === "pin") {
      setStep("pin-set");
    } else {
      initTotp();
    }
    setPendingAction(null);
  };

  // Generate TOTP when entering scan step
  const initTotp = async () => {
    const secret = new OTPAuth.Secret({ size: 20 });
    const totp = new OTPAuth.TOTP({
      issuer: "Nova Tab",
      label: pageName,
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      secret,
    });
    const uri = totp.toString();
    setTotpSecret(secret.base32);
    setTotpUri(uri);
    try {
      const url = await QRCode.toDataURL(uri, {
        width: 200,
        margin: 2,
        color: { dark: "#e2e8f0", light: "#00000000" },
      });
      setQrDataUrl(url);
    } catch {
      // QR generation failed — user can use manual entry
    }
    setStep("totp-scan");
  };

  const verifyTotp = () => {
    const totp = new OTPAuth.TOTP({
      issuer: "Nova Tab",
      label: pageName,
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(totpSecret),
    });
    const delta = totp.validate({ token: verifyCode, window: 1 });
    if (delta !== null) {
      // Generate recovery codes
      const codes = generateRecoveryCodes();
      setRecoveryCodes(codes);
      setStep("recovery-codes");
    } else {
      setTotpError("Incorrect code. Make sure you scanned the QR code and try again.");
    }
  };

  const saveTotpLock = async () => {
    const hashed = await hashRecoveryCodes(recoveryCodes);
    const config: PageLockConfig = {
      pageId,
      lockType: "totp",
      totpSecret,
      recoveryCodes: hashed,
    };
    await setPageLockConfig(config);
    updatePage(pageId, { lockType: "totp" } as any);
    setStep("done");
  };

  const savePinLock = async () => {
    if (pin.length < 4) {
      setPinError("PIN must be at least 4 digits");
      return;
    }
    if (pin !== pinConfirm) {
      setPinError("PINs don't match");
      return;
    }
    const hash = await sha256(pin);
    const config: PageLockConfig = {
      pageId,
      lockType: "pin",
      pinHash: hash,
    };
    await setPageLockConfig(config);
    updatePage(pageId, { lockType: "pin" } as any);
    setStep("done");
  };

  const handleRemoveLock = async () => {
    if (!existingConfig) return;

    if (existingConfig.lockType === "pin") {
      const hash = await sha256(removeCode);
      if (hash !== existingConfig.pinHash) {
        setRemoveError("Incorrect PIN");
        return;
      }
    } else {
      const totp = new OTPAuth.TOTP({
        issuer: "Nova Tab",
        label: pageName,
        algorithm: "SHA1",
        digits: 6,
        period: 30,
        secret: OTPAuth.Secret.fromBase32(existingConfig.totpSecret!),
      });
      const delta = totp.validate({ token: removeCode, window: 1 });
      if (delta === null) {
        setRemoveError("Incorrect code");
        return;
      }
    }

    await deletePageLockConfig(pageId);
    await lock(pageId);
    updatePage(pageId, { lockType: undefined } as any);
    onClose();
  };

  const copyToClipboard = async (text: string, setCopied: (v: boolean) => void) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (loading) return null;

  return (
    <DialogOverlay onClose={onClose} label="Page lock setup" className="fixed inset-0 z-[200] flex items-center justify-center" style={{ fontSize: "16px" }}>
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface-900 border border-surface-700/50 rounded-2xl shadow-2xl p-6 w-full max-w-sm mx-4 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center gap-3 mb-5">
          {step !== "choose" && step !== "done" && (
            <button
              onClick={() => {
                if (step === "verify-current") setStep("choose");
                else if (step === "totp-verify") setStep("totp-scan");
                else if (step === "totp-scan" || step === "pin-set" || step === "remove-auth")
                  setStep("choose");
                else if (step === "recovery-codes") setStep("totp-verify");
              }}
              className="p-1 rounded-lg hover:bg-surface-800 text-surface-400 hover:text-surface-200 transition-colors cursor-pointer"
            >
              <ArrowLeft size={16} />
            </button>
          )}
          <h3 className="text-base font-medium text-surface-100">
            {step === "choose" && "Page Security"}
            {step === "verify-current" && "Verify Current Lock"}
            {step === "pin-set" && "Set PIN"}
            {step === "totp-scan" && "Scan QR Code"}
            {step === "totp-verify" && "Verify Setup"}
            {step === "recovery-codes" && "Recovery Codes"}
            {step === "remove-auth" && "Remove Lock"}
            {step === "done" && "Lock Enabled"}
          </h3>
        </div>

        {/* Choose method */}
        {step === "choose" && (
          <div className="space-y-2">
            <p className="text-sm text-surface-400 mb-3">
              Protect <span className="text-surface-200 font-medium">{pageName}</span> with a lock.
              {existingConfig && (
                <span className="block mt-1">
                  Currently locked with {existingConfig.lockType === "pin" ? "PIN" : "authenticator app"}.
                </span>
              )}
            </p>

            <div className="flex gap-2 p-3 mb-4 rounded-xl bg-surface-800/50 border border-surface-700/50">
              <AlertCircle size={14} className="text-surface-400 shrink-0 mt-0.5" />
              <p className="text-xs text-surface-400 leading-relaxed">
                This hides the page behind a prompt so someone at your keyboard
                can&apos;t glance at it. It is not encryption — the widgets and
                their cached data still live in this profile&apos;s extension
                storage and are readable by anyone with access to the profile or
                to Chrome&apos;s developer tools.
              </p>
            </div>

            <button
              onClick={() => startChangeLock("pin")}
              className="w-full flex items-center gap-3 p-3 rounded-xl bg-surface-800/50 border border-surface-700/50 hover:border-surface-600/50 hover:bg-surface-800 transition-colors cursor-pointer text-left"
            >
              <div className="w-9 h-9 rounded-lg bg-surface-700/50 flex items-center justify-center">
                <KeyRound size={16} className="text-surface-300" />
              </div>
              <div>
                <div className="text-sm text-surface-200 font-medium">PIN Code</div>
                <div className="text-xs text-surface-500">4-6 digit numeric code</div>
              </div>
            </button>

            <button
              onClick={() => startChangeLock("totp")}
              className="w-full flex items-center gap-3 p-3 rounded-xl bg-surface-800/50 border border-surface-700/50 hover:border-surface-600/50 hover:bg-surface-800 transition-colors cursor-pointer text-left"
            >
              <div className="w-9 h-9 rounded-lg bg-surface-700/50 flex items-center justify-center">
                <Smartphone size={16} className="text-surface-300" />
              </div>
              <div>
                <div className="text-sm text-surface-200 font-medium">Authenticator App</div>
                <div className="text-xs text-surface-500">Authy, Google Authenticator, etc.</div>
              </div>
            </button>

            {existingConfig && (
              <>
                <div className="h-px bg-surface-700/50 my-3" />
                <button
                  onClick={() => setStep("remove-auth")}
                  className="w-full flex items-center gap-3 p-3 rounded-xl hover:bg-red-500/10 border border-transparent hover:border-red-500/20 transition-colors cursor-pointer text-left"
                >
                  <div className="w-9 h-9 rounded-lg bg-red-500/10 flex items-center justify-center">
                    <ShieldOff size={16} className="text-red-400" />
                  </div>
                  <div>
                    <div className="text-sm text-red-400 font-medium">Remove Lock</div>
                    <div className="text-xs text-surface-500">Requires current code to remove</div>
                  </div>
                </button>
              </>
            )}
          </div>
        )}

        {/* Verify current lock before changing */}
        {step === "verify-current" && existingConfig && (
          <div className="space-y-3">
            <p className="text-xs text-surface-500">
              Enter your current {existingConfig.lockType === "pin" ? "PIN" : "authenticator code"} to change the lock.
            </p>
            <input
              ref={inputRef}
              type={existingConfig.lockType === "pin" ? "password" : "text"}
              inputMode="numeric"
              value={verifyCurrentCode}
              onChange={(e) => {
                setVerifyCurrentCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                setVerifyCurrentError("");
              }}
              onKeyDown={(e) => e.key === "Enter" && handleVerifyCurrent()}
              placeholder={existingConfig.lockType === "pin" ? "Enter PIN" : "6-digit code"}
              className="w-full px-4 py-3 rounded-xl bg-surface-800 border border-surface-700/50 text-center text-lg tracking-[0.3em] font-mono text-surface-100 placeholder:text-surface-600 placeholder:tracking-normal placeholder:text-sm focus:outline-none focus:ring-2 focus:ring-accent-500/50"
              autoComplete="off"
            />
            {verifyCurrentError && (
              <div className="flex items-center gap-1.5 text-xs text-red-400">
                <AlertCircle size={12} />
                <span>{verifyCurrentError}</span>
              </div>
            )}
            <button
              onClick={handleVerifyCurrent}
              disabled={!verifyCurrentCode}
              className="w-full py-2.5 rounded-xl text-sm font-medium bg-accent-500/20 text-accent-400 hover:bg-accent-500/30 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              Verify
            </button>
          </div>
        )}

        {/* PIN setup */}
        {step === "pin-set" && (
          <div className="space-y-3">
            <p className="text-xs text-surface-500 mb-3">
              Choose a 4-6 digit PIN for this page.
            </p>
            <input
              ref={inputRef}
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => {
                setPin(e.target.value.replace(/\D/g, "").slice(0, 6));
                setPinError("");
              }}
              placeholder="Enter PIN"
              className="w-full px-4 py-3 rounded-xl bg-surface-800 border border-surface-700/50 text-center text-lg tracking-[0.3em] font-mono text-surface-100 placeholder:text-surface-600 placeholder:tracking-normal placeholder:text-sm focus:outline-none focus:ring-2 focus:ring-accent-500/50"
              autoComplete="off"
            />
            <input
              type="password"
              inputMode="numeric"
              value={pinConfirm}
              onChange={(e) => {
                setPinConfirm(e.target.value.replace(/\D/g, "").slice(0, 6));
                setPinError("");
              }}
              onKeyDown={(e) => e.key === "Enter" && savePinLock()}
              placeholder="Confirm PIN"
              className="w-full px-4 py-3 rounded-xl bg-surface-800 border border-surface-700/50 text-center text-lg tracking-[0.3em] font-mono text-surface-100 placeholder:text-surface-600 placeholder:tracking-normal placeholder:text-sm focus:outline-none focus:ring-2 focus:ring-accent-500/50"
              autoComplete="off"
            />
            {pinError && (
              <div className="flex items-center gap-1.5 text-xs text-red-400">
                <AlertCircle size={12} />
                <span>{pinError}</span>
              </div>
            )}
            <button
              onClick={savePinLock}
              disabled={pin.length < 4 || !pinConfirm}
              className="w-full py-2.5 rounded-xl text-sm font-medium bg-accent-500/20 text-accent-400 hover:bg-accent-500/30 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              Set PIN
            </button>
          </div>
        )}

        {/* TOTP scan */}
        {step === "totp-scan" && (
          <div className="space-y-4">
            <p className="text-xs text-surface-500">
              Scan this QR code with your authenticator app (Authy, Google Authenticator, etc.)
            </p>

            {qrDataUrl && (
              <div className="flex justify-center py-2">
                <div className="bg-surface-800 rounded-xl p-3 border border-surface-700/50">
                  <img src={qrDataUrl} alt="TOTP QR Code" width={180} height={180} />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs text-surface-500">Or enter this key manually:</label>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-3 py-2 rounded-lg bg-surface-800 border border-surface-700/50 text-xs text-surface-300 font-mono break-all select-all">
                  {totpSecret}
                </code>
                <button
                  onClick={() => copyToClipboard(totpSecret, setSecretCopied)}
                  className="p-2 rounded-lg hover:bg-surface-800 text-surface-400 hover:text-surface-200 transition-colors cursor-pointer shrink-0"
                >
                  {secretCopied ? <Check size={14} className="text-green-400" /> : <Copy size={14} />}
                </button>
              </div>
            </div>

            <button
              onClick={() => setStep("totp-verify")}
              className="w-full py-2.5 rounded-xl text-sm font-medium bg-accent-500/20 text-accent-400 hover:bg-accent-500/30 transition-colors cursor-pointer flex items-center justify-center gap-1.5"
            >
              Next
              <ArrowRight size={14} />
            </button>
          </div>
        )}

        {/* TOTP verify */}
        {step === "totp-verify" && (
          <div className="space-y-3">
            <p className="text-xs text-surface-500">
              Enter the 6-digit code from your authenticator app to confirm setup.
            </p>
            <input
              ref={inputRef}
              type="text"
              inputMode="numeric"
              value={verifyCode}
              onChange={(e) => {
                setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                setTotpError("");
              }}
              onKeyDown={(e) => e.key === "Enter" && verifyTotp()}
              placeholder="000000"
              className="w-full px-4 py-3 rounded-xl bg-surface-800 border border-surface-700/50 text-center text-lg tracking-[0.3em] font-mono text-surface-100 placeholder:text-surface-600 focus:outline-none focus:ring-2 focus:ring-accent-500/50"
              autoComplete="off"
            />
            {totpError && (
              <div className="flex items-center gap-1.5 text-xs text-red-400">
                <AlertCircle size={12} />
                <span>{totpError}</span>
              </div>
            )}
            <button
              onClick={verifyTotp}
              disabled={verifyCode.length !== 6}
              className="w-full py-2.5 rounded-xl text-sm font-medium bg-accent-500/20 text-accent-400 hover:bg-accent-500/30 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              Verify
            </button>
          </div>
        )}

        {/* Recovery codes */}
        {step === "recovery-codes" && (
          <div className="space-y-4">
            <p className="text-xs text-surface-500">
              Save these recovery codes somewhere safe. Each can be used once if you lose access to your authenticator app.
            </p>

            <div className="grid grid-cols-2 gap-2 p-3 rounded-xl bg-surface-800 border border-surface-700/50">
              {recoveryCodes.map((code, i) => (
                <code key={i} className="text-xs font-mono text-surface-300 text-center py-1">
                  {code}
                </code>
              ))}
            </div>

            <button
              onClick={() =>
                copyToClipboard(recoveryCodes.join("\n"), setCodesCopied)
              }
              className="w-full py-2 rounded-lg text-xs text-surface-400 hover:text-surface-200 hover:bg-surface-800 transition-colors cursor-pointer flex items-center justify-center gap-1.5"
            >
              {codesCopied ? (
                <>
                  <Check size={12} className="text-green-400" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy size={12} />
                  Copy all codes
                </>
              )}
            </button>

            <label className="flex items-center gap-2 text-xs text-surface-400 cursor-pointer">
              <input
                type="checkbox"
                checked={savedAck}
                onChange={(e) => setSavedAck(e.target.checked)}
                className="rounded accent-accent-500"
              />
              I have saved these recovery codes
            </label>

            <button
              onClick={saveTotpLock}
              disabled={!savedAck}
              className="w-full py-2.5 rounded-xl text-sm font-medium bg-accent-500/20 text-accent-400 hover:bg-accent-500/30 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              Enable Lock
            </button>
          </div>
        )}

        {/* Remove lock */}
        {step === "remove-auth" && existingConfig && (
          <div className="space-y-3">
            <p className="text-xs text-surface-500">
              Enter your {existingConfig.lockType === "pin" ? "PIN" : "authenticator code"} to remove the lock from this page.
            </p>
            <input
              ref={inputRef}
              type={existingConfig.lockType === "pin" ? "password" : "text"}
              inputMode="numeric"
              value={removeCode}
              onChange={(e) => {
                setRemoveCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                setRemoveError("");
              }}
              onKeyDown={(e) => e.key === "Enter" && handleRemoveLock()}
              placeholder={existingConfig.lockType === "pin" ? "Enter PIN" : "6-digit code"}
              className="w-full px-4 py-3 rounded-xl bg-surface-800 border border-surface-700/50 text-center text-lg tracking-[0.3em] font-mono text-surface-100 placeholder:text-surface-600 placeholder:tracking-normal placeholder:text-sm focus:outline-none focus:ring-2 focus:ring-accent-500/50"
              autoComplete="off"
            />
            {removeError && (
              <div className="flex items-center gap-1.5 text-xs text-red-400">
                <AlertCircle size={12} />
                <span>{removeError}</span>
              </div>
            )}
            <button
              onClick={handleRemoveLock}
              disabled={!removeCode}
              className="w-full py-2.5 rounded-xl text-sm font-medium bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              Remove Lock
            </button>
          </div>
        )}

        {/* Done */}
        {step === "done" && (
          <div className="flex flex-col items-center gap-4 py-4">
            <div className="w-14 h-14 rounded-full bg-green-500/10 border border-green-500/20 flex items-center justify-center">
              <Lock size={20} className="text-green-400" />
            </div>
            <div className="text-center">
              <p className="text-sm text-surface-200 font-medium">Page locked</p>
              <p className="text-sm text-surface-400 mt-1">
                {pageName} is now hidden behind a prompt. You'll need to
                authenticate when switching to this page after restarting Chrome.
              </p>
            </div>
            <button
              onClick={onClose}
              className="px-6 py-2 rounded-xl text-sm font-medium bg-accent-500/20 text-accent-400 hover:bg-accent-500/30 transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </DialogOverlay>
  );
}
