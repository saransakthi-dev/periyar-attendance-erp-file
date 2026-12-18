import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { QueryErrorAlert } from "@/components/FormHelpers";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { listNotifications, markNotificationRead } from "@/features/reports/reportsApi";
import { apiClient } from "@/services/api";

export function NotificationsPage() {
  const qc = useQueryClient();
  const notifications = useQuery({
    queryKey: ["notifications"],
    queryFn: listNotifications,
  });

  const markReadMut = useMutation({
    mutationFn: markNotificationRead,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const markAllMut = useMutation({
    mutationFn: async () => {
      const { data } = await apiClient.post<{ marked_read: number }>("/notifications/read-all/");
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const unreadCount = (notifications.data || []).filter((n) => !n.is_read).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Notifications</h1>
          <p className="text-sm text-muted-foreground">
            Attendance alerts, leave updates, substitute approvals, and correction status notifications.
          </p>
        </div>
        {unreadCount > 0 && (
          <Button
            size="sm"
            variant="outline"
            disabled={markAllMut.isPending}
            onClick={() => markAllMut.mutate()}
          >
            <CheckCheck className="mr-1.5 h-4 w-4" />
            Mark All Read ({unreadCount})
          </Button>
        )}
      </div>

      {notifications.isError && (
        <QueryErrorAlert
          label="notifications"
          error={notifications.error}
          onRetry={() => notifications.refetch()}
          isFetching={notifications.isFetching}
        />
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Bell className="h-4 w-4 text-primary" />
            All Notifications ({(notifications.data || []).length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {notifications.isLoading && (
            <div className="space-y-2">
              <div className="h-14 animate-pulse rounded bg-muted" />
              <div className="h-14 animate-pulse rounded bg-muted" />
            </div>
          )}
          {(notifications.data || []).map((n) => (
            <div
              key={n.id}
              className={`flex flex-wrap items-start justify-between gap-2 rounded-md border p-3 text-sm ${
                n.is_read ? "bg-background opacity-75" : "border-primary/30 bg-primary/5"
              }`}
            >
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{n.title}</span>
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase text-muted-foreground">
                    {n.category}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">{n.message}</p>
                <p className="text-[11px] text-muted-foreground">
                  {new Date(n.created_at).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {n.link && (
                  <Link to={n.link} className="text-xs font-medium text-primary hover:underline">
                    Open
                  </Link>
                )}
                {!n.is_read && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={markReadMut.isPending}
                    onClick={() => markReadMut.mutate(n.id)}
                  >
                    Mark read
                  </Button>
                )}
              </div>
            </div>
          ))}
          {!notifications.isLoading &&
            !notifications.isError &&
            (notifications.data || []).length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No notifications yet.
              </p>
            )}
        </CardContent>
      </Card>
    </div>
  );
}
