#!/usr/bin/env node
// Signs catalog/index.json with minisign (scripts/minisign.mjs) and checks
// signatures.
//
//   CATALOG_SIGNING_KEY=… node scripts/sign.mjs [--catalog catalog/index.json]
//       writes catalog/index.json.minisig, trusted comment `catalog <commit> <generatedAt>`
//   node scripts/sign.mjs --verify [--catalog …] [--public-key-file catalog-public-key.txt]
//       exits 1 unless the signature verifies against the public key
//
// The secret key never appears in output or files; it is read from the
// environment only.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseSecret, publicKeyLine, signMinisign, verifyMinisign } from "./minisign.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function option(args, name) {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
}

/** `catalog <commit> <generatedAt>` from the catalog's own bytes. */
export function trustedComment(catalogBytes) {
  const catalog = JSON.parse(Buffer.from(catalogBytes).toString("utf8"));
  if (!/^[0-9a-f]{40}$/.test(catalog.commit ?? "")) throw new Error("the catalog has no valid commit");
  if (typeof catalog.generatedAt !== "string" || !catalog.generatedAt) throw new Error("the catalog has no generatedAt");
  return `catalog ${catalog.commit} ${catalog.generatedAt}`;
}

/** The trusted comment a `.minisig` carries. */
export function signedComment(minisig) {
  const line = minisig.split("\n")[2] ?? "";
  return line.startsWith("trusted comment: ") ? line.slice("trusted comment: ".length) : null;
}

export function sign(catalogBytes, secret) {
  return signMinisign(catalogBytes, secret, trustedComment(catalogBytes));
}

/** The signature verifies and its trusted comment names this catalog. */
export function verify(catalogBytes, minisig, publicKey) {
  return verifyMinisign(catalogBytes, minisig, publicKey) && signedComment(minisig) === trustedComment(catalogBytes);
}

export function main(args = process.argv.slice(2)) {
  const catalogPath = resolve(ROOT, option(args, "--catalog") ?? "catalog/index.json");
  const sigPath = `${catalogPath}.minisig`;
  const bytes = readFileSync(catalogPath);
  if (args.includes("--verify")) {
    const keyPath = resolve(ROOT, option(args, "--public-key-file") ?? "catalog-public-key.txt");
    const publicKey = readFileSync(keyPath, "utf8").trim();
    if (!verify(bytes, readFileSync(sigPath, "utf8"), publicKey)) {
      console.error(`signature of ${catalogPath} does NOT verify with ${keyPath}`);
      process.exit(1);
    }
    console.log(`signature of ${catalogPath} verifies with ${publicKey}`);
    return;
  }
  const secret = process.env.CATALOG_SIGNING_KEY;
  if (!secret) throw new Error("CATALOG_SIGNING_KEY is not set");
  const expected = option(args, "--expect-public-key");
  if (expected && publicKeyLine(parseSecret(secret)) !== expected.trim()) {
    throw new Error("CATALOG_SIGNING_KEY does not belong to the expected public key");
  }
  writeFileSync(sigPath, sign(bytes, secret));
  console.log(`wrote ${sigPath}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
