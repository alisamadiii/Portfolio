import "server-only";

import http2 from "node:http2";

import { appleCertificates, applePassTypeId, isAppleWalletConfigured } from "./apple-pass";

// "This pass changed" pushes for Apple Wallet. The payload is empty: Wallet
// then asks our web service which passes changed and downloads them. Auth is
// the Pass Type ID certificate as the TLS client cert; topic = pass type id.

const APNS_HOST = "https://api.push.apple.com";

/** Push to each token; returns the tokens Apple says are gone (410) so the caller can drop them. */
export async function pushPassUpdates(pushTokens: string[]): Promise<string[]> {
  if (!pushTokens.length || !isAppleWalletConfigured()) return [];
  const certs = appleCertificates();
  const client = http2.connect(APNS_HOST, {
    cert: certs.signerCert,
    key: certs.signerKey,
    passphrase: certs.signerKeyPassphrase,
  });
  const gone: string[] = [];
  try {
    await Promise.all(
      [...new Set(pushTokens)].map(
        (token) =>
          new Promise<void>((resolve) => {
            const req = client.request({
              ":method": "POST",
              ":path": `/3/device/${token}`,
              "apns-topic": applePassTypeId(),
              "apns-push-type": "background",
              "content-type": "application/json",
            });
            req.setTimeout(10_000, () => req.close());
            req.on("response", (headers) => {
              const status = Number(headers[":status"]);
              if (status === 410) gone.push(token);
              else if (status !== 200) console.warn(`[loyalty] APNs ${status} for a pass update`);
            });
            req.on("error", (e) => console.warn("[loyalty] APNs error", e));
            req.on("close", () => resolve());
            req.end("{}");
          })
      )
    );
  } finally {
    client.close();
  }
  return gone;
}
