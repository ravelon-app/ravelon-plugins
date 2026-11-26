import { describe, expect, it } from "vitest";
import { generate, verifyMinisign } from "../scripts/minisign.mjs";
import { sign, signedComment, trustedComment, verify } from "../scripts/sign.mjs";

const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const catalog = Buffer.from(
  `${JSON.stringify({ catalogVersion: 1, generatedAt: "2026-11-26T12:00:00Z", commit: COMMIT, plugins: [] }, null, 2)}\n`,
);

describe("catalog signature", () => {
  it("round-trips with a throwaway key and carries the trusted comment", () => {
    const { secret, publicKey } = generate();
    const minisig = sign(catalog, secret);
    const lines = minisig.split("\n");
    expect(lines[0]).toBe("untrusted comment: signature from Ravelon catalog key");
    expect(Buffer.from(lines[1], "base64").subarray(0, 2).toString()).toBe("ED");
    expect(signedComment(minisig)).toBe(`catalog ${COMMIT} 2026-11-26T12:00:00Z`);
    expect(trustedComment(catalog)).toBe(`catalog ${COMMIT} 2026-11-26T12:00:00Z`);
    expect(verify(catalog, minisig, publicKey)).toBe(true);
    expect(verifyMinisign(catalog, minisig, publicKey)).toBe(true);
  });

  it("refuses tampered bytes, a tampered comment and another key", () => {
    const { secret, publicKey } = generate();
    const minisig = sign(catalog, secret);
    const tampered = Buffer.from(catalog);
    tampered[tampered.length - 3] ^= 1;
    expect(verify(tampered, minisig, publicKey)).toBe(false);
    const comment = minisig.replace(COMMIT, COMMIT.replace("0", "f"));
    expect(verifyMinisign(catalog, comment, publicKey)).toBe(false);
    expect(verify(catalog, minisig, generate().publicKey)).toBe(false);
    expect(verify(catalog, minisig, "RWQEHNV0z5x0trHKrJpggpXX949umdkdG3A+CIVQ4EjLYzRu+AgIyBu+")).toBe(false);
  });

  it("refuses to sign a catalog without commit", () => {
    const { secret } = generate();
    expect(() => sign(Buffer.from("{}"), secret)).toThrow(/commit/);
  });
});
