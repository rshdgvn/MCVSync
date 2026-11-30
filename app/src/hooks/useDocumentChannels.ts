import { useEffect } from "react";
import { useBranchesQuery } from "@/hooks/useStaff";
import {
  handleDiscrepancyChanged,
  handleMessageLogged,
  handleOrderChanged,
  handlePaymentChanged,
  handlePurchaseOrderChanged,
  handleTransferChanged,
  refetchDocuments,
} from "@/lib/realtime/documentChannelHandlers";
import { createCatchUp } from "@/lib/realtime/catchUp";
import { documentChannels, type DocumentChannel } from "@/lib/realtime/documentChannels";
import { seesAllBranches } from "@/lib/rbac";
import { useEcho, type ReverbEcho } from "@/providers/EchoProvider";
import type { User } from "@/types/user";

function listen(echo: ReverbEcho, { name, kind }: DocumentChannel): void {
  const channel = echo.private(name);

  switch (kind) {
    case "orders":
      channel
        .listen(".ClientOrderFormStatusChanged", handleOrderChanged)
        .listen(".PaymentStatusChanged", handlePaymentChanged)
        .listen(".IncomingMessageLogged", handleMessageLogged);
      return;
    case "purchasing":
      channel
        .listen(".TransferStatusChanged", handleTransferChanged)
        .listen(".PurchaseOrderStatusChanged", handlePurchaseOrderChanged)
        .listen(".DiscrepancyChanged", handleDiscrepancyChanged);
      return;
    case "payments":
      channel.listen(".PaymentStatusChanged", handlePaymentChanged);
  }
}

export function useDocumentChannels(user: User): void {
  const echo = useEcho();
  const branches = useBranchesQuery(seesAllBranches(user)).data;
  const channels = documentChannels(user, (branches ?? []).map((branch) => branch.id));
  const key = JSON.stringify(channels);

  useEffect(() => {
    if (!echo) {
      return;
    }
    const joined = JSON.parse(key) as DocumentChannel[];
    const catchUp = createCatchUp(refetchDocuments);
    joined.forEach((channel) => {
      listen(echo, channel);
      echo.private(channel.name).subscribed(catchUp.subscribed);
    });
    return () => {
      catchUp.cancel();
      joined.forEach(({ name }) => echo.leave(name));
    };
  }, [echo, key]);
}
