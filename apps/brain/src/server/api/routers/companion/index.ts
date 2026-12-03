import { router } from "~/server/api/trpc";
import { createToken } from "./createToken";
import { hud } from "./hud";
import { listTokens } from "./listTokens";
import { revokeToken } from "./revokeToken";

export const companionRouter = router({
  createToken,
  listTokens,
  revokeToken,
  hud,
});
