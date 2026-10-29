// Security headers (Phase 10). `frame-ancestors 'none'` is the only ENFORCED Content-Security-Policy part: nobody may put
// the site in a frame. The full policy below is REPORT-ONLY: the browser reports (in its console) what it would block and
// blocks nothing, so it can be tightened later without risk of breaking the game.
//  - script-src needs 'unsafe-inline' for Next's own inline scripts and our boot script (src/lib/bootGate.ts); a nonce
//    would replace it. Development also needs 'unsafe-eval'.
//  - connect-src: Firebase sign-in (identitytoolkit, securetoken) and the Firestore client. Gemini is called by the server only.
//  - frame-src: Firebase Auth may open its helper frame on the project's own domains.
//  - fonts are self-hosted by next/font; images are our own files plus data: and blob: (canvas, WebGL); the camera is not used.
const isDev = process.env.NODE_ENV !== "production";
const cspReportOnly = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://apis.google.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  `connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com${isDev ? " ws://localhost:* http://localhost:*" : ""}`,
  "frame-src https://*.firebaseapp.com https://accounts.google.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "Content-Security-Policy-Report-Only", value: cspReportOnly },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
];
