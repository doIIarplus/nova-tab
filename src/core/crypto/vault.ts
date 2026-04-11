/**
 * Passkey-based encryption vault for Nova Tab.
 *
 * Uses WebAuthn passkeys with the PRF extension to derive an encryption key
 * on each browser session. The Data Encryption Key (DEK) is stored encrypted
 * in chrome.storage.local and only decrypted into chrome.storage.session after
 * successful passkey authentication. Session storage is cleared on browser restart.
 *
 * Flow:
 *   Setup  -> create passkey + PRF -> derive wrapping key -> encrypt DEK -> store
 *   Unlock -> authenticate passkey + PRF -> derive wrapping key -> decrypt DEK -> session
 *   Use    -> read DEK from session -> encrypt/decrypt credentials transparently
 */

import {
  encrypt,
  decrypt,
  generateDek,
  exportKey,
  importKey,
  deriveWrappingKey,
  bufferToBase64,
  base64ToBuffer,
} from "./encryption.js";

// ─── Storage keys ───────────────────────────────────────

const VAULT_CONFIG_KEY = "nova-vault-config";
const VAULT_DEK_SESSION_KEY = "nova-vault-dek";
const VAULT_UNLOCKED_AT_KEY = "nova-vault-unlocked-at";

// ─── Types ──────────────────────────────────────────────

interface VaultConfig {
  credentialId: string;   // base64-encoded credential rawId
  salt: string;           // base64-encoded PRF salt
  encryptedDek: string;   // base64(iv + ciphertext) of the raw DEK
  createdAt: number;
}

/** Wrapper for encrypted values stored in chrome.storage.local. */
export interface EncryptedValue {
  __encrypted: true;
  data: string;
}

export function isEncryptedValue(v: unknown): v is EncryptedValue {
  return typeof v === "object" && v !== null && (v as any).__encrypted === true;
}

// ─── Vault state queries ────────────────────────────────

/** Check if the vault has been set up (passkey created). */
export async function isVaultConfigured(): Promise<boolean> {
  const result = await chrome.storage.local.get(VAULT_CONFIG_KEY);
  return result[VAULT_CONFIG_KEY] != null;
}

/**
 * Check if the vault DEK is available in the current session.
 * @param timeoutMinutes - If > 0, the vault is considered locked after this many minutes of inactivity. 0 = no timeout.
 */
export async function isVaultUnlocked(timeoutMinutes = 0): Promise<boolean> {
  const result = await chrome.storage.session.get([VAULT_DEK_SESSION_KEY, VAULT_UNLOCKED_AT_KEY]);
  if (result[VAULT_DEK_SESSION_KEY] == null) return false;

  if (timeoutMinutes > 0) {
    const unlockedAt = result[VAULT_UNLOCKED_AT_KEY] as number | undefined;
    if (!unlockedAt) return false; // No timestamp — treat as expired
    const elapsed = Date.now() - unlockedAt;
    if (elapsed > timeoutMinutes * 60_000) {
      // Expired — clear session keys
      await chrome.storage.session.remove([VAULT_DEK_SESSION_KEY, VAULT_UNLOCKED_AT_KEY]);
      return false;
    }
  }

  return true;
}

// ─── Vault setup ────────────────────────────────────────

/** Create a passkey and set up the encryption vault. */
export async function setupVault(): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(32));

  // Step 1: Create a passkey with PRF extension support
  const credential = await navigator.credentials.create({
    publicKey: {
      rp: { name: "Nova Tab" },
      user: {
        id: crypto.getRandomValues(new Uint8Array(32)),
        name: "Nova Tab User",
        displayName: "Nova Tab Vault",
      },
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },   // ES256
        { type: "public-key", alg: -257 },  // RS256
      ],
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "preferred",
      },
      extensions: {
        prf: {},
      } as AuthenticationExtensionsClientInputs,
    },
  }) as PublicKeyCredential | null;

  if (!credential) throw new Error("Passkey creation was cancelled");

  // Check PRF support
  const extensions = credential.getClientExtensionResults() as Record<string, any>;
  if (!extensions.prf?.enabled) {
    throw new Error(
      "Your authenticator does not support the PRF extension, which is required for encryption. " +
      "Please use a platform authenticator (fingerprint, Face ID, or Windows Hello).",
    );
  }

  // Step 2: Authenticate immediately to get PRF output for key derivation
  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ id: credential.rawId, type: "public-key" }],
      userVerification: "preferred",
      extensions: {
        prf: { eval: { first: salt } },
      } as AuthenticationExtensionsClientInputs,
    },
  }) as PublicKeyCredential | null;

  if (!assertion) throw new Error("Passkey authentication was cancelled");

  const prfResults = (assertion.getClientExtensionResults() as any).prf?.results;
  if (!prfResults?.first) {
    throw new Error("PRF evaluation failed during setup");
  }

  // Step 3: Derive wrapping key from PRF output
  const wrappingKey = await deriveWrappingKey(prfResults.first, salt);

  // Step 4: Generate and encrypt the DEK
  const dek = await generateDek();
  const rawDek = await exportKey(dek);
  const encryptedDek = await encrypt(bufferToBase64(new Uint8Array(rawDek)), wrappingKey);

  // Step 5: Store vault config
  const config: VaultConfig = {
    credentialId: bufferToBase64(new Uint8Array(credential.rawId)),
    salt: bufferToBase64(salt),
    encryptedDek,
    createdAt: Date.now(),
  };
  await chrome.storage.local.set({ [VAULT_CONFIG_KEY]: config });

  // Step 6: Store DEK and unlock timestamp in session storage
  await chrome.storage.session.set({
    [VAULT_DEK_SESSION_KEY]: bufferToBase64(new Uint8Array(rawDek)),
    [VAULT_UNLOCKED_AT_KEY]: Date.now(),
  });
}

// ─── Vault unlock ───────────────────────────────────────

/** Authenticate with passkey to unlock the vault for this browser session. */
export async function unlockVault(): Promise<boolean> {
  const result = await chrome.storage.local.get(VAULT_CONFIG_KEY);
  const config = result[VAULT_CONFIG_KEY] as VaultConfig | undefined;
  if (!config) throw new Error("Vault is not configured");

  const credentialId = base64ToBuffer(config.credentialId);
  const salt = base64ToBuffer(config.salt);

  try {
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        allowCredentials: [{ id: credentialId.buffer as ArrayBuffer, type: "public-key" }],
        userVerification: "preferred",
        extensions: {
          prf: { eval: { first: salt } },
        } as AuthenticationExtensionsClientInputs,
      },
    }) as PublicKeyCredential | null;

    if (!assertion) return false;

    const prfResults = (assertion.getClientExtensionResults() as any).prf?.results;
    if (!prfResults?.first) {
      throw new Error("PRF evaluation failed — your authenticator may not support this feature");
    }

    // Derive wrapping key and decrypt DEK
    const wrappingKey = await deriveWrappingKey(prfResults.first, salt);
    const rawDekB64 = await decrypt(config.encryptedDek, wrappingKey);

    // Store DEK and unlock timestamp in session
    await chrome.storage.session.set({
      [VAULT_DEK_SESSION_KEY]: rawDekB64,
      [VAULT_UNLOCKED_AT_KEY]: Date.now(),
    });
    return true;
  } catch (e) {
    if (e instanceof DOMException && e.name === "NotAllowedError") {
      return false; // User cancelled
    }
    throw e;
  }
}

// ─── Vault removal ──────────────────────────────────────

/** Remove the vault and decrypt all credentials back to plaintext. */
export async function removeVault(): Promise<void> {
  // Ensure vault is unlocked first so we can decrypt
  const unlocked = await isVaultUnlocked();
  if (!unlocked) throw new Error("Vault must be unlocked before removal");

  // Decrypt all encrypted credentials
  await decryptAllCredentials();

  // Remove vault config and session keys
  await chrome.storage.local.remove(VAULT_CONFIG_KEY);
  await chrome.storage.session.remove([VAULT_DEK_SESSION_KEY, VAULT_UNLOCKED_AT_KEY]);
}

// ─── Encrypt / Decrypt values ───────────────────────────

/** Get the DEK from session storage. Returns null if vault is locked. */
async function getSessionDek(): Promise<CryptoKey | null> {
  const result = await chrome.storage.session.get(VAULT_DEK_SESSION_KEY);
  const raw = result[VAULT_DEK_SESSION_KEY] as string | undefined;
  if (!raw) return null;
  return importKey(base64ToBuffer(raw).buffer as ArrayBuffer);
}

/** Encrypt a value if the vault is set up and unlocked. Returns original if no vault. */
export async function encryptValue(value: string): Promise<EncryptedValue | string> {
  const configured = await isVaultConfigured();
  if (!configured) return value;

  const dek = await getSessionDek();
  if (!dek) throw new Error("Vault is locked — cannot encrypt");

  const ciphertext = await encrypt(value, dek);
  return { __encrypted: true, data: ciphertext };
}

/** Decrypt a value. Returns null if vault is locked, original string if not encrypted. */
export async function decryptValue(value: unknown): Promise<string | null> {
  if (typeof value === "string") return value; // Not encrypted (legacy)

  if (!isEncryptedValue(value)) {
    // Plain object — serialize it (legacy unencrypted credential)
    return JSON.stringify(value);
  }

  const dek = await getSessionDek();
  if (!dek) return null; // Vault locked

  return decrypt(value.data, dek);
}

// ─── Sensitive storage prefixes ─────────────────────────

/** All chrome.storage.local key prefixes that contain sensitive data. */
const ENCRYPTED_PREFIXES = [
  "cred:",
  "apikey:",
  "page-lock:",
  "widget-chat:",
  "widget-notes:",
  "widget-benefits:",
];

function isSensitiveKey(key: string): boolean {
  return ENCRYPTED_PREFIXES.some((p) => key.startsWith(p));
}

// ─── Migration ──────────────────────────────────────────

/** Encrypt all existing plaintext sensitive data. Call after vault setup. */
export async function migrateCredentials(): Promise<void> {
  const dek = await getSessionDek();
  if (!dek) throw new Error("Vault must be unlocked for migration");

  const all = await chrome.storage.local.get(null);
  const updates: Record<string, EncryptedValue> = {};

  for (const [key, value] of Object.entries(all)) {
    if (isSensitiveKey(key) && !isEncryptedValue(value)) {
      const plaintext = typeof value === "string" ? value : JSON.stringify(value);
      const ciphertext = await encrypt(plaintext, dek);
      updates[key] = { __encrypted: true, data: ciphertext };
    }
  }

  if (Object.keys(updates).length > 0) {
    await chrome.storage.local.set(updates);
  }
}

/** Decrypt all encrypted data back to plaintext. Call before vault removal. */
async function decryptAllCredentials(): Promise<void> {
  const dek = await getSessionDek();
  if (!dek) throw new Error("Vault must be unlocked for decryption");

  const all = await chrome.storage.local.get(null);
  const updates: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(all)) {
    if (isSensitiveKey(key) && isEncryptedValue(value)) {
      const plaintext = await decrypt(value.data, dek);
      // Restore JSON objects for structured entries, plain strings for others
      if (key.startsWith("cred:") || key.startsWith("page-lock:") || key.startsWith("widget-chat:") || key.startsWith("widget-benefits:")) {
        try { updates[key] = JSON.parse(plaintext); } catch { updates[key] = plaintext; }
      } else {
        updates[key] = plaintext;
      }
    }
  }

  if (Object.keys(updates).length > 0) {
    await chrome.storage.local.set(updates);
  }
}
