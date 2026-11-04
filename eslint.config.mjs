import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Third-party React Bits file, kept exactly as published so it can be updated by re-running the shadcn command.
    "src/components/Dither.tsx",
    "src/components/ReflectiveCard.tsx",
    "src/components/Radar.tsx",
    "src/components/vendor/**",
  ]),
]);

export default eslintConfig;
