import { lazy, Suspense } from "react";
import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { PortalShell } from "@/components/PortalShell";
import { PortalShellSkeleton } from "@/components/PortalShellSkeleton";
import { meQueryOptions, useMeQuery } from "@/hooks/useAuth";
import { activateUserCache } from "@/pwa/userCache";

const REALTIME_CONFIGURED = Boolean(import.meta.env.VITE_REVERB_APP_KEY);

const OrderSync = lazy(() => import("@/components/OrderSync"));

export const Route = createFileRoute("/_authenticated")({
  beforeLoad: async ({ context }) => {
    try {
      const user = await context.queryClient.ensureQueryData(meQueryOptions);
      void activateUserCache(user.id);
      return { user };
    } catch {
      throw redirect({ to: "/login" });
    }
  },
  pendingComponent: PortalShellSkeleton,
  pendingMs: 150,
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const clientId = useMeQuery().data?.client_id;

  return (
    <>
      {REALTIME_CONFIGURED && clientId && (
        <Suspense fallback={null}>
          <OrderSync clientId={clientId} />
        </Suspense>
      )}
      <PortalShell>
        <Outlet />
      </PortalShell>
    </>
  );
}
