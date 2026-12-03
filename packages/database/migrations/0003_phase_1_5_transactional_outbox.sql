CREATE TABLE "organization_event_counters" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"last_sequence" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outbox_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"organization_sequence" bigint NOT NULL,
	"event_type" varchar(64) NOT NULL,
	"event_schema_version" integer DEFAULT 1 NOT NULL,
	"aggregate_type" varchar(64) NOT NULL,
	"aggregate_id" uuid NOT NULL,
	"aggregate_version" integer DEFAULT 1 NOT NULL,
	"actor_user_id" uuid,
	"department_id" uuid,
	"project_id" uuid,
	"visibility_scope" varchar(32) NOT NULL,
	"target_user_id" uuid,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"idempotency_key" varchar(160),
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"locked_by" varchar(128),
	"lease_expires_at" timestamp with time zone,
	"published_at" timestamp with time zone,
	"last_error" text,
	"dead_lettered_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "organization_event_counters" ADD CONSTRAINT "organization_event_counters_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_target_user_id_users_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_outbox_org_seq" ON "outbox_events" USING btree ("organization_id","organization_sequence");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_outbox_org_idempotency" ON "outbox_events" USING btree ("organization_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "idx_outbox_unpublished_poll" ON "outbox_events" USING btree ("published_at","dead_lettered_at","available_at","lease_expires_at","organization_sequence");--> statement-breakpoint
CREATE INDEX "idx_outbox_replay_scope" ON "outbox_events" USING btree ("organization_id","organization_sequence","department_id","project_id","target_user_id");--> statement-breakpoint
CREATE INDEX "idx_outbox_retention" ON "outbox_events" USING btree ("published_at","occurred_at");