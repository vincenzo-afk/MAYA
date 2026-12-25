import { defineConfig } from "vitest/config";
import path from "path";

const templateRoot = path.resolve(import.meta.dirname);

export default defineConfig({
  root: templateRoot,
  resolve: {
    alias: {
      "@": path.resolve(templateRoot, "client", "src"),
      "@shared": path.resolve(templateRoot, "shared"),
      "@assets": path.resolve(templateRoot, "attached_assets"),
    },
  },
  test: {
    environment: "node",
    // The first test in a file also pays for loading the server code, which is slow on a busy computer.
    testTimeout: 30_000,
    include: ["server/**/*.test.ts", "server/**/*.spec.ts"],
  },
});
