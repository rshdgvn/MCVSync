import { PENDING_MESSAGES_PARAMS, useMessagesQuery } from "@/hooks/useIncomingMessages";
import { useLogisticsSummaryQuery } from "@/hooks/useLogistics";
import { useSalesHomeQuery } from "@/hooks/useSalesFollowUps";
import type { Role } from "@/types/user";

export function useNavBadges(role: Role): Record<string, number> {
  const isSales = role === "sales";
  const pendingMessages = useMessagesQuery(PENDING_MESSAGES_PARAMS, isSales);
  const followUps = useSalesHomeQuery(isSales).data;
  const deliveries = useLogisticsSummaryQuery(role === "logistics").data;

  return {
    intakePending: pendingMessages.data?.meta.total ?? 0,
    dispatchWaiting: followUps?.dispatch.count ?? 0,
    cancellationRequests: followUps?.cancellation_requests.count ?? 0,
    readyToDeliver: deliveries?.ready_to_deliver ?? 0,
  };
}
