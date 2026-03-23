import fs from "node:fs/promises";
import path from "node:path";
import Fastify from "fastify";
import type { FeishuRuntimeFactory } from "./runtime/instance-runtime-manager";
import type { CodexTurnRunner } from "./lib/codex";
import { createPlatformLogger } from "./lib/logger";
import { makeInstanceRepository } from "./repositories/instance-repository";
import { makeConversationRepository } from "./repositories/conversation-repository";
import { makeMessageRepository } from "./repositories/message-repository";
import { makeRuntimeStateStore } from "./repositories/runtime-state-store";
import { makeInstanceRuntimeManager } from "./runtime/instance-runtime-manager";
import { makeLogService } from "./platform/logs/log-service";
import { makeFeishuRuntime } from "./providers/feishu/feishu-runtime";
import { FeishuClient, normalizeFeishuClientConfig } from "./providers/feishu/feishu-client";
import { makeFeishuReplySender } from "./providers/feishu/feishu-reply-sender";
import { makeFeishuMessageEventHandler } from "./providers/feishu/feishu-message-handler";
import { makeChatService } from "./services/chat-service";
import { makeHistoryService } from "./services/history-service";
import { makeInstanceService } from "./services/instance-service";
import { migrateLegacyConfig } from "./services/migration-service";
import { registerDashboardRoutes } from "./routes/dashboard";
import { registerProvidersRoutes } from "./routes/providers";
import { registerProviderInstanceRoutes } from "./routes/provider-instances";
import { registerHealthRoutes } from "./routes/health";
import { registerLogsRoutes } from "./routes/logs";
import { registerCodexSessionRoutes } from "./routes/codex-sessions";

type BuildAppOptions = {
  rootDir?: string;
  autoStartRuntimes?: boolean;
  clientMode?: "auto" | "none" | "static";
  runtimeFactory?: FeishuRuntimeFactory;
  runTurnWithRetry?: CodexTurnRunner;
  feishuFetch?: typeof fetch;
};

const CONTENT_TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
};

async function fileExists(filePath: string) {
  try {
    return (await fs.stat(filePath)).isFile();
  } catch {
    return false;
  }
}

function getContentType(filePath: string) {
  return CONTENT_TYPES[path.extname(filePath)] ?? "application/octet-stream";
}

async function sendFile(filePath: string) {
  return fs.readFile(filePath);
}

export function buildApp({
  rootDir = process.cwd(),
  autoStartRuntimes = true,
  clientMode = "auto",
  runtimeFactory,
  runTurnWithRetry,
  feishuFetch,
}: BuildAppOptions = {}) {
  const app = Fastify({ logger: true });
  const logService = makeLogService({ rootDir });
  const platformLogger = createPlatformLogger({
    baseLogger: app.log,
    logService,
    bindings: {
      scope: "platform",
      component: "app",
    },
  });
  const instanceRepository = makeInstanceRepository(rootDir);
  const conversationRepository = makeConversationRepository(rootDir);
  const messageRepository = makeMessageRepository(rootDir);
  const runtimeStateStore = makeRuntimeStateStore();
  const defaultRuntimeFactory: FeishuRuntimeFactory = ({ instance, onEvent }) =>
    makeFeishuRuntime({
      instanceId: instance.id,
      config: instance.config,
      eventHandler: onEvent,
      logger: platformLogger.child?.({
        scope: "provider-runtime",
        providerId: instance.provider,
        instanceId: instance.id,
        component: "feishu-runtime",
      }),
    });
  const runtimeManager = makeInstanceRuntimeManager({
    instanceRepository,
    runtimeStateStore,
    runtimeFactory: runtimeFactory ?? defaultRuntimeFactory,
    eventHandlerFactory: (instanceId, instance) => {
      const client = new FeishuClient(normalizeFeishuClientConfig(instance.config), feishuFetch);
      return makeFeishuMessageEventHandler({
        instanceId,
        chatService,
        messageRepository,
        replySender: makeFeishuReplySender({
          client,
          logger: platformLogger.child?.({
            scope: "provider-event",
            providerId: instance.provider,
            instanceId,
            component: "feishu-reply-sender",
          }),
        }),
        logger: platformLogger.child?.({
          scope: "provider-event",
          providerId: instance.provider,
          instanceId,
          component: "feishu-message-handler",
        }),
      });
    },
  });
  const chatService = makeChatService({
    instanceRepository,
    conversationRepository,
    messageRepository,
    runTurnWithRetry,
    logger: platformLogger.child?.({
      scope: "chat",
      component: "chat-service",
    }),
  });
  const historyService = makeHistoryService({
    instanceRepository,
    conversationRepository,
    messageRepository,
  });
  const instanceService = makeInstanceService({
    instanceRepository,
    runtimeManager,
    chatService,
    historyService,
    feishuFetch,
    logger: platformLogger.child?.({
      scope: "platform",
      component: "instance-service",
      providerId: "feishu",
    }),
  });

  void registerHealthRoutes(app);
  void registerDashboardRoutes(app, instanceService);
  void registerProvidersRoutes(app, instanceService);
  void registerCodexSessionRoutes(app);
  void registerProviderInstanceRoutes(app, instanceService);
  void registerLogsRoutes(app, logService);

  if (clientMode !== "none") {
    const clientDistDir = path.join(rootDir, "dist", "client");
    const clientIndexPath = path.join(clientDistDir, "index.html");
    const clientDistRoot = path.resolve(clientDistDir);

    app.get("/*", async (request, reply) => {
      let requestPath = "/";

      try {
        requestPath = decodeURIComponent(request.url.split("?")[0] || "/");
      } catch {
        return reply.code(400).send({ error: "Invalid request path." });
      }

      if (requestPath === "/api" || requestPath.startsWith("/api/")) {
        return reply.callNotFound();
      }

      if (!(await fileExists(clientIndexPath))) {
        if (clientMode === "static") {
          return reply.callNotFound();
        }
        return reply.callNotFound();
      }

      if (requestPath !== "/") {
        const relativePath = requestPath.replace(/^\/+/, "");
        const candidatePath = path.resolve(clientDistDir, relativePath);
        const insideClientDist =
          candidatePath === clientDistRoot || candidatePath.startsWith(`${clientDistRoot}${path.sep}`);

        if (insideClientDist && (await fileExists(candidatePath))) {
          return reply.type(getContentType(candidatePath)).send(await sendFile(candidatePath));
        }

        if (path.extname(relativePath)) {
          return reply.callNotFound();
        }
      }

      return reply.type("text/html; charset=utf-8").send(await sendFile(clientIndexPath));
    });
  }

  app.addHook("onReady", async () => {
    await migrateLegacyConfig(rootDir);
    if (autoStartRuntimes) {
      await runtimeManager.startEnabledInstances();
    }
  });

  return app;
}
