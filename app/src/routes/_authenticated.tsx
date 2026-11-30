import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { AppShellSkeleton } from "@/components/AppShellSkeleton";
import { BrandedScreen } from "@/components/BrandedScreen";
import { DocumentSync } from "@/components/DocumentSync";
import { EmptyState } from "@/components/EmptyState";
import { OfflineSync } from "@/components/OfflineSync";
import { EchoProvider } from "@/providers/EchoProvider";
import { meQueryOptions, useMeQuery } from "@/hooks/useAuth";
import { activateUserCache } from "@/pwa/userCache";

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
  component: AuthenticatedLayout,
  pendingComponent: AppShellSkeleton,
  pendingMs: 150,
});

function AuthenticatedLayout() {
  const meQuery = useMeQuery();
  const user = meQuery.data;

  if (!user) {
    return null;
  }

  if (!user.role) {
    return (
      <BrandedScreen>
        <EmptyState
          title="No role assigned"
          description="Your account doesn't have a role assigned yet. Contact your administrator."
        />
      </BrandedScreen>
    );
  }

  return (
    <EchoProvider user={user}>
      <DocumentSync user={user} />
      <OfflineSync userId={user.id} />
      <AppShell role={user.role}>
        <Outlet />
      </AppShell>
    </EchoProvider>
  );
}
