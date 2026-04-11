import { useState, useEffect } from "react";
import { X, RotateCcw, Moon, Sun, Monitor, Image, Shield, ShieldCheck, Loader2, Timer } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { useThemeStore, type ThemeMode } from "@/stores/theme-store.js";
import { APP_THEMES } from "@/core/themes/app-themes.js";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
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
  { label: "System Default", value: "" },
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

  const tabs: { id: SettingsTab; label: string }[] = [
    { id: "appearance", label: "Appearance" },
    { id: "typography", label: "Typography" },
    { id: "background", label: "Background" },
    { id: "security", label: "Security" },
  ];

  return (
    <DialogOverlay onClose={onClose} label="Settings" className="fixed inset-0 z-[200] flex items-center justify-center">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface-900 border border-surface-700/50 rounded-2xl shadow-2xl w-[500px] max-w-[95vw] max-h-[85vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-surface-800">
          <h2 className="text-sm font-medium text-surface-200">Settings</h2>
          <button onClick={onClose} aria-label="Close settings" className="text-surface-500 hover:text-surface-200 cursor-pointer transition-colors">
            <X size={16} />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-surface-800">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "flex-1 px-3 py-2 text-xs font-medium transition-colors cursor-pointer",
                tab === t.id
                  ? "text-accent-400 border-b-2 border-accent-400"
                  : "text-surface-500 hover:text-surface-300",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto p-5 space-y-5">
          {tab === "appearance" && (
            <>
              {/* Mode */}
              <div>
                <label className="text-[11px] text-surface-500 mb-2 block">Mode</label>
                <div className="flex gap-2">
                  {MODE_OPTIONS.map((m) => {
                    const Icon = m.icon;
                    return (
                      <button
                        key={m.id}
                        onClick={() => setMode(m.id)}
                        className={cn(
                          "flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-medium transition-all cursor-pointer border",
                          mode === m.id
                            ? "bg-accent-500/15 text-accent-400 border-accent-500/30"
                            : "bg-surface-850 text-surface-400 border-surface-700/50 hover:text-surface-300 hover:border-surface-600",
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
                <label className="text-[11px] text-surface-500 mb-2 block">Color Theme</label>
                <div className="grid grid-cols-3 gap-2">
                  {APP_THEMES.map((theme) => (
                    <button
                      key={theme.id}
                      onClick={() => setThemeId(theme.id)}
                      className={cn(
                        "relative rounded-lg border p-2 transition-all cursor-pointer text-left",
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
                      <p className="text-[10px] font-medium text-surface-300 truncate">{theme.name}</p>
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
                <label className="text-[11px] text-surface-500 mb-1 block">Font Family</label>
                <select
                  value={fontFamily}
                  onChange={(e) => setFontFamily(e.target.value)}
                  className="w-full bg-surface-850 border border-surface-700 rounded-lg px-3 py-2 text-sm text-surface-200 focus:outline-none focus:border-accent-500/50"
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
                  <p className="text-surface-500 text-[10px] mb-1">Preview</p>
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
                  <label className="text-[11px] text-surface-500">Text Scale</label>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-surface-400 tabular-nums w-10 text-right">
                      {Math.round(textScale * 100)}%
                    </span>
                    {textScale !== 1 && (
                      <button
                        onClick={() => setTextScale(1)}
                        className="p-0.5 text-surface-600 hover:text-surface-200 cursor-pointer transition-colors"
                        title="Reset to default"
                      >
                        <RotateCcw size={12} />
                      </button>
                    )}
                  </div>
                </div>
                <input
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
                      className={cn(
                        "px-2.5 py-1 rounded-lg text-[10px] font-medium transition-colors cursor-pointer border",
                        textScale === p.value
                          ? "bg-accent-500/20 text-accent-400 border-accent-500/30"
                          : "bg-surface-850 text-surface-400 border-surface-700/50 hover:text-surface-300",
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
                <label className="text-[11px] text-surface-500 mb-1 block">Background Image URL</label>
                <div className="flex gap-2">
                  <input
                    value={bgImage}
                    onChange={(e) => setBgImage(e.target.value)}
                    placeholder="https://images.unsplash.com/..."
                    className="flex-1 bg-surface-850 border border-surface-700 rounded-lg px-3 py-2 text-sm text-surface-200 placeholder:text-surface-600 focus:outline-none focus:border-accent-500/50"
                  />
                  {bgImage && (
                    <button
                      onClick={() => setBgImage("")}
                      className="px-3 py-2 text-xs text-red-400 hover:text-red-300 bg-surface-850 border border-surface-700 rounded-lg cursor-pointer transition-colors"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Opacity */}
              {bgImage && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] text-surface-500">Image Opacity</label>
                    <span className="text-xs text-surface-400 tabular-nums">
                      {Math.round(bgImageOpacity * 100)}%
                    </span>
                  </div>
                  <input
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
                    style={{ backgroundImage: `url(${bgImage})`, opacity: bgImageOpacity }}
                  />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="bg-surface-900/80 backdrop-blur-sm rounded-lg px-4 py-2 border border-surface-700/50">
                      <p className="text-xs text-surface-300">Widget preview</p>
                    </div>
                  </div>
                </div>
              )}

              {!bgImage && (
                <div className="flex flex-col items-center justify-center py-8 text-surface-600">
                  <Image size={32} className="mb-2 opacity-40" />
                  <p className="text-xs">Paste an image URL above to set a background</p>
                  <p className="text-[10px] text-surface-700 mt-1">Tip: Use Unsplash for free high-quality images</p>
                </div>
              )}
            </>
          )}

          {tab === "security" && <SecurityTab addToast={addToast} />}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end px-5 py-3 border-t border-surface-800">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-sm text-white bg-accent-500 hover:bg-accent-600 rounded-lg transition-colors cursor-pointer"
          >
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
      addToast(e instanceof Error ? e.message : "Failed to set up vault", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleDisable() {
    setBusy(true);
    try {
      await removeVault();
      setVaultEnabled(false);
      addToast("Encryption removed — credentials are stored in plaintext", "info");
    } catch (e) {
      addToast(e instanceof Error ? e.message : "Failed to remove vault", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <label className="text-[11px] text-surface-500 mb-2 block">Credential Encryption</label>
        <div className="bg-surface-850 border border-surface-700/50 rounded-lg p-4">
          <div className="flex items-start gap-3">
            {vaultEnabled ? (
              <ShieldCheck size={20} className="text-green-400 mt-0.5 shrink-0" />
            ) : (
              <Shield size={20} className="text-surface-500 mt-0.5 shrink-0" />
            )}
            <div className="flex-1">
              <p className="text-sm font-medium text-surface-200">
                {vaultEnabled === null ? "Checking..." : vaultEnabled ? "Encryption enabled" : "Encryption disabled"}
              </p>
              <p className="text-xs text-surface-500 mt-1">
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
                onClick={handleDisable}
                disabled={busy}
                className="flex items-center gap-2 px-3 py-1.5 text-xs text-red-400 hover:text-red-300 bg-red-500/10 hover:bg-red-500/20 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Shield size={14} />}
                Remove encryption
              </button>
            ) : (
              <button
                onClick={handleEnable}
                disabled={busy}
                className="flex items-center gap-2 px-3 py-1.5 text-xs text-accent-400 hover:text-accent-300 bg-accent-500/10 hover:bg-accent-500/20 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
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
          <label className="text-[11px] text-surface-500 mb-2 block">Auto-Lock Timeout</label>
          <div className="bg-surface-850 border border-surface-700/50 rounded-lg p-4">
            <div className="flex items-start gap-3">
              <Timer size={16} className="text-surface-400 mt-0.5 shrink-0" />
              <div className="flex-1 space-y-2">
                <p className="text-xs text-surface-500">
                  Require passkey re-authentication after a period of inactivity.
                </p>
                <select
                  value={vaultTimeout}
                  onChange={(e) => setVaultTimeout(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-xs text-surface-200 bg-surface-800 border border-surface-700/50 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent-500/50 cursor-pointer"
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

      <p className="text-[10px] text-surface-600 leading-relaxed">
        Encryption protects credentials at rest in browser storage. The encryption key is derived from your passkey
        using the WebAuthn PRF extension and stored only in session memory.
        Requires a platform authenticator that supports PRF (most modern devices do).
      </p>

      {/* Storage Usage */}
      <div>
        <label className="text-[11px] text-surface-500 mb-2 block">Storage Usage</label>
        {usage ? (
          <div className="bg-surface-850 border border-surface-700/50 rounded-lg p-4 space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-medium text-surface-200">{usage.formatted}</span>
              <span className="text-xs text-surface-500">{usage.keyCount} keys</span>
            </div>

            {/* Progress bar */}
            <div className="h-1.5 bg-surface-700/50 rounded-full overflow-hidden">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  usage.percentUsed > 80 ? "bg-red-400" : usage.percentUsed > 50 ? "bg-yellow-400" : "bg-accent-500",
                )}
                style={{ width: `${Math.min(usage.percentUsed, 100)}%` }}
              />
            </div>
            <p className="text-[10px] text-surface-600">
              {usage.percentUsed < 0.1 ? "<0.1" : usage.percentUsed.toFixed(1)}% of 512 MB soft limit
            </p>

            {/* Breakdown */}
            {usage.breakdown.length > 0 && (
              <div className="pt-2 border-t border-surface-700/50 space-y-1">
                {usage.breakdown.slice(0, 8).map((entry) => (
                  <div key={entry.prefix} className="flex items-center justify-between text-[11px]">
                    <span className="text-surface-400 font-mono">{entry.prefix}</span>
                    <span className="text-surface-500">
                      {entry.count} key{entry.count !== 1 ? "s" : ""} · {formatBreakdownBytes(entry.bytes)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="bg-surface-850 border border-surface-700/50 rounded-lg p-4 flex items-center justify-center">
            <Loader2 size={16} className="text-surface-500 animate-spin" />
          </div>
        )}
      </div>
    </div>
  );
}

function formatBreakdownBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
