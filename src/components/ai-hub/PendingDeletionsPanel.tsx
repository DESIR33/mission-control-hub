import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Check, X, Trash2, Loader2 } from "lucide-react";
import { safeFormat } from "@/lib/date-utils";
import { useToast } from "@/hooks/use-toast";
import {
  usePendingDeletions,
  useApprovePendingDeletion,
  useRejectPendingDeletion,
  type PendingDeletion,
} from "@/hooks/use-pending-deletions";

const ENTITY_LABEL: Record<PendingDeletion["entity_type"], string> = {
  task: "Task",
  contact: "Contact",
  company: "Company",
  weekly_report: "Weekly report",
};

function entityTitle(d: PendingDeletion): string {
  const s = d.entity_snapshot || {};
  switch (d.entity_type) {
    case "task":
      return s.title || "Untitled task";
    case "contact":
      return [s.first_name, s.last_name].filter(Boolean).join(" ") || s.email || "Unnamed contact";
    case "company":
      return s.name || "Unnamed company";
    case "weekly_report":
      return s.report_date ? `Week of ${String(s.report_date).slice(0, 10)}` : "Weekly report";
    default:
      return d.entity_id;
  }
}

export function PendingDeletionsPanel() {
  const { data = [], isLoading } = usePendingDeletions("pending");
  const approve = useApprovePendingDeletion();
  const reject = useRejectPendingDeletion();
  const { toast } = useToast();

  const handle = async (
    fn: () => Promise<any>,
    successMsg: string,
  ) => {
    try {
      await fn();
      toast({ title: successMsg });
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
        <div className="flex items-center gap-2">
          <Trash2 className="h-4 w-4 text-amber-400" />
          <CardTitle className="text-base">Pending deletions</CardTitle>
        </div>
        {data.length > 0 && (
          <Badge variant="secondary">{data.length}</Badge>
        )}
      </CardHeader>
      <CardContent className="space-y-2">
        {isLoading ? (
          <div className="text-xs text-muted-foreground py-4 text-center">Loading…</div>
        ) : data.length === 0 ? (
          <div className="text-xs text-muted-foreground py-4 text-center">
            No deletion requests waiting for approval.
          </div>
        ) : (
          data.map((d) => (
            <div key={d.id} className="border border-border rounded-md p-3 text-sm space-y-2 animate-fade-in">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-0.5">
                    <Badge variant="outline" className="text-[10px] font-normal">
                      {ENTITY_LABEL[d.entity_type]}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {safeFormat(d.created_at, "MMM d, h:mm a")}
                    </span>
                  </div>
                  <div className="font-medium truncate">{entityTitle(d)}</div>
                  {d.reason && (
                    <div className="text-xs text-muted-foreground mt-1 italic">"{d.reason}"</div>
                  )}
                </div>
              </div>
              <div className="flex gap-2 pt-1">
                <Button
                  size="sm"
                  variant="default"
                  className="h-7 text-xs"
                  disabled={approve.isPending}
                  onClick={() => handle(() => approve.mutateAsync(d.id), `${ENTITY_LABEL[d.entity_type]} deleted`)}
                >
                  {approve.isPending ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Check className="h-3 w-3 mr-1" />}
                  Approve
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs"
                  disabled={reject.isPending}
                  onClick={() => handle(() => reject.mutateAsync({ id: d.id }), "Deletion rejected")}
                >
                  <X className="h-3 w-3 mr-1" />
                  Reject
                </Button>
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
