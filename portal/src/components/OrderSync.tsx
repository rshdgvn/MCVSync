import { useEffect } from "react";
import { createCatchUp } from "@/lib/realtime/catchUp";
import { createEcho } from "@/lib/realtime/echo";
import { handleOrderChanged, refetchOrders } from "@/lib/realtime/orderEvents";
import { setSocketIdSource } from "@/lib/realtime/socketId";

interface OrderSyncProps {
  clientId: number;
}

export default function OrderSync({ clientId }: OrderSyncProps) {
  useEffect(() => {
    const echo = createEcho();
    setSocketIdSource(() => echo.socketId());
    const catchUp = createCatchUp(refetchOrders);
    echo
      .private(`client.${clientId}.orders`)
      .listen(".PortalOrderChanged", handleOrderChanged)
      .subscribed(catchUp.subscribed);

    return () => {
      catchUp.cancel();
      setSocketIdSource(null);
      echo.disconnect();
    };
  }, [clientId]);

  return null;
}
