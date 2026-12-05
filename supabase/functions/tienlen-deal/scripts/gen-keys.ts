// Generates the two tienlen-deal secrets and the public verify key. Writes no files.
//   npx --yes deno@2 run scripts/gen-keys.ts
// TIENLEN_DEAL_SECRET and TIENLEN_SIGN_KEY are secrets: store them with `supabase secrets set`
// and never commit them. The PUBLIC verify JWK is not secret; clients use it to check signatures.

const dealSecret = crypto.getRandomValues(new Uint8Array(32));
const pair = await crypto.subtle.generateKey(
  { name: "ECDSA", namedCurve: "P-256" },
  true,
  ["sign", "verify"],
);
const privateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);

let base64 = "";
for (const byte of dealSecret) base64 += String.fromCharCode(byte);

console.log("# Secrets (keep private). Put them in an env file and run:");
console.log("#   npx supabase secrets set --env-file <file>");
console.log(`TIENLEN_DEAL_SECRET=${btoa(base64)}`);
console.log(`TIENLEN_SIGN_KEY=${JSON.stringify(privateJwk)}`);
console.log("");
console.log(
  "# Public verify key (not secret). Clients use it to check card and manifest signatures:",
);
console.log(
  JSON.stringify({
    kty: publicJwk.kty,
    crv: publicJwk.crv,
    x: publicJwk.x,
    y: publicJwk.y,
  }),
);
