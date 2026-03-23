import fs from "node:fs/promises";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { buildApp } from "./app";
import { env } from "./config/env";

async function attachViteDevServer(app: FastifyInstance, rootDir: string) {
  const { createServer } = await import("vite");
  const vite = await createServer({
    root: rootDir,
    appType: "custom",
    server: {
      middlewareMode: true,
      hmr: false,
    },
  });

  app.addHook("onClose", async () => {
    await vite.close();
  });

  app.get("/*", async (request, reply) => {
    const url = request.raw.url ?? "/";

    if (url === "/api" || url.startsWith("/api/")) {
      return reply.callNotFound();
    }

    reply.hijack();

    try {
      await new Promise<void>((resolve, reject) => {
        vite.middlewares(request.raw, reply.raw, (error?: Error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      });

      if (reply.raw.writableEnded) {
        return;
      }

      const template = await fs.readFile(path.join(rootDir, "index.html"), "utf8");
      const html = await vite.transformIndexHtml(url, template);
      reply.raw.statusCode = 200;
      reply.raw.setHeader("Content-Type", "text/html; charset=utf-8");
      reply.raw.end(html);
    } catch (error) {
      if (error instanceof Error) {
        vite.ssrFixStacktrace(error);
      }
      reply.raw.statusCode = 500;
      reply.raw.setHeader("Content-Type", "text/plain; charset=utf-8");
      reply.raw.end(error instanceof Error ? error.message : "Failed to serve dashboard.");
    }
  });
}

async function start() {
  const rootDir = process.cwd();
  const useViteDevServer = process.env.NODE_ENV !== "production";
  const app = buildApp({
    rootDir,
    clientMode: useViteDevServer ? "none" : "auto",
  });

  if (useViteDevServer) {
    await attachViteDevServer(app, rootDir);
  }

  await app.listen({ host: env.HOST, port: env.PORT });
}

start().catch((error) => {
  console.error(error);
  process.exit(1);
});
