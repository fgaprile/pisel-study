// Shared by the build (Node) and the browser. Uses only WebCrypto, so the same
// code encrypts at build time and decrypts on the phone.
//
// Format of content.enc (JSON): { v, iter, salt, iv, ct }, binary parts in base64.
// Key: PBKDF2-SHA256, 600,000 iterations, 256-bit AES-GCM key.
// The salt is a fixed public constant, so a friend who has entered the passphrase
// once stays unlocked after later deploys. Only the IV is random on each build.
const ITER = 600000;
const SALT = new TextEncoder().encode("civics-story-path/v1");

const b64 = {
  enc: (buf) => {
    let s = "";
    for (const byte of new Uint8Array(buf)) s += String.fromCharCode(byte);
    return btoa(s);
  },
  dec: (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0)),
};

export async function deriveKey(passphrase, iter = ITER) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: SALT, iterations: iter },
    base,
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"],
  );
}

export async function exportKey(key) {
  return b64.enc(await crypto.subtle.exportKey("raw", key));
}

export async function importKey(text) {
  return crypto.subtle.importKey("raw", b64.dec(text), "AES-GCM", false, ["decrypt"]);
}

/** Encrypts a JSON-able value. Returns the text to store in content.enc. */
export async function encrypt(value, passphrase, iter = ITER) {
  const key = await deriveKey(passphrase, iter);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(value));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain);
  return JSON.stringify({ v: 1, iter, iv: b64.enc(iv), ct: b64.enc(ct) });
}

/** Decrypts with a CryptoKey. Throws if the key is wrong or the data was changed. */
export async function decryptWithKey(text, key) {
  const { v, iv, ct } = JSON.parse(text);
  if (v !== 1) throw new Error("unknown content version");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64.dec(iv) }, key, b64.dec(ct));
  return JSON.parse(new TextDecoder().decode(plain));
}

/** Decrypts with a passphrase. Returns { value, key } so the caller can remember the key. */
export async function decrypt(text, passphrase) {
  const key = await deriveKey(passphrase, JSON.parse(text).iter);
  return { value: await decryptWithKey(text, key), key };
}
