// Minisign-compatible signing (prehashed "ED" signatures, BLAKE2b-512) with
// Node's built-in Ed25519, so CI needs no extra binary. Ravelon verifies the
// result with the `minisign-verify` crate.
//
// Secret key format (env CATALOG_SIGNING_KEY): base64 of keyId(8) || seed(32).
// Public key format: the standard minisign public key line,
// base64("Ed" || keyId(8) || publicKey(32)).
import { createHash, createPrivateKey, createPublicKey, randomBytes, sign, verify } from "node:crypto";

const PKCS8_ED25519_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
const SPKI_ED25519_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export function parseSecret(text) {
  const raw = Buffer.from(String(text).trim(), "base64");
  if (raw.length !== 40) throw new Error("CATALOG_SIGNING_KEY must be base64 of 40 bytes (keyId || seed)");
  const keyId = raw.subarray(0, 8);
  const seed = raw.subarray(8);
  const privateKey = createPrivateKey({ key: Buffer.concat([PKCS8_ED25519_PREFIX, seed]), format: "der", type: "pkcs8" });
  const publicKey = createPublicKey(privateKey).export({ format: "der", type: "spki" }).subarray(-32);
  return { keyId, privateKey, publicKey };
}

export function generate() {
  const keyId = randomBytes(8);
  const seed = randomBytes(32);
  const secret = Buffer.concat([keyId, seed]).toString("base64");
  return { secret, publicKey: publicKeyLine(parseSecret(secret)) };
}

export function publicKeyLine({ keyId, publicKey }) {
  return Buffer.concat([Buffer.from("Ed"), keyId, publicKey]).toString("base64");
}

/** The `.minisig` file for `message`. */
export function signMinisign(message, secretText, trustedComment) {
  const { keyId, privateKey } = parseSecret(secretText);
  const prehash = createHash("blake2b512").update(message).digest();
  const signature = sign(null, prehash, privateKey);
  const comment = String(trustedComment).replace(/[\r\n]/g, " ");
  const globalSignature = sign(null, Buffer.concat([signature, Buffer.from(comment, "utf8")]), privateKey);
  return (
    `untrusted comment: signature from Ravelon catalog key\n` +
    `${Buffer.concat([Buffer.from("ED"), keyId, signature]).toString("base64")}\n` +
    `trusted comment: ${comment}\n` +
    `${globalSignature.toString("base64")}\n`
  );
}

/** Verifies a `.minisig` against a public key line; for tests and CI self-checks. */
export function verifyMinisign(message, minisig, publicKeyBase64) {
  const pk = Buffer.from(publicKeyBase64, "base64");
  if (pk.length !== 42 || pk.subarray(0, 2).toString() !== "Ed") return false;
  const publicKey = createPublicKey({ key: Buffer.concat([SPKI_ED25519_PREFIX, pk.subarray(10)]), format: "der", type: "spki" });
  const lines = minisig.split("\n");
  const sigRaw = Buffer.from(lines[1] ?? "", "base64");
  if (sigRaw.length !== 74 || sigRaw.subarray(0, 2).toString() !== "ED") return false;
  if (!sigRaw.subarray(2, 10).equals(pk.subarray(2, 10))) return false;
  const signature = sigRaw.subarray(10);
  const prehash = createHash("blake2b512").update(message).digest();
  if (!verify(null, prehash, publicKey, signature)) return false;
  const comment = (lines[2] ?? "").replace(/^trusted comment: /, "");
  const globalSignature = Buffer.from(lines[3] ?? "", "base64");
  return verify(null, Buffer.concat([signature, Buffer.from(comment, "utf8")]), publicKey, globalSignature);
}

if (import.meta.url === `file://${process.argv[1]}` && process.argv[2] === "generate") {
  const { secret, publicKey } = generate();
  console.log(JSON.stringify({ secret, publicKey }));
}
