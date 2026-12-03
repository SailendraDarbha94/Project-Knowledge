CREATE TYPE "public"."node_provenance" AS ENUM('demo', 'ai_draft', 'reviewed');--> statement-breakpoint
ALTER TYPE "public"."branch_status" ADD VALUE 'concluded';--> statement-breakpoint
ALTER TABLE "nodes" ADD COLUMN "provenance" "node_provenance" DEFAULT 'ai_draft' NOT NULL;