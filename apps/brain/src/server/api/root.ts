import { router, createCallerFactory } from "./trpc";
import { healthRouter } from "./routers/health";
import { trustclawRouter } from "./routers/trustclaw";
import { toolkitsRouter } from "./routers/toolkits";
import { trustRouter } from "./routers/trust";
import { companionRouter } from "./routers/companion";

export const appRouter = router({
  health: healthRouter,
  trustclaw: trustclawRouter,
  toolkits: toolkitsRouter,
  trust: trustRouter,
  companion: companionRouter,
});

export type AppRouter = typeof appRouter;
export const createCaller = createCallerFactory(appRouter);
