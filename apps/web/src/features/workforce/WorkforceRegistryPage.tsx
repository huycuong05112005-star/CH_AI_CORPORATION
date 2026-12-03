import type {
  AgentConfigStatus,
  AgentProfileDto,
  AgentTier,
  CreateAgentDto,
  DepartmentDto
} from '@ch/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input
} from '@ch/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Cpu, Plus, Power, PowerOff, Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { apiFetch, apiFetchPaginated } from '../../shared/api-client.js';
import { useAuthStore } from '../../shared/auth-store.js';
import {
  AgentStatusBadge,
  AgentTierBadge,
  EmptyState,
  ErrorBanner,
  LoadingCard,
  ModalDialog,
  PaginationControls
} from '../../shared/components/StatePanels.js';

export function WorkforceRegistryPage() {
  const queryClient = useQueryClient();
  const canCreate = useAuthStore((s) => s.hasPermission('workforce:create'));
  const canActivate = useAuthStore((s) => s.hasPermission('workforce:activate'));
  const canDeactivate = useAuthStore((s) => s.hasPermission('workforce:deactivate'));

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [agentTier, setAgentTier] = useState<'' | AgentTier>('');
  const [configStatus, setConfigStatus] = useState<'' | AgentConfigStatus>('');
  const [createOpen, setCreateOpen] = useState(false);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [newDeptId, setNewDeptId] = useState('');
  const [newTier, setNewTier] = useState<AgentTier>('SPECIALIST');
  const [newStatus, setNewStatus] = useState<AgentConfigStatus>('DRAFT');
  const [description, setDescription] = useState('');
  const [responsibilitiesText, setResponsibilitiesText] = useState('');
  const [systemInstructionRef, setSystemInstructionRef] = useState('prompts/agents/custom-v1');
  const [formValidationError, setFormValidationError] = useState<string | null>(null);

  const departmentsQuery = useQuery({
    queryKey: ['departments', 'filter-options'],
    queryFn: () => apiFetch<DepartmentDto[]>('/departments')
  });

  const qs = new URLSearchParams({ page: String(page), limit: '10' });
  if (search.trim()) qs.set('q', search.trim());
  if (departmentId) qs.set('departmentId', departmentId);
  if (agentTier) qs.set('agentTier', agentTier);
  if (configStatus) qs.set('configStatus', configStatus);

  const agentsQuery = useQuery({
    queryKey: ['agents', page, search, departmentId, agentTier, configStatus],
    queryFn: () => apiFetchPaginated<AgentProfileDto>(`/agents?${qs.toString()}`)
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateAgentDto) =>
      apiFetch<AgentProfileDto>('/agents', {
        method: 'POST',
        body: JSON.stringify(payload)
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['agents'] });
      void queryClient.invalidateQueries({ queryKey: ['departments'] });
      setCreateOpen(false);
      setCode('');
      setName('');
      setJobTitle('');
      setDescription('');
      setResponsibilitiesText('');
      setFormValidationError(null);
    }
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'activate' | 'deactivate' }) =>
      apiFetch<AgentProfileDto>(`/agents/${id}/${action}`, { method: 'POST' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['agents'] });
    }
  });

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormValidationError(null);

    const normalizedCode = code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,64}$/.test(normalizedCode)) {
      setFormValidationError('Code must be 3-64 uppercase characters (A-Z, 0-9, -, _).');
      return;
    }
    if (name.trim().length < 2 || jobTitle.trim().length < 2) {
      setFormValidationError('Name and Job Title must each be at least 2 characters.');
      return;
    }

    const responsibilities = responsibilitiesText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    createMutation.mutate({
      code: normalizedCode,
      name: name.trim(),
      jobTitle: jobTitle.trim(),
      departmentId: newDeptId || null,
      agentTier: newTier,
      description: description.trim() || null,
      responsibilities,
      configStatus: newStatus,
      systemInstructionRef: systemInstructionRef.trim() || 'prompts/agents/default',
      modelPolicyRef: { tier: 'standard' },
      toolConfigRef: { mode: 'registry-only' },
      knowledgeScopeRef: { scope: newDeptId ? 'department' : 'corporate' },
      inputSchema: { type: 'object' },
      outputSchema: { type: 'object' }
    });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">AI Workforce Registry</h1>
          <p className="text-sm text-muted-foreground">
            Registered AI employee configuration blueprints, version snapshots, and
            configuration lifecycle states (<code className="font-mono">DRAFT</code> /{' '}
            <code className="font-mono">CONFIGURED</code> /{' '}
            <code className="font-mono">DISABLED</code>).
          </p>
        </div>
        {canCreate && (
          <Button type="button" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Register AI Agent
          </Button>
        )}
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid gap-3 p-4 md:grid-cols-4">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search AI agents"
              placeholder="Search code, name, title..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-8"
            />
          </div>

          <select
            aria-label="Filter by department"
            value={departmentId}
            onChange={(e) => {
              setDepartmentId(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">All Departments</option>
            {departmentsQuery.data?.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by tier"
            value={agentTier}
            onChange={(e) => {
              setAgentTier(e.target.value as '' | AgentTier);
              setPage(1);
            }}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">All Tiers</option>
            <option value="EXECUTIVE">EXECUTIVE</option>
            <option value="MANAGER">MANAGER</option>
            <option value="SPECIALIST">SPECIALIST</option>
          </select>

          <select
            aria-label="Filter by config status"
            value={configStatus}
            onChange={(e) => {
              setConfigStatus(e.target.value as '' | AgentConfigStatus);
              setPage(1);
            }}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">All Config Statuses</option>
            <option value="CONFIGURED">CONFIGURED</option>
            <option value="DRAFT">DRAFT</option>
            <option value="DISABLED">DISABLED</option>
          </select>
        </CardContent>
      </Card>

      {agentsQuery.isError && (
        <ErrorBanner error={agentsQuery.error} title="Failed to Load AI Workforce" />
      )}
      {toggleStatusMutation.isError && (
        <ErrorBanner error={toggleStatusMutation.error} title="Status Update Failed" />
      )}

      {agentsQuery.isLoading ? (
        <LoadingCard label="Loading AI workforce registry..." />
      ) : agentsQuery.data && agentsQuery.data.items.length === 0 ? (
        <EmptyState
          title="No AI agents match the current filters"
          description="Adjust your filters or register a new AI employee configuration profile."
        />
      ) : (
        agentsQuery.data && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Cpu className="h-4 w-4" />
                Registered Profiles
              </CardTitle>
              <CardDescription>
                Configuration-only registry records (runtime execution begins in Phase 1.3+).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="divide-y divide-border">
                {agentsQuery.data.items.map((agent) => (
                  <div
                    key={agent.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/workforce/${agent.id}`}
                          className="text-sm font-semibold hover:underline"
                        >
                          {agent.name}
                        </Link>
                        <Badge variant="outline" className="font-mono text-xs">
                          {agent.code}
                        </Badge>
                        <AgentTierBadge tier={agent.agentTier} />
                        <AgentStatusBadge status={agent.configStatus} />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {agent.jobTitle} ·{' '}
                        {agent.departmentName ?? 'Executive / Cross-Department'} · Version{' '}
                        {agent.currentVersion}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <Link to={`/workforce/${agent.id}`}>
                        <Button type="button" variant="outline" size="sm">
                          Inspect
                        </Button>
                      </Link>
                      {agent.configStatus !== 'CONFIGURED' && canActivate && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={toggleStatusMutation.isPending}
                          onClick={() =>
                            toggleStatusMutation.mutate({ id: agent.id, action: 'activate' })
                          }
                        >
                          <Power className="h-3.5 w-3.5" />
                          Activate
                        </Button>
                      )}
                      {agent.configStatus !== 'DISABLED' && canDeactivate && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-rose-600 hover:text-rose-700"
                          disabled={toggleStatusMutation.isPending}
                          onClick={() =>
                            toggleStatusMutation.mutate({ id: agent.id, action: 'deactivate' })
                          }
                        >
                          <PowerOff className="h-3.5 w-3.5" />
                          Disable
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <PaginationControls
                pagination={agentsQuery.data.pagination}
                onPageChange={setPage}
              />
            </CardContent>
          </Card>
        )
      )}

      {/* Register AI Agent Modal */}
      <ModalDialog
        open={createOpen}
        title="Register AI Employee Configuration"
        description="Creates an immutable version 1 snapshot in agent_versions."
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          {formValidationError && (
            <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-700">
              {formValidationError}
            </div>
          )}
          {createMutation.isError && <ErrorBanner error={createMutation.error} />}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="agent-code" className="text-xs font-medium">
                Agent Code
              </label>
              <Input
                id="agent-code"
                placeholder="TECH_QA_01"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="agent-name" className="text-xs font-medium">
                Display Name
              </label>
              <Input
                id="agent-name"
                placeholder="QA Reliability Specialist"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="agent-title" className="text-xs font-medium">
                Job Title
              </label>
              <Input
                id="agent-title"
                placeholder="Automated Quality Engineer"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="agent-dept" className="text-xs font-medium">
                Department
              </label>
              <select
                id="agent-dept"
                value={newDeptId}
                onChange={(e) => setNewDeptId(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">Executive / Unassigned</option>
                {departmentsQuery.data?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="agent-tier" className="text-xs font-medium">
                Agent Tier
              </label>
              <select
                id="agent-tier"
                value={newTier}
                onChange={(e) => setNewTier(e.target.value as AgentTier)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="SPECIALIST">SPECIALIST</option>
                <option value="MANAGER">MANAGER</option>
                <option value="EXECUTIVE">EXECUTIVE</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="agent-status" className="text-xs font-medium">
                Initial Config Status
              </label>
              <select
                id="agent-status"
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as AgentConfigStatus)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="DRAFT">DRAFT</option>
                <option value="CONFIGURED">CONFIGURED</option>
                <option value="DISABLED">DISABLED</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="agent-prompt-ref" className="text-xs font-medium">
              System Instruction Ref
            </label>
            <Input
              id="agent-prompt-ref"
              value={systemInstructionRef}
              onChange={(e) => setSystemInstructionRef(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="agent-desc" className="text-xs font-medium">
              Description
            </label>
            <textarea
              id="agent-desc"
              rows={2}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="agent-resp" className="text-xs font-medium">
              Responsibilities (one per line)
            </label>
            <textarea
              id="agent-resp"
              rows={3}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              placeholder="Validate release checklists&#10;Review regression coverage"
              value={responsibilitiesText}
              onChange={(e) => setResponsibilitiesText(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Registering...' : 'Register AI Agent'}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
