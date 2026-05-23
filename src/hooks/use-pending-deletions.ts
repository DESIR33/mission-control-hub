import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspace } from "@/hooks/use-workspace";

export interface PendingDeletion {
  id: string;
  workspace_id: string;
  entity_type: "task" | "contact" | "company" | "weekly_report";
  entity_id: string;
  entity_snapshot: Record<string, any>;
  reason: string | null;
  status: "pending" | "approved" | "rejected";
  requested_by_label: string | null;
  decided_at: string | null;
  decision_note: string | null;
  created_at: string;
}

export function usePendingDeletions(status: "pending" | "all" = "pending") {
  const { workspaceId } = useWorkspace();
  return useQuery({
    queryKey: ["pending-deletions", workspaceId, status],
    enabled: !!workspaceId,
    queryFn: async (): Promise<PendingDeletion[]> => {
      let q = (supabase as any)
        .from("pending_deletions")
        .select("*")
        .eq("workspace_id", workspaceId!)
        .order("created_at", { ascending: false })
        .limit(100);
      if (status === "pending") q = q.eq("status", "pending");
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as PendingDeletion[];
    },
  });
}

export function useApprovePendingDeletion() {
  const qc = useQueryClient();
  const { workspaceId } = useWorkspace();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await (supabase as any).rpc("approve_pending_deletion", { p_id: id });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["pending-deletions", workspaceId] });
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["contacts"] });
      qc.invalidateQueries({ queryKey: ["companies"] });
    },
  });
}

export function useRejectPendingDeletion() {
  const qc = useQueryClient();
  const { workspaceId } = useWorkspace();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason?: string }) => {
      const { data, error } = await (supabase as any).rpc("reject_pending_deletion", {
        p_id: id,
        p_reason: reason ?? null,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pending-deletions", workspaceId] }),
  });
}
