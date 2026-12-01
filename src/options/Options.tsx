import { useEffect } from "react";
import { ExternalLink, Menu } from "lucide-react";
import { buttonClass } from "@/components/ui/button-styles.js";

/**
 * chrome://extensions → "Extension options" lands here. All settings live in
 * the new tab page's menu, so point people there instead of showing an empty
 * "coming soon" placeholder.
 */
export default function Options() {
  // Follow the OS theme — the user's chosen theme lives in the new tab page.
  useEffect(() => {
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () =>
      document.documentElement.setAttribute("data-theme", mql.matches ? "dark" : "light");
    apply();
    mql.addEventListener("change", apply);
    return () => mql.removeEventListener("change", apply);
  }, []);

  const openNewTab = () => {
    if (typeof chrome !== "undefined" && chrome.tabs?.create) {
      chrome.tabs.create({});
    } else {
      window.open("about:blank", "_blank");
    }
  };

  return (
    <main className="min-h-screen bg-surface-950 text-surface-100 flex items-center justify-center p-8">
      <div className="max-w-md w-full bg-surface-900 ring-1 ring-surface-700/50 rounded-xl p-6">
        <h1 className="text-lg font-semibold text-surface-50">Nova Tab settings</h1>
        <p className="text-sm text-surface-400 mt-2">
          Everything — widgets, connectors, pages, themes, and security — is managed
          from your new tab page.
        </p>
        <ol className="mt-6 space-y-2 text-sm text-surface-200 list-decimal list-inside">
          <li>Open a new tab.</li>
          <li>
            Click the menu button{" "}
            <Menu size={14} className="inline -mt-0.5 text-surface-400" aria-label="(menu icon)" />{" "}
            in the bottom-right corner.
          </li>
          <li>Choose Settings, or any other option.</li>
        </ol>
        <div className="mt-6 flex justify-end">
          <button onClick={openNewTab} className={buttonClass("primary")}>
            <ExternalLink size={16} aria-hidden />
            Open a new tab
          </button>
        </div>
      </div>
    </main>
  );
}
