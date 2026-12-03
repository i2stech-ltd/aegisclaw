import { router } from "~/server/api/trpc";
import { pendingApprovals } from "./pendingApprovals";
import { pendingApprovalCount } from "./pendingApprovalCount";
import { custodyReceipt } from "./custodyReceipt";
import { replayReceipt } from "./replayReceipt";
import { cancelApproval } from "./cancelApproval";
import { listConnections } from "./listConnections";
import { resetAutonomy } from "./resetAutonomy";
import { revokeCapability } from "./revokeCapability";
import { revokeConnection } from "./revokeConnection";
import { syncConnections } from "./syncConnections";

export const trustRouter = router({
  pendingApprovals,
  pendingApprovalCount,
  custodyReceipt,
  replayReceipt,
  cancelApproval,
  listConnections,
  resetAutonomy,
  revokeCapability,
  revokeConnection,
  syncConnections,
});
