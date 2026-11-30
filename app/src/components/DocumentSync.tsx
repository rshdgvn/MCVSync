import { useDocumentChannels } from "@/hooks/useDocumentChannels";
import type { User } from "@/types/user";

export function DocumentSync({ user }: { user: User }) {
  useDocumentChannels(user);
  return null;
}
