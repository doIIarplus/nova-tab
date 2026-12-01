import { useState, useEffect } from "react";
import { X, RotateCcw, Moon, Sun, Monitor, Image, Shield, ShieldCheck, Loader2, Timer } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { useThemeStore, type ThemeMode } from "@/stores/theme-store.js";
import { APP_THEMES } from "@/core/themes/app-themes.js";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog.js";
import { buttonClass, iconButtonClass } from "@/components/ui/button-styles.js";
import { isVaultConfigured, setupVault, removeVault, migrateCredentials } from "@/core/crypto/vault.js";
import { useToastStore } from "@/stores/toast-store.js";
import { getStorageUsage, type StorageUsage } from "@/core/storage/quota.js";

const VAULT_TIMEOUT_OPTIONS = [
  { label: "1 hour", value: 60 },
  { label: "4 hours", value: 240 },
  { label: "8 hours", value: 480 },
  { label: "24 hours", value: 1440 },
  { label: "Only when Chrome quits", value: 0 },
];

const SCALE_PRESETS = [
  { label: "XS", value: 0.75 },
  { label: "S", value: 0.875 },
  { label: "M", value: 1 },
  { label: "L", value: 1.125 },
  { label: "XL", value: 1.25 },
];

const FONT_OPTIONS = [
  { label: "System default", value: "" },
  { label: "Inter", value: "'Inter', system-ui, sans-serif" },
  { label: "SF Pro", value: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" },
  { label: "Georgia", value: "'Georgia', 'Times New Roman', serif" },
  { label: "Merriweather", value: "'Merriweather', 'Georgia', serif" },
  { label: "Fira Sans", value: "'Fira Sans', system-ui, sans-serif" },
  { label: "IBM Plex Sans", value: "'IBM Plex Sans', system-ui, sans-serif" },
  { label: "Source Sans", value: "'Source Sans 3', system-ui, sans-serif" },
  { label: "JetBrains Mono", value: "'JetBrains Mono', monospace" },
  { label: "Courier New", value: "'Courier New', Courier, monospace" },
];

const MODE_OPTIONS: { id: ThemeMode; icon: typeof Moon; label: string }[] = [
  { id: "dark", icon: Moon, label: "Dark" },
  { id: "light", icon: Sun, label: "Light" },
  { id: "system", icon: Monitor, label: "System" },
];

type SettingsTab = "appearance" | "typography" | "background" | "security";

/** chrome.storage.sync rejects items over 8 KB, and the theme (including the
 *  background URL) is synced — an inline data: image that large never saves. */
const SYNC_ITEM_SAFE_BYTES = 6000;

const fieldLabel = "text-xs font-medium text-surface-300 mb-2 block";
const textInput =
  "bg-surface-900 border border-surface-700 rounded-md px-3 h-9 text-sm text-surface-100 " +
  "placeholder:text-surface-500 focus:outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30 transition-colors";

export function GlobalSettings({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<SettingsTab>("appearance");
  const addToast = useToastStore((s) => s.addToast);

  const mode = useThemeStore((s) => s.mode);
  const setMode = useThemeStore((s) => s.setMode);
  const textScale = useThemeStore((s) => s.textScale);
  const setTextScale = useThemeStore((s) => s.setTextScale);
  const themeId = useThemeStore((s) => s.themeId);
  const setThemeId = useThemeStore((s) => s.setThemeId);
  const fontFamily = useThemeStore((s) => s.fontFamily);
  const setFontFamily = useThemeStore((s) => s.setFontFamily);
  const bgImage = useThemeStore((s) => s.bgImage);
  const setBgImage = useThemeStore((s) => s.setBgImage);
  const bgImageOpacity = useThemeStore((s) => s.bgImageOpacity);
  const setBgImageOpacity = useThemeStore((s) => s.setBgImageOpacity);

  const bgImageTooLarge =
    bgImage.startsWith("data:") && new Blob([bgImage]).size > SYNC_ITEM_SAFE_BYTES;

  const tabs: { id: SettingsTab; label: string }[] = [
    { id: "appearance", label: "Appearance" },
    { id: "typography", label: "Typography" },
    { id: "background", label: "Background" },
    { id: "security", label: "Security" },
  ];

  return (
    <DialogOverlay onClose={onClose} label="Settings" className="fixed inset-0 z-[200] flex items-center justify-center" style={{ fontSize: "16px" }}>
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface-900 ring-1 ring-surface-700/50 rounded-xl shadow-2xl shadow-black/60 w-[500px] max-w-[95vw] max-h-[85vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-5 pb-3">
          <h2 className="text-lg font-semibold text-surface-50">Settings</h2>
          <button onClick={onClose} aria-label="Close settings" className={iconButtonClass("-mr-2")}>
            <X size={20} />
          </button>
        </div>

        {/* Tabs */}
        <div role="tablist" aria-label="Settings sections" className="flex px-3 border-b border-surface-800">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "flex-1 px-3 py-2 text-sm font-medium transition-colors cursor-pointer -mb-px border-b-2",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-500/40",
                tab === t.id
                  ? "text-accent-400 border-accent-400"
                  : "text-surface-400 border-transparent hover:text-surface-200",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div role="tabpanel" className="flex-1 overflow-auto px-6 py-5 space-y-6">
          {tab === "appearance" && (
            <>
              {/* Mode */}
              <div>
                <p className={fieldLabel} id="settings-mode">Mode</p>
                <div className="flex gap-2" role="group" aria-labelledby="settings-mode">
                  {MODE_OPTIONS.map((m) => {
                    const Icon = m.icon;
                    return (
                      <button
                        key={m.id}
                        onClick={() => setMode(m.id)}
                        aria-pressed={mode === m.id}
                        className={cn(
                          "flex-1 flex items-center justify-center gap-2 h-9 rounded-lg text-sm font-medium transition-colors cursor-pointer border",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
                          mode === m.id
                            ? "bg-accent-500/15 text-accent-400 border-accent-500/30"
                            : "bg-surface-850 text-surface-300 border-surface-700/50 hover:text-surface-100 hover:border-surface-600",
                        )}
                      >
                        <Icon size={14} />
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Theme presets */}
              <div>
                <p className={fieldLabel} id="settings-theme">Color theme</p>
                <div className="grid grid-cols-3 gap-2" role="group" aria-labelledby="settings-theme">
                  {APP_THEMES.map((theme) => (
                    <button
                      key={theme.id}
                      onClick={() => setThemeId(theme.id)}
                      aria-pressed={themeId === theme.id}
                      className={cn(
                        "relative rounded-lg border p-2 transition-colors cursor-pointer text-left",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
                        themeId === theme.id
                          ? "border-accent-500 ring-1 ring-accent-500/30"
                          : "border-surface-700/50 hover:border-surface-600",
                      )}
                    >
                      <div className="flex gap-1 mb-1.5">
                        <div
                          className="flex-1 h-8 rounded-md"
                          style={{ backgroundColor: theme.preview[0] }}
                        />
                        <div className="flex flex-col gap-0.5 justify-center">
                          <div className="w-4 h-1.5 rounded-full" style={{ backgroundColor: theme.preview[1] }} />
                          <div className="w-3 h-1.5 rounded-full" style={{ backgroundColor: theme.preview[2] }} />
                        </div>
                      </div>
                      <p className="text-xs font-medium text-surface-200 truncate">{theme.name}</p>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === "typography" && (
            <>
              {/* Font Family */}
              <div>
                <label htmlFor="settings-font" className={fieldLabel}>Font</label>
                <select
                  id="settings-font"
                  value={fontFamily}
                  onChange={(e) => setFontFamily(e.target.value)}
                  className={cn(textInput, "w-full cursor-pointer")}
                >
                  {FONT_OPTIONS.map((f) => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </select>
                {/* Preview */}
                <div
                  className="mt-2 bg-surface-850 border border-surface-700/50 rounded-lg px-3 py-2.5"
                  style={{ fontFamily: fontFamily || undefined }}
                >
                  <p className="text-surface-400 text-xs mb-1">Preview</p>
                  <p className="text-surface-200 text-sm">
                    The quick brown fox jumps over the lazy dog.
                  </p>
                  <p className="text-surface-400 text-xs mt-0.5">
                    0123456789 — ABCDEFGHIJKLMNOPQRSTUVWXYZ
                  </p>
                </div>
              </div>

              {/* Text Scale */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label htmlFor="settings-scale" className="text-xs font-medium text-surface-300">Text size</label>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-surface-400 tabular-nums w-10 text-right">
                      {Math.round(textScale * 100)}%
                    </span>
                    {textScale !== 1 && (
                      <button
                        onClick={() => setTextScale(1)}
                        className={iconButtonClass("p-1")}
                        title="Reset to default"
                        aria-label="Reset text size"
                      >
                        <RotateCcw size={14} />
                      </button>
                    )}
                  </div>
                </div>
                <input
                  id="settings-scale"
                  type="range"
                  min={0.75}
                  max={1.5}
                  step={0.05}
                  value={textScale}
                  onChange={(e) => setTextScale(Number(e.target.value))}
                  className="w-full accent-accent-500"
                />
                <div className="flex items-center justify-between mt-2">
                  {SCALE_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      onClick={() => setTextScale(p.value)}
                      aria-pressed={textScale === p.value}
                      className={cn(
                        "px-2.5 h-7 rounded-lg text-xs font-medium transition-colors cursor-pointer border",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
                        textScale === p.value
                          ? "bg-accent-500/20 text-accent-400 border-accent-500/30"
                          : "bg-surface-850 text-surface-300 border-surface-700/50 hover:text-surface-100",
                      )}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === "background" && (
            <>
              {/* Background Image */}
              <div>
                <label htmlFor="settings-bg" className={fieldLabel}>Background image URL</label>
                <div className="flex gap-2">
                  <input
                    id="settings-bg"
                    type="url"
                    value={bgImage}
                    onChange={(e) => setBgImage(e.target.value.trim())}
                    placeholder="https://images.unsplash.com/…"
                    aria-invalid={bgImageTooLarge}
                    aria-describedby={bgImageTooLarge ? "settings-bg-error" : undefined}
                    className={cn(
                      textInput,
                      "flex-1 min-w-0",
                      bgImageTooLarge && "border-danger-default focus:border-danger-default focus:ring-danger-default/30",
                    )}
                  />
                  {bgImage && (
                    <button onClick={() => setBgImage("")} className={buttonClass("secondary")}>
                      Clear
                    </button>
                  )}
                </div>
                {bgImageTooLarge && (
                  <p id="settings-bg-error" role="alert" className="text-xs text-danger-default mt-1">
                    This image is embedded in the URL and is too large to save. Use a link to a hosted image instead.
                  </p>
                )}
              </div>

              {/* Opacity */}
              {bgImage && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="settings-bg-opacity" className="text-xs font-medium text-surface-300">Image opacity</label>
                    <span className="text-xs text-surface-400 tabular-nums">
                      {Math.round(bgImageOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    id="settings-bg-opacity"
                    type="range"
                    min={0.03}
                    max={1}
                    step={0.01}
                    value={bgImageOpacity}
                    onChange={(e) => setBgImageOpacity(Number(e.target.value))}
                    className="w-full accent-accent-500"
                  />
                </div>
              )}

              {/* Preview */}
              {bgImage && (
                <div className="relative overflow-hidden rounded-lg border border-surface-700/50 h-32">
                  <div className="absolute inset-0 bg-surface-950" />
                  <div
                    className="absolute inset-0 bg-cover bg-center"
                    style={{ backgroundImage: `url(${JSON.stringify(bgImage)})`, opacity: bgImageOpacity }}
                  />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="bg-surface-900/80 backdrop-blur-sm rounded-lg px-4 py-2 border border-surface-700/50">
                      <p className="text-xs text-surface-300">Widget preview</p>
                    </div>
                  </div>
                </div>
              )}

              {!bgImage && (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <Image size={20} className="mb-2 text-surface-500" aria-hidden />
                  <p className="text-sm text-surface-300">No background image</p>
                  <p className="text-xs text-surface-500 mt-1">Paste an image link above — Unsplash has free, high-quality photos.</p>
                </div>
              )}
            </>
          )}

          {tab === "security" && <SecurityTab addToast={addToast} />}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end px-6 py-4 border-t border-surface-800">
          <button onClick={onClose} className={buttonClass("primary")}>
            Done
          </button>
        </div>
      </div>
    </DialogOverlay>
  );
}

// ─── Security Tab ───────────────────────────────────────

function SecurityTab({ addToast }: { addToast: (msg: string, type: "success" | "error" | "info") => void }) {
  const [vaultEnabled, setVaultEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const [confirmDisable, setConfirmDisable] = useState(false);
  const vaultTimeout = useThemeStore((s) => s.vaultTimeout ?? 480);
  const setVaultTimeout = useThemeStore((s) => s.setVaultTimeout);

  useEffect(() => {
    isVaultConfigured().then(setVaultEnabled).catch(() => setVaultEnabled(false));
    getStorageUsage().then(setUsage).catch(() => {});
  }, []);

  async function handleEnable() {
    setBusy(true);
    try {
      await setupVault();
      await migrateCredentials();
      setVaultEnabled(true);
      addToast("Encryption enabled — credentials are now encrypted", "success");
    } catch (e) {
      addToast(
        e instanceof Error
          ? `Couldn't enable encryption — ${e.message}`
          : "Couldn't enable encryption — make sure your device supports passkeys and try again",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDisable() {
    setConfirmDisable(false);
    setBusy(true);
    try {
      await removeVault();
      setVaultEnabled(false);
      addToast("Encryption removed — credentials are stored in plaintext", "info");
    } catch (e) {
      addToast(
        e instanceof Error ? `Couldn't remove encryption — ${e.message}` : "Couldn't remove encryption — try again",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <p className={fieldLabel}>Credential encryption</p>
        <div className="bg-surface-850 border border-surface-700/50 rounded-lg p-4">
          <div className="flex items-start gap-3">
            {vaultEnabled ? (
              <ShieldCheck size={20} className="text-success-default mt-0.5 shrink-0" />
            ) : (
              <Shield size={20} className="text-surface-500 mt-0.5 shrink-0" />
            )}
            <div className="flex-1">
              <p className="text-sm font-medium text-surface-200">
                {vaultEnabled === null ? "Checking…" : vaultEnabled ? "Encryption on" : "Encryption off"}
              </p>
              <p className="text-xs text-surface-400 mt-1">
                {vaultEnabled
                  ? "API keys and tokens are encrypted with AES-256-GCM. You'll authenticate with your passkey once per browser session to unlock."
                  : "Enable encryption to protect API keys and credentials stored by connectors. Uses a passkey (fingerprint, Face ID, or Windows Hello) for authentication."}
              </p>
            </div>
          </div>

          <div className="mt-3 pt-3 border-t border-surface-700/50">
            {vaultEnabled === null ? (
              <Loader2 size={16} className="text-surface-500 animate-spin" />
            ) : vaultEnabled ? (
              <button
                onClick={() => setConfirmDisable(true)}
                disabled={busy}
                className={buttonClass("danger", "sm")}
              >
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Shield size={14} />}
                Remove encryption
              </button>
            ) : (
              <button
                onClick={handleEnable}
                disabled={busy}
                className={buttonClass("primary", "sm")}
              >
                {busy ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                Enable encryption with passkey
              </button>
            )}
          </div>
        </div>
      </div>

      {vaultEnabled && (
        <div>
          <label htmlFor="settings-vault-timeout" className={fieldLabel}>Auto-lock</label>
          <div className="bg-surface-850 border border-surface-700/50 rounded-lg p-4">
            <div className="flex items-start gap-3">
              <Timer size={16} className="text-surface-400 mt-0.5 shrink-0" />
              <div className="flex-1 space-y-2">
                <p className="text-xs text-surface-400">
                  Ask for your passkey again after this long.
                </p>
                <select
                  id="settings-vault-timeout"
                  value={vaultTimeout}
                  onChange={(e) => setVaultTimeout(Number(e.target.value))}
                  className={cn(textInput, "w-full cursor-pointer")}
                >
                  {VAULT_TIMEOUT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      )}

      <p className="text-xs text-surface-500 leading-relaxed">
        Encryption protects credentials at rest in browser storage. The encryption key is derived from your passkey
        using the WebAuthn PRF extension and stored only in session memory.
        Requires a platform authenticator that supports PRF (most modern devices do).
      </p>

      {/* Storage Usage */}
      <div>
        <p className={fieldLabel}>Storage usage</p>
        {usage ? (
          <div className="bg-surface-850 border border-surface-700/50 rounded-lg p-4 space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-medium text-surface-100 tabular-nums">{usage.formatted}</span>
              <span className="text-xs text-surface-400 tabular-nums">{usage.keyCount.toLocaleString()} keys</span>
            </div>

            {/* Progress bar */}
            <div className="h-1.5 bg-surface-700/50 rounded-full overflow-hidden">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  usage.percentUsed > 80 ? "bg-danger-default" : usage.percentUsed > 50 ? "bg-warning-default" : "bg-accent-500",
                )}
                style={{ width: `${Math.min(usage.percentUsed, 100)}%` }}
              />
            </div>
            <p className="text-xs text-surface-400 tabular-nums">
              {usage.percentUsed < 0.1 ? "<0.1" : usage.percentUsed.toFixed(1)}% of 512 MB soft limit
            </p>

            {/* Breakdown */}
            {usage.breakdown.length > 0 && (
              <div className="pt-2 border-t border-surface-700/50 space-y-1">
                {usage.breakdown.slice(0, 8).map((entry) => (
                  <div key={entry.prefix} className="flex items-center justify-between text-xs">
                    <span className="text-surface-300 font-mono">{entry.prefix}</span>
                    <span className="text-surface-400 tabular-nums">
                      {entry.count} key{entry.count !== 1 ? "s" : ""} · {formatBreakdownBytes(entry.bytes)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="bg-surface-850 border border-surface-700/50 rounded-lg p-4 flex items-center justify-center">
            <Loader2 size={16} className="text-surface-500 animate-spin" aria-label="Loading storage usage" />
          </div>
        )}
      </div>

      {confirmDisable && (
        <ConfirmDialog
          title="Remove encryption?"
          message="Your connector API keys and tokens will be decrypted and stored in plain text in this browser profile. You can turn encryption back on at any time."
          confirmLabel="Remove encryption"
          onConfirm={handleDisable}
          onCancel={() => setConfirmDisable(false)}
        />
      )}
    </div>
  );
}

function formatBreakdownBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
