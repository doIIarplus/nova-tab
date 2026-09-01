import { defineManifest } from "@crxjs/vite-plugin";

const googleClientId =
  (typeof import.meta !== "undefined" && (import.meta as any).env?.VITE_GOOGLE_CLIENT_ID) ||
  "588774409717-cfsj58a74j3toes2vdrha0v9169550oo.apps.googleusercontent.com";

export default defineManifest({
  manifest_version: 3,
  name: "Nova Tab",
  version: "0.1.0",
  description: "A powerful, customizable new tab dashboard",

  chrome_url_overrides: {
    newtab: "src/newtab/index.html",
  },

  options_page: "src/options/index.html",

  background: {
    service_worker: "src/background/service-worker.ts",
    type: "module" as const,
  },

  permissions: [
    "identity",
    "storage",
    "alarms",
    "unlimitedStorage",
  ],

  host_permissions: [
    "https://www.googleapis.com/*",
    "https://oauth2.googleapis.com/*",
    "https://api.notion.com/*",
    "https://api.anthropic.com/*",
    "https://bridge.simplefin.org/*",
    "http://localhost/*",
    "https://www.alphavantage.co/*",
    "https://seats.aero/*",
    "https://api.frankfurter.app/*",
    "https://api.open-meteo.com/*",
    "https://www.airnowapi.org/*",
    "https://api.ouraring.com/*",
    "https://api.hevyapp.com/*",
    "https://health.googleapis.com/*",
  ],

  optional_host_permissions: [
    "https://*/*",
  ],

  oauth2: {
    client_id: googleClientId,
    scopes: [
      "https://www.googleapis.com/auth/gmail.readonly",
      "https://www.googleapis.com/auth/calendar",
      "https://www.googleapis.com/auth/tasks",
      "https://www.googleapis.com/auth/drive.readonly",
    ],
  },

  icons: {
    "16": "public/icons/icon-16.png",
    "32": "public/icons/icon-32.png",
    "48": "public/icons/icon-48.png",
    "128": "public/icons/icon-128.png",
  },
});
