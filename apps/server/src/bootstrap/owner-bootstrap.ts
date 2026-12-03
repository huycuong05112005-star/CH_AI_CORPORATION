import { randomUUID } from 'node:crypto';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { parseServerEnv } from '@ch/config';
import {
  createDatabasePool,
  createDrizzleDb,
  seedCorporateBaseline,
  type AppDatabase
} from '@ch/database';
import {
  auditLogs,
  roles,
  userPreferences,
  userRoleAssignments,
  users
} from '@ch/database/schema';
import { and, eq, isNull } from 'drizzle-orm';
import { PasswordService } from '../modules/identity-access/password.service.js';

export interface OwnerBootstrapInput {
  email: string;
  password: string;
  fullName: string;
}

export async function executeOwnerBootstrap(
  db: AppDatabase,
  params: OwnerBootstrapInput
): Promise<{ userId: string; organizationId: string; email: string }> {
  const email = params.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Invalid owner email format.');
  }
  if (params.password.length < 12) {
    throw new Error('Owner password must be at least 12 characters long.');
  }

  const { organizationId } = await seedCorporateBaseline(db);

  const [ownerRole] = await db
    .select()
    .from(roles)
    .where(eq(roles.code, 'COMPANY_OWNER'))
    .limit(1);

  if (!ownerRole) {
    throw new Error('COMPANY_OWNER role missing after baseline seed.');
  }

  // Check if any COMPANY_OWNER already exists in this organization
  const existingOwners = await db
    .select({ userId: users.id })
    .from(userRoleAssignments)
    .innerJoin(users, eq(userRoleAssignments.userId, users.id))
    .where(
      and(
        eq(userRoleAssignments.organizationId, organizationId),
        eq(userRoleAssignments.roleId, ownerRole.id),
        isNull(users.deletedAt)
      )
    )
    .limit(1);

  if (existingOwners.length > 0) {
    throw new Error(
      'Refusing duplicate bootstrap: a COMPANY_OWNER account already exists for this organization.'
    );
  }

  const passwordService = new PasswordService();
  const passwordHash = await passwordService.hash(params.password);
  const correlationId = `bootstrap-${randomUUID()}`;

  const createdUser = await db.transaction(async (tx) => {
    const [insertedUser] = await tx
      .insert(users)
      .values({
        organizationId,
        email,
        passwordHash,
        fullName: params.fullName.trim() || 'Company Owner',
        status: 'ACTIVE'
      })
      .returning();

    if (!insertedUser) {
      throw new Error('Failed to insert owner user');
    }

    await tx.insert(userRoleAssignments).values({
      organizationId,
      userId: insertedUser.id,
      roleId: ownerRole.id,
      scopeType: 'ORG'
    });

    await tx.insert(userPreferences).values({
      userId: insertedUser.id,
      organizationId
    });

    await tx.insert(auditLogs).values({
      organizationId,
      actorUserId: insertedUser.id,
      action: 'OWNER_BOOTSTRAPPED',
      resourceType: 'USER',
      resourceId: insertedUser.id,
      correlationId,
      metadata: {
        email,
        role: 'COMPANY_OWNER'
      }
    });

    return insertedUser;
  });

  return {
    userId: createdUser.id,
    organizationId,
    email: createdUser.email
  };
}

async function promptHidden(question: string): Promise<string> {
  const rl = readline.createInterface({ input, output });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}

async function runCli(): Promise<void> {
  const env = parseServerEnv(process.env);
  const args = process.argv.slice(2);
  const emailArgIdx = args.indexOf('--email');
  const nameArgIdx = args.indexOf('--name');

  const email =
    (emailArgIdx !== -1 ? args[emailArgIdx + 1] : undefined) ??
    process.env.OWNER_BOOTSTRAP_EMAIL ??
    (await promptHidden('Owner Email: '));

  const fullName =
    (nameArgIdx !== -1 ? args[nameArgIdx + 1] : undefined) ??
    process.env.OWNER_BOOTSTRAP_NAME ??
    'Company Owner';

  const password =
    process.env.OWNER_BOOTSTRAP_PASSWORD ??
    (await promptHidden('Owner Password (min 12 chars): '));

  const pool = createDatabasePool(env.DATABASE_URL, 2);
  try {
    const db = createDrizzleDb(pool);
    const result = await executeOwnerBootstrap(db, {
      email,
      password,
      fullName
    });
    console.log(
      `Owner bootstrap completed successfully (userId=${result.userId}, organizationId=${result.organizationId}, email=${result.email}).`
    );
  } finally {
    await pool.end();
  }
}

const isDirectExecution =
  process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop() ?? '');

if (isDirectExecution) {
  runCli().catch((error: unknown) => {
    console.error(
      'Owner bootstrap failed:',
      error instanceof Error ? error.message : 'Unknown error'
    );
    process.exit(1);
  });
}
