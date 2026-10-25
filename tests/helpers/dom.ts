// Imported first by every screen test (the ones that run in a simulated browser, `// @vitest-environment jsdom`).
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => cleanup());
