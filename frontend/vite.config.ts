import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import { existsSync } from "node:fs";
import { resolve, sep } from "node:path";

const prerenderedRoutePreview: Plugin = {
  name: "prerendered-route-preview",
  configurePreviewServer(server) {
    const outputDirectory = resolve(server.config.root, server.config.build.outDir);

    server.middlewares.use((request, _response, next) => {
      if (request.method !== "GET" || !request.url) return next();

      const queryIndex = request.url.indexOf("?");
      const rawPath = queryIndex === -1 ? request.url : request.url.slice(0, queryIndex);
      const query = queryIndex === -1 ? "" : request.url.slice(queryIndex);
      let routePath: string;

      try {
        routePath = decodeURIComponent(rawPath);
      } catch {
        return next();
      }

      if (routePath.split("/").includes("..") || routePath.includes("\\")) return next();
      routePath = routePath.replace(/\/$/, "");

      const routeFile = resolve(outputDirectory, `.${routePath}`, "index.html");
      if (!routeFile.startsWith(outputDirectory + sep) || !existsSync(routeFile)) return next();

      request.url = `${routePath}/index.html${query}`;
      next();
    });
  },
};

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), prerenderedRoutePreview],
  resolve: {
    alias: {
      "@": resolve(process.cwd(), "src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
}));
