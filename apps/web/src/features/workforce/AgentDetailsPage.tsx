import type {
  AgentProfileDto,
  AgentTier,
  AgentVersionDto,
  DepartmentDto,
  UpdateAgentDto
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
import { ArrowLeft, History, Power, PowerOff, Save } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { apiFetch } from '../../shared/api-client.js';
import { useAuthStore } from '../../shared/auth-store.js';
import {
  AgentStatusBadge,
  AgentTierBadge,
  ErrorBanner,
  LoadingCard
} from '../../shared/components/StatePanels.js';

interface AgentDetailResponse {
  profile: AgentProfileDto;
  versions: AgentVersionDto[];
}

export function AgentDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const canUpdate = useAuthStore((s) => s.hasPermission('workforce:update'));
  const canActivate = useAuthStore((s) => s.hasPermission('workforce:activate'));
  const canDeactivate = useAuthStore((s) => s.hasPermission('workforce:deactivate'));

  const agentQuery = useQuery({
    queryKey: ['agent', id],
    queryFn: () => apiFetch<AgentDetailResponse>(`/agents/${id}`),
    enabled: Boolean(id)
  });

  const departmentsQuery = useQuery({
    queryKey: ['departments', 'agent-detail'],
    queryFn: () => apiFetch<DepartmentDto[]>('/departments')
  });

  const [name, setName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [agentTier, setAgentTier] = useState<AgentTier>('SPECIALIST');
  const [description, setDescription] = useState('');
  const [systemInstructionRef, setSystemInstructionRef] = useState('');
  const [responsibilitiesText, setResponsibilitiesText] = useState('');
  const [modelPolicyJson, setModelPolicyJson] = useState('{}');
  const [toolConfigJson, setToolConfigJson] = useState('{}');
  const [knowledgeScopeJson, setKnowledgeScopeJson] = useState('{}');
  const [changeReason, setChangeReason] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (agentQuery.data?.profile) {
      const p = agentQuery.data.profile;
      setName(p.name);
      setJobTitle(p.jobTitle);
      setDepartmentId(p.departmentId ?? '');
      setAgentTier(p.agentTier);
      setDescription(p.description ?? '');
      setSystemInstructionRef(p.systemInstructionRef);
      setResponsibilitiesText(p.responsibilities.join('\n'));
      setModelPolicyJson(JSON.stringify(p.modelPolicyRef, null, 2));
      setToolConfigJson(JSON.stringify(p.toolConfigRef, null, 2));
      setKnowledgeScopeJson(JSON.stringify(p.knowledgeScopeRef, null, 2));
    }
  }, [agentQuery.data]);

  const updateMutation = useMutation({
    mutationFn: (payload: UpdateAgentDto) =>
      apiFetch<AgentProfileDto>(`/agents/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['agent', id] });
      void queryClient.invalidateQueries({ queryKey: ['agents'] });
      setChangeReason('');
      setSavedNotice('Configuration updated and new immutable version snapshot recorded.');
    }
  });

  const statusMutation = useMutation({
    mutationFn: (action: 'activate' | 'deactivate') =>
      apiFetch<AgentProfileDto>(`/agents/${id}/${action}`, { method: 'POST' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['agent', id] });
      void queryClient.invalidateQueries({ queryKey: ['agents'] });
    }
  });

  if (agentQuery.isLoading) {
    return <LoadingCard label="Loading AI agent profile..." />;
  }

  if (agentQuery.isError) {
    return <ErrorBanner error={agentQuery.error} title="Unable to Load AI Agent" />;
  }

  const data = agentQuery.data;
  if (!data) return null;
  const { profile, versions } = data;

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    setSavedNotice(null);

    let parsedModelPolicy: Record<string, unknown>;
    let parsedToolConfig: Record<string, unknown>;
    let parsedKnowledgeScope: Record<string, unknown>;

    try {
      parsedModelPolicy = JSON.parse(modelPolicyJson) as Record<string, unknown>;
      parsedToolConfig = JSON.parse(toolConfigJson) as Record<string, unknown>;
      parsedKnowledgeScope = JSON.parse(knowledgeScopeJson) as Record<string, unknown>;
    } catch {
      setValidationError('Model Policy, Tool Config, and Knowledge Scope must be valid JSON.');
      return;
    }

    updateMutation.mutate({
      name: name.trim(),
      jobTitle: jobTitle.trim(),
      departmentId: departmentId || null,
      agentTier,
      description: description.trim() || null,
      systemInstructionRef: systemInstructionRef.trim(),
      responsibilities: responsibilitiesText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
      modelPolicyRef: parsedModelPolicy,
      toolConfigRef: parsedToolConfig,
      knowledgeScopeRef: parsedKnowledgeScope,
      changeReason: changeReason.trim() || undefined
    });
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link to="/workforce">
            <Button type="button" variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">{profile.name}</h1>
              <Badge variant="outline" className="font-mono text-xs">
                {profile.code}
              </Badge>
              <AgentTierBadge tier={profile.agentTier} />
              <AgentStatusBadge status={profile.configStatus} />
            </div>
            <p className="text-xs text-muted-foreground">
              {profile.jobTitle} · Current Version v{profile.currentVersion}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {profile.configStatus !== 'CONFIGURED' && canActivate && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={statusMutation.isPending}
              onClick={() => statusMutation.mutate('activate')}
            >
              <Power className="h-4 w-4" />
              Set CONFIGURED
            </Button>
          )}
          {profile.configStatus !== 'DISABLED' && canDeactivate && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={statusMutation.isPending}
              onClick={() => statusMutation.mutate('deactivate')}
            >
              <PowerOff className="h-4 w-4" />
              Disable Agent
            </Button>
          )}
        </div>
      </div>

      {validationError && (
        <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700">
          {validationError}
        </div>
      )}
      {updateMutation.isError && <ErrorBanner error={updateMutation.error} />}
      {statusMutation.isError && <ErrorBanner error={statusMutation.error} />}
      {savedNotice && (
        <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          {savedNotice}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Configuration Profile</CardTitle>
          <CardDescription>
            Updating configuration creates an immutable snapshot in{' '}
            <code className="font-mono">agent_versions</code>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="detail-name" className="text-xs font-medium">
                  Name
                </label>
                <Input
                  id="detail-name"
                  disabled={!canUpdate}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="detail-title" className="text-xs font-medium">
                  Job Title
                </label>
                <Input
                  id="detail-title"
                  disabled={!canUpdate}
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="detail-dept" className="text-xs font-medium">
                  Department
                </label>
                <select
                  id="detail-dept"
                  disabled={!canUpdate}
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-50"
                >
                  <option value="">Executive / Unassigned</option>
                  {departmentsQuery.data?.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="detail-tier" className="text-xs font-medium">
                  Agent Tier
                </label>
                <select
                  id="detail-tier"
                  disabled={!canUpdate}
                  value={agentTier}
                  onChange={(e) => setAgentTier(e.target.value as AgentTier)}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-50"
                >
                  <option value="EXECUTIVE">EXECUTIVE</option>
                  <option value="MANAGER">MANAGER</option>
                  <option value="SPECIALIST">SPECIALIST</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="detail-prompt" className="text-xs font-medium">
                System Instruction Ref
              </label>
              <Input
                id="detail-prompt"
                disabled={!canUpdate}
                value={systemInstructionRef}
                onChange={(e) => setSystemInstructionRef(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="detail-desc" className="text-xs font-medium">
                Description
              </label>
              <textarea
                id="detail-desc"
                rows={2}
                disabled={!canUpdate}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-50"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="detail-resp" className="text-xs font-medium">
                Responsibilities (one per line)
              </label>
              <textarea
                id="detail-resp"
                rows={3}
                disabled={!canUpdate}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-50"
                value={responsibilitiesText}
                onChange={(e) => setResponsibilitiesText(e.target.value)}
              />
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="detail-model-policy" className="text-xs font-medium">
                  Model Policy Ref (JSON)
                </label>
                <textarea
                  id="detail-model-policy"
                  rows={4}
                  disabled={!canUpdate}
                  className="w-full rounded-md border border-input bg-background p-2 font-mono text-xs disabled:opacity-50"
                  value={modelPolicyJson}
                  onChange={(e) => setModelPolicyJson(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="detail-tool-config" className="text-xs font-medium">
                  Tool Config Ref (JSON)
                </label>
                <textarea
                  id="detail-tool-config"
                  rows={4}
                  disabled={!canUpdate}
                  className="w-full rounded-md border border-input bg-background p-2 font-mono text-xs disabled:opacity-50"
                  value={toolConfigJson}
                  onChange={(e) => setToolConfigJson(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="detail-knowledge" className="text-xs font-medium">
                  Knowledge Scope Ref (JSON)
                </label>
                <textarea
                  id="detail-knowledge"
                  rows={4}
                  disabled={!canUpdate}
                  className="w-full rounded-md border border-input bg-background p-2 font-mono text-xs disabled:opacity-50"
                  value={knowledgeScopeJson}
                  onChange={(e) => setKnowledgeScopeJson(e.target.value)}
                />
              </div>
            </div>

            {canUpdate && (
              <div className="flex flex-wrap items-end justify-between gap-4 border-t border-border pt-4">
                <div className="min-w-[260px] flex-1 space-y-1.5">
                  <label htmlFor="detail-reason" className="text-xs font-medium">
                    Change Reason (for Version Snapshot)
                  </label>
                  <Input
                    id="detail-reason"
                    placeholder="e.g. Updated model routing policy"
                    value={changeReason}
                    onChange={(e) => setChangeReason(e.target.value)}
                  />
                </div>
                <Button type="submit" disabled={updateMutation.isPending}>
                  <Save className="h-4 w-4" />
                  {updateMutation.isPending ? 'Saving Version...' : 'Save Configuration'}
                </Button>
              </div>
            )}
          </form>
        </CardContent>
      </Card>

      {/* Immutable Version History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4" />
            Configuration Version History
          </CardTitle>
          <CardDescription>{versions.length} recorded configuration snapshots</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {versions.map((ver) => (
            <div key={ver.id} className="rounded-md border border-border p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge variant="secondary" className="font-mono">
                    v{ver.versionNumber}
                  </Badge>
                  <span className="font-medium">
                    {ver.changeReason || 'Configuration snapshot'}
                  </span>
                </div>
                <span className="text-muted-foreground">
                  {new Date(ver.createdAt).toLocaleString()}
                </span>
              </div>
              <pre className="mt-2 overflow-x-auto rounded bg-muted/40 p-2 font-mono text-[11px]">
                {JSON.stringify(ver.snapshotConfig, null, 2)}
              </pre>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
