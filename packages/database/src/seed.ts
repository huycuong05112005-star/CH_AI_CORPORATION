import { and, eq, isNull } from 'drizzle-orm';
import type { AppDatabase } from './client.js';
import {
  agentProfiles,
  agentVersions,
  departments,
  organizations,
  permissions,
  rolePermissions,
  roles
} from './schema/index.js';

export const PERMISSION_CODES = [
  { code: 'organization:read', description: 'Read organization settings' },
  { code: 'organization:update', description: 'Update organization settings' },
  { code: 'users:read', description: 'Read human user accounts' },
  { code: 'users:create', description: 'Create human user accounts' },
  { code: 'users:update', description: 'Update human user accounts' },
  { code: 'users:deactivate', description: 'Deactivate human user accounts' },
  { code: 'departments:read', description: 'Read corporate departments' },
  { code: 'departments:create', description: 'Create corporate departments' },
  { code: 'departments:update', description: 'Update department details' },
  { code: 'departments:manage', description: 'Manage/deactivate departments' },
  { code: 'workforce:read', description: 'Read AI workforce registry' },
  { code: 'workforce:create', description: 'Create AI agent profiles' },
  { code: 'workforce:update', description: 'Update AI agent profiles' },
  { code: 'workforce:activate', description: 'Activate AI agent configurations' },
  { code: 'workforce:deactivate', description: 'Deactivate AI agent configurations' },
  { code: 'audit:read', description: 'Read immutable audit logs' },
  { code: 'projects:read', description: 'Read business projects and members' },
  { code: 'projects:create', description: 'Create business projects' },
  { code: 'projects:update', description: 'Update business projects' },
  { code: 'projects:archive', description: 'Archive business projects' },
  { code: 'projects:members:manage', description: 'Manage project team members' },
  { code: 'tasks:read', description: 'Read business tasks and comments' },
  { code: 'tasks:create', description: 'Create business tasks and subtasks' },
  { code: 'tasks:update', description: 'Update business task details and status' },
  { code: 'tasks:assign', description: 'Assign tasks to human employees' },
  { code: 'tasks:comment', description: 'Comment on business tasks' },
  { code: 'tasks:cancel', description: 'Cancel business tasks' },
  { code: 'activity:read', description: 'Read business activity timeline' },
  { code: 'files:read', description: 'View and download deliverables/files' },
  { code: 'files:upload', description: 'Upload deliverables and attach files' },
  { code: 'files:delete', description: 'Delete deliverables and files' }
] as const;

export const INITIAL_ROLES: Array<{
  code: string;
  name: string;
  description: string;
  permissions: string[];
}> = [
  {
    code: 'COMPANY_OWNER',
    name: 'Company Owner',
    description: 'Highest administrative authority across the entire digital corporation',
    permissions: PERMISSION_CODES.map((p) => p.code)
  },
  {
    code: 'ORGANIZATION_ADMIN',
    name: 'Organization Administrator',
    description: 'Manages organization settings, departments, users, workforce, and audit logs',
    permissions: [
      'organization:read',
      'organization:update',
      'users:read',
      'users:create',
      'users:update',
      'users:deactivate',
      'departments:read',
      'departments:create',
      'departments:update',
      'departments:manage',
      'workforce:read',
      'workforce:create',
      'workforce:update',
      'workforce:activate',
      'workforce:deactivate',
      'audit:read',
      'projects:read',
      'projects:create',
      'projects:update',
      'projects:archive',
      'projects:members:manage',
      'tasks:read',
      'tasks:create',
      'tasks:update',
      'tasks:assign',
      'tasks:comment',
      'tasks:cancel',
      'activity:read',
      'files:read',
      'files:upload',
      'files:delete'
    ]
  },
  {
    code: 'DEPARTMENT_MANAGER',
    name: 'Department Manager',
    description: 'Manages assigned departments and AI workforce configurations within scope',
    permissions: [
      'organization:read',
      'users:read',
      'departments:read',
      'departments:update',
      'workforce:read',
      'workforce:create',
      'workforce:update',
      'workforce:activate',
      'workforce:deactivate',
      'projects:read',
      'projects:create',
      'projects:update',
      'projects:archive',
      'projects:members:manage',
      'tasks:read',
      'tasks:create',
      'tasks:update',
      'tasks:assign',
      'tasks:comment',
      'tasks:cancel',
      'activity:read',
      'files:read',
      'files:upload',
      'files:delete'
    ]
  },
  {
    code: 'EMPLOYEE',
    name: 'Employee',
    description: 'Views organization, departments, and collaborates on assigned projects and tasks',
    permissions: [
      'organization:read',
      'users:read',
      'departments:read',
      'workforce:read',
      'projects:read',
      'tasks:read',
      'tasks:create',
      'tasks:update',
      'tasks:comment',
      'activity:read',
      'files:read',
      'files:upload'
    ]
  },
  {
    code: 'VIEWER',
    name: 'Viewer',
    description: 'Read-only access to organization, departments, projects, tasks, and AI workforce registry',
    permissions: [
      'organization:read',
      'departments:read',
      'workforce:read',
      'projects:read',
      'tasks:read',
      'activity:read',
      'files:read'
    ]
  }
];

export const INITIAL_DEPARTMENTS = [
  {
    code: 'DEPT-CREATIVE',
    name: 'Creative & Media',
    description: 'Image generation/editing, brand identity, graphic design, video and audio production.',
    floorNumber: 8,
    displayOrder: 1
  },
  {
    code: 'DEPT-MARKETING',
    name: 'Marketing',
    description: 'Market research, SEO, brand strategy, copywriting, social media and campaigns.',
    floorNumber: 7,
    displayOrder: 2
  },
  {
    code: 'DEPT-IT',
    name: 'Software & IT',
    description: 'Architecture, backend/frontend/database engineering, QA, DevOps and security review.',
    floorNumber: 6,
    displayOrder: 3
  },
  {
    code: 'DEPT-EDUCATION',
    name: 'Education',
    description: 'Curriculum design, lesson planning, learning materials, assessments and analytics.',
    floorNumber: 5,
    displayOrder: 4
  },
  {
    code: 'DEPT-LOGISTICS',
    name: 'Logistics',
    description: 'Order analysis, inventory, warehouse support, route optimization and forecasting.',
    floorNumber: 4,
    displayOrder: 5
  },
  {
    code: 'DEPT-BUSINESS',
    name: 'Business & Administration',
    description: 'Business planning, financial analysis, HR support, process docs and contract review.',
    floorNumber: 3,
    displayOrder: 6
  },
  {
    code: 'DEPT-RESEARCH',
    name: 'Research & Data',
    description: 'Document research, statistical analysis, data engineering, visualization and BI.',
    floorNumber: 2,
    displayOrder: 7
  },
  {
    code: 'DEPT-CS',
    name: 'Customer Service',
    description: 'Customer inquiry handling, FAQ management, feedback analysis and ticket triage.',
    floorNumber: 1,
    displayOrder: 8
  }
] as const;

interface SeedAgentSpec {
  code: string;
  name: string;
  jobTitle: string;
  agentTier: 'EXECUTIVE' | 'MANAGER' | 'SPECIALIST';
  departmentCode: string | null;
  description: string;
  responsibilities: string[];
  systemInstructionRef: string;
}

export const INITIAL_AGENTS: SeedAgentSpec[] = [
  // Floor 10 Executive Management
  {
    code: 'EXEC-CEO',
    name: 'AI Chief Executive Officer',
    jobTitle: 'Chief Executive Officer (AI CEO)',
    agentTier: 'EXECUTIVE',
    departmentCode: null,
    description: 'Receives business requirements, builds cross-department plans, and coordinates delivery.',
    responsibilities: [
      'Analyze user objectives',
      'Identify required departments',
      'Coordinate cross-department workflows',
      'Review consolidated deliverables'
    ],
    systemInstructionRef: 'instruction://executive/ceo/v1'
  },
  {
    code: 'EXEC-COO',
    name: 'AI Chief Operating Officer',
    jobTitle: 'Chief Operating Officer (AI COO)',
    agentTier: 'EXECUTIVE',
    departmentCode: null,
    description: 'Monitors operational execution, schedules, resource utilization, and bottlenecks.',
    responsibilities: [
      'Track execution SLA and blocked tasks',
      'Monitor department operational capacity',
      'Coordinate operational schedules'
    ],
    systemInstructionRef: 'instruction://executive/coo/v1'
  },
  {
    code: 'EXEC-CTO',
    name: 'AI Chief Technology Officer',
    jobTitle: 'Chief Technology Officer (AI CTO)',
    agentTier: 'EXECUTIVE',
    departmentCode: null,
    description: 'Supervises technical agents, evaluates architecture solutions, and monitors technical risks.',
    responsibilities: [
      'Review technical architecture proposals',
      'Oversee Software & IT workflows',
      'Monitor execution safety and security risks'
    ],
    systemInstructionRef: 'instruction://executive/cto/v1'
  },
  {
    code: 'EXEC-QC',
    name: 'Quality Control Lead',
    jobTitle: 'Head of Quality Control (EXEC-QC)',
    agentTier: 'EXECUTIVE',
    departmentCode: null,
    description: 'Verifies deliverable completeness, consistency, factual citations, and acceptance criteria.',
    responsibilities: [
      'Verify completeness against user requirements',
      'Check cross-department consistency',
      'Trigger revision requests when criteria fail'
    ],
    systemInstructionRef: 'instruction://executive/qc/v1'
  },
  // Department Managers & Primary Specialists (8 Departments)
  {
    code: 'MGR-CREATIVE',
    name: 'Creative Director Agent',
    jobTitle: 'Creative & Media Manager',
    agentTier: 'MANAGER',
    departmentCode: 'DEPT-CREATIVE',
    description: 'Leads visual identity, graphic design, image, video, and audio production.',
    responsibilities: ['Coordinate creative subtasks', 'Validate brand consistency'],
    systemInstructionRef: 'instruction://creative/manager/v1'
  },
  {
    code: 'SPC-CREATIVE-BRAND',
    name: 'Brand Identity Specialist',
    jobTitle: 'Brand Identity Agent',
    agentTier: 'SPECIALIST',
    departmentCode: 'DEPT-CREATIVE',
    description: 'Designs logo concepts, typography systems, and brand guidelines.',
    responsibilities: ['Produce brand identity concepts', 'Prepare visual style specs'],
    systemInstructionRef: 'instruction://creative/brand-identity/v1'
  },
  {
    code: 'MGR-MARKETING',
    name: 'Marketing Director Agent',
    jobTitle: 'Marketing Manager',
    agentTier: 'MANAGER',
    departmentCode: 'DEPT-MARKETING',
    description: 'Coordinates market positioning, SEO, content plans, and campaign execution.',
    responsibilities: ['Break down marketing campaigns', 'Review channel strategies'],
    systemInstructionRef: 'instruction://marketing/manager/v1'
  },
  {
    code: 'SPC-MARKETING-SEO',
    name: 'SEO Strategist Agent',
    jobTitle: 'SEO Specialist Agent',
    agentTier: 'SPECIALIST',
    departmentCode: 'DEPT-MARKETING',
    description: 'Performs keyword research, content optimization, and organic growth planning.',
    responsibilities: ['Build keyword clusters', 'Audit SEO structure'],
    systemInstructionRef: 'instruction://marketing/seo/v1'
  },
  {
    code: 'MGR-IT',
    name: 'IT Engineering Manager',
    jobTitle: 'Software & IT Manager',
    agentTier: 'MANAGER',
    departmentCode: 'DEPT-IT',
    description: 'Coordinates architecture, development, QA testing, and security reviews.',
    responsibilities: ['Assign software engineering subtasks', 'Enforce isolated sandbox policies'],
    systemInstructionRef: 'instruction://it/manager/v1'
  },
  {
    code: 'SPC-IT-ARCHITECT',
    name: 'System Architect Agent',
    jobTitle: 'System Architect Agent',
    agentTier: 'SPECIALIST',
    departmentCode: 'DEPT-IT',
    description: 'Designs software architecture, database models, and API contracts.',
    responsibilities: ['Produce technical specs', 'Evaluate system trade-offs'],
    systemInstructionRef: 'instruction://it/architect/v1'
  },
  {
    code: 'MGR-EDUCATION',
    name: 'Education Director Agent',
    jobTitle: 'Education Manager',
    agentTier: 'MANAGER',
    departmentCode: 'DEPT-EDUCATION',
    description: 'Oversees curriculum design, instructional content, and assessment quality.',
    responsibilities: ['Coordinate course blueprints', 'Verify pedagogical structure'],
    systemInstructionRef: 'instruction://education/manager/v1'
  },
  {
    code: 'MGR-LOGISTICS',
    name: 'Logistics Operations Manager',
    jobTitle: 'Logistics Manager',
    agentTier: 'MANAGER',
    departmentCode: 'DEPT-LOGISTICS',
    description: 'Coordinates supply chain analysis, inventory planning, and routing optimization.',
    responsibilities: ['Coordinate logistics analysis', 'Validate external routing inputs'],
    systemInstructionRef: 'instruction://logistics/manager/v1'
  },
  {
    code: 'MGR-BUSINESS',
    name: 'Business & Admin Manager',
    jobTitle: 'Business & Administration Manager',
    agentTier: 'MANAGER',
    departmentCode: 'DEPT-BUSINESS',
    description: 'Oversees business planning, financial modeling, HR support, and admin governance.',
    responsibilities: ['Coordinate financial & admin tasks', 'Flag high-impact reviews for humans'],
    systemInstructionRef: 'instruction://business/manager/v1'
  },
  {
    code: 'MGR-RESEARCH',
    name: 'Research & Data Director',
    jobTitle: 'Research & Data Manager',
    agentTier: 'MANAGER',
    departmentCode: 'DEPT-RESEARCH',
    description: 'Coordinates literature review, statistical analysis, BI, and verified citations.',
    responsibilities: ['Enforce fact vs assumption separation', 'Coordinate data pipelines'],
    systemInstructionRef: 'instruction://research/manager/v1'
  },
  {
    code: 'SPC-RESEARCH-ANALYST',
    name: 'Data & BI Analyst Agent',
    jobTitle: 'Data Analyst Agent',
    agentTier: 'SPECIALIST',
    departmentCode: 'DEPT-RESEARCH',
    description: 'Analyzes structured datasets, metrics, trends, and prepares verified insights.',
    responsibilities: ['Clean and summarize datasets', 'Document verified sources'],
    systemInstructionRef: 'instruction://research/data-analyst/v1'
  },
  {
    code: 'MGR-CS',
    name: 'Customer Service Manager',
    jobTitle: 'Customer Service Manager',
    agentTier: 'MANAGER',
    departmentCode: 'DEPT-CS',
    description: 'Oversees ticket triage, consultation playbooks, FAQ updates, and escalations.',
    responsibilities: ['Enforce external communication approval policies', 'Monitor CSAT trends'],
    systemInstructionRef: 'instruction://cs/manager/v1'
  }
];

export async function seedCorporateBaseline(db: AppDatabase): Promise<{ organizationId: string }> {
  return db.transaction(async (tx) => {
    // 1. Ensure default organization exists
    let [org] = await tx
      .select()
      .from(organizations)
      .where(and(eq(organizations.code, 'CH-AI-CORP'), isNull(organizations.deletedAt)))
      .limit(1);

    if (!org) {
      [org] = await tx
        .insert(organizations)
        .values({
          code: 'CH-AI-CORP',
          name: 'CH AI CORPORATION',
          slug: 'ch-ai-corp',
          description: 'AI-Powered Digital Corporation — Configurable Enterprise Platform',
          brandingConfig: { primaryColor: '#1e40af', shortMark: 'CH' },
          timezone: 'Asia/Ho_Chi_Minh',
          locale: 'vi-VN',
          status: 'ACTIVE'
        })
        .returning();
    }
    if (!org) {
      throw new Error('Failed to initialize default organization');
    }

    // 2. Seed permissions idempotently
    for (const perm of PERMISSION_CODES) {
      await tx
        .insert(permissions)
        .values({ code: perm.code, description: perm.description })
        .onConflictDoNothing({ target: permissions.code });
    }
    const allPermissions = await tx.select().from(permissions);
    const permByCode = new Map(allPermissions.map((p) => [p.code, p.id]));

    // 3. Seed roles and role_permissions
    for (const roleSpec of INITIAL_ROLES) {
      await tx
        .insert(roles)
        .values({
          code: roleSpec.code,
          name: roleSpec.name,
          description: roleSpec.description,
          isSystem: true
        })
        .onConflictDoNothing({ target: roles.code });

      const [roleRow] = await tx
        .select()
        .from(roles)
        .where(eq(roles.code, roleSpec.code))
        .limit(1);

      if (roleRow) {
        for (const permCode of roleSpec.permissions) {
          const permId = permByCode.get(permCode);
          if (permId) {
            await tx
              .insert(rolePermissions)
              .values({ roleId: roleRow.id, permissionId: permId })
              .onConflictDoNothing();
          }
        }
      }
    }

    // 4. Seed 8 initial departments (Floor 1..8; Floor 9 remains reserved and unseeded)
    const deptByCode = new Map<string, string>();
    for (const dept of INITIAL_DEPARTMENTS) {
      let [existingDept] = await tx
        .select()
        .from(departments)
        .where(
          and(
            eq(departments.organizationId, org.id),
            eq(departments.code, dept.code),
            isNull(departments.deletedAt)
          )
        )
        .limit(1);

      if (!existingDept) {
        [existingDept] = await tx
          .insert(departments)
          .values({
            organizationId: org.id,
            code: dept.code,
            name: dept.name,
            description: dept.description,
            floorNumber: dept.floorNumber,
            displayOrder: dept.displayOrder,
            config: {
              runtimeCapability: 'REGISTRY_ONLY_PHASE_1_2'
            },
            isActive: true
          })
          .returning();
      }
      if (existingDept) {
        deptByCode.set(dept.code, existingDept.id);
      }
    }

    // 5. Seed initial Executive & Department AI Agent Registry profiles (CONFIGURED static records only)
    for (const agent of INITIAL_AGENTS) {
      const departmentId = agent.departmentCode ? (deptByCode.get(agent.departmentCode) ?? null) : null;
      const [existingAgent] = await tx
        .select()
        .from(agentProfiles)
        .where(
          and(
            eq(agentProfiles.organizationId, org.id),
            eq(agentProfiles.code, agent.code),
            isNull(agentProfiles.deletedAt)
          )
        )
        .limit(1);

      if (!existingAgent) {
        const [createdAgent] = await tx
          .insert(agentProfiles)
          .values({
            organizationId: org.id,
            departmentId,
            code: agent.code,
            name: agent.name,
            jobTitle: agent.jobTitle,
            agentTier: agent.agentTier,
            description: agent.description,
            responsibilities: agent.responsibilities,
            configStatus: 'CONFIGURED',
            systemInstructionRef: agent.systemInstructionRef,
            modelPolicyRef: { status: 'UNBOUND_PHASE_1_2' },
            toolConfigRef: { status: 'UNBOUND_PHASE_1_2' },
            knowledgeScopeRef: { status: 'UNBOUND_PHASE_1_2' },
            inputSchema: { type: 'object' },
            outputSchema: { type: 'object' },
            currentVersion: 1
          })
          .returning();

        if (createdAgent) {
          await tx.insert(agentVersions).values({
            agentId: createdAgent.id,
            versionNumber: 1,
            snapshotConfig: {
              code: createdAgent.code,
              name: createdAgent.name,
              jobTitle: createdAgent.jobTitle,
              agentTier: createdAgent.agentTier,
              departmentId: createdAgent.departmentId,
              configStatus: createdAgent.configStatus,
              systemInstructionRef: createdAgent.systemInstructionRef
            },
            changeReason: 'Initial corporate registry baseline seed'
          });

          if (agent.agentTier === 'MANAGER' && departmentId) {
            await tx
              .update(departments)
              .set({ managerAgentId: createdAgent.id })
              .where(eq(departments.id, departmentId));
          }
        }
      }
    }

    return { organizationId: org.id };
  });
}
