import { seesAllBranches } from "@/lib/rbac";
import type { Role, User } from "@/types/user";

export type DocumentChannelKind = "orders" | "purchasing" | "payments";

export interface DocumentChannel {
  name: string;
  kind: DocumentChannelKind;
}

const ORDER_ROLES: ReadonlySet<Role> = new Set(["sales", "purchasing", "accounting", "logistics", "admin", "super_admin"]);
const PURCHASING_ROLES: ReadonlySet<Role> = new Set(["purchasing", "admin", "super_admin"]);
const PAYMENT_ROLES: ReadonlySet<Role> = new Set(["accounting", "admin", "super_admin"]);

export function documentChannels(user: User, allBranchIds: number[]): DocumentChannel[] {
  const { role } = user;
  if (!role) {
    return [];
  }
  const branchIds = seesAllBranches(user) ? allBranchIds : user.branch ? [user.branch.id] : [];

  return [
    ...(ORDER_ROLES.has(role) ? branchIds.map((id) => ({ name: `branch.${id}.orders`, kind: "orders" as const })) : []),
    ...(PURCHASING_ROLES.has(role) ? branchIds.map((id) => ({ name: `branch.${id}.purchasing`, kind: "purchasing" as const })) : []),
    ...(PAYMENT_ROLES.has(role) ? [{ name: "payments", kind: "payments" as const }] : []),
  ];
}
