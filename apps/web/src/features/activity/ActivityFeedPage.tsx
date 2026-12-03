import type { ActivityEventDto } from '@ch/contracts';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input
} from '@ch/ui';
import { useQuery } from '@tanstack/react-query';
import { History, Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { apiFetchPaginated } from '../../shared/api-client.js';
import {
  EmptyState,
  ErrorBanner,
  LoadingCard,
  PaginationControls
} from '../../shared/components/StatePanels.js';

export function ActivityFeedPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [eventType, setEventType] = useState('');

  const qs = new URLSearchParams({ page: String(page), limit: '20' });
  if (search.trim()) qs.set('q', search.trim());
  if (eventType.trim()) qs.set('eventType', eventType.trim());

  const activityQuery = useQuery({
    queryKey: ['activity-feed', page, search, eventType],
    queryFn: () => apiFetchPaginated<ActivityEventDto>(`/activity?${qs.toString()}`)
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Activity Timeline</h1>
        <p className="text-sm text-muted-foreground">
          Business operations timeline across accessible projects, tasks, comments, and deliverables.
        </p>
      </div>

      <Card>
        <CardContent className="grid gap-3 p-4 md:grid-cols-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search activity"
              placeholder="Search summary or event..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-8"
            />
          </div>
          <select
            aria-label="Filter by event type"
            value={eventType}
            onChange={(e) => {
              setEventType(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">All Activity Types</option>
            <option value="PROJECT_CREATED">PROJECT_CREATED</option>
            <option value="PROJECT_UPDATED">PROJECT_UPDATED</option>
            <option value="PROJECT_ARCHIVED">PROJECT_ARCHIVED</option>
            <option value="PROJECT_MEMBER_ADDED">PROJECT_MEMBER_ADDED</option>
            <option value="TASK_CREATED">TASK_CREATED</option>
            <option value="TASK_ASSIGNED">TASK_ASSIGNED</option>
            <option value="TASK_STATUS_CHANGED">TASK_STATUS_CHANGED</option>
            <option value="TASK_COMPLETED">TASK_COMPLETED</option>
            <option value="TASK_REOPENED">TASK_REOPENED</option>
            <option value="TASK_COMMENT_ADDED">TASK_COMMENT_ADDED</option>
            <option value="FILE_ATTACHED">FILE_ATTACHED</option>
            <option value="FILE_REMOVED">FILE_REMOVED</option>
          </select>
        </CardContent>
      </Card>

      {activityQuery.isError ? (
        <ErrorBanner error={activityQuery.error} title="Failed to Load Activity Timeline" />
      ) : activityQuery.isLoading ? (
        <LoadingCard label="Loading business activity..." />
      ) : activityQuery.data && activityQuery.data.items.length === 0 ? (
        <EmptyState
          title="No business activities yet"
          description="Create a project, task, comment, or deliverable to see activity entries here."
        />
      ) : (
        activityQuery.data && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <History className="h-4 w-4" />
                Operational Activity Stream
              </CardTitle>
              <CardDescription>
                {activityQuery.data.pagination.totalElements} recorded business events.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="divide-y divide-border">
                {activityQuery.data.items.map((item) => (
                  <div key={item.id} className="space-y-1 py-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="font-mono">
                          {item.eventType}
                        </Badge>
                        <span className="font-medium text-foreground">{item.summary}</span>
                      </div>
                      <span className="text-muted-foreground">
                        {new Date(item.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
                      <span>By {item.actorName ?? item.actorEmail ?? 'User'}</span>
                      {item.projectId && (
                        <Link to={`/projects/${item.projectId}`} className="text-primary hover:underline">
                          View Project
                        </Link>
                      )}
                      {item.taskId && (
                        <Link to={`/tasks/${item.taskId}`} className="text-primary hover:underline">
                          View Task
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <PaginationControls
                pagination={activityQuery.data.pagination}
                onPageChange={setPage}
              />
            </CardContent>
          </Card>
        )
      )}
    </div>
  );
}
