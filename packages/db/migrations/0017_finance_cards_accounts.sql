CREATE TYPE "public"."finance_account_kind" AS ENUM('bank', 'cash', 'ewallet', 'other');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('cash', 'transfer', 'card', 'other');--> statement-breakpoint
ALTER TYPE "public"."transaction_kind" ADD VALUE 'refund';--> statement-breakpoint
CREATE TABLE "card_payment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"card_id" uuid NOT NULL,
	"statement_date" date NOT NULL,
	"amount_minor" bigint NOT NULL,
	"paid_on" date NOT NULL,
	"from_account_id" uuid,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "credit_card" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"issuer" text NOT NULL,
	"name" text NOT NULL,
	"holder_name" text,
	"network" text,
	"last4" text,
	"exp_month" integer,
	"exp_year" integer,
	"statement_day" integer NOT NULL,
	"due_day" integer NOT NULL,
	"supplementary" boolean DEFAULT false NOT NULL,
	"color" text DEFAULT '#1e293b' NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_account" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"name" text NOT NULL,
	"kind" "finance_account_kind" DEFAULT 'bank' NOT NULL,
	"institution" text,
	"color" text DEFAULT '#0f766e' NOT NULL,
	"opening_balance_minor" bigint DEFAULT 0 NOT NULL,
	"opening_date" date NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "finance_transaction" ADD COLUMN "subcategory" text;--> statement-breakpoint
ALTER TABLE "finance_transaction" ADD COLUMN "merchant" text;--> statement-breakpoint
ALTER TABLE "finance_transaction" ADD COLUMN "merchant_detail" text;--> statement-breakpoint
ALTER TABLE "finance_transaction" ADD COLUMN "payment_method" "payment_method";--> statement-breakpoint
ALTER TABLE "finance_transaction" ADD COLUMN "card_id" uuid;--> statement-breakpoint
ALTER TABLE "finance_transaction" ADD COLUMN "account_id" uuid;--> statement-breakpoint
ALTER TABLE "finance_transaction" ADD COLUMN "refund_of_id" uuid;--> statement-breakpoint
ALTER TABLE "recurring_rule" ADD COLUMN "day_of_month" integer;--> statement-breakpoint
ALTER TABLE "recurring_rule" ADD COLUMN "payment_method" "payment_method";--> statement-breakpoint
ALTER TABLE "recurring_rule" ADD COLUMN "card_id" uuid;--> statement-breakpoint
ALTER TABLE "recurring_rule" ADD COLUMN "account_id" uuid;--> statement-breakpoint
ALTER TABLE "card_payment" ADD CONSTRAINT "card_payment_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_payment" ADD CONSTRAINT "card_payment_card_id_credit_card_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."credit_card"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_payment" ADD CONSTRAINT "card_payment_from_account_id_finance_account_id_fk" FOREIGN KEY ("from_account_id") REFERENCES "public"."finance_account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_card" ADD CONSTRAINT "credit_card_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_account" ADD CONSTRAINT "finance_account_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "card_payment_card_idx" ON "card_payment" USING btree ("card_id");--> statement-breakpoint
CREATE INDEX "credit_card_owner_idx" ON "credit_card" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "finance_account_owner_idx" ON "finance_account" USING btree ("owner_id");--> statement-breakpoint
ALTER TABLE "finance_transaction" ADD CONSTRAINT "finance_transaction_card_id_credit_card_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."credit_card"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_transaction" ADD CONSTRAINT "finance_transaction_account_id_finance_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."finance_account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_transaction" ADD CONSTRAINT "finance_transaction_refund_of_id_finance_transaction_id_fk" FOREIGN KEY ("refund_of_id") REFERENCES "public"."finance_transaction"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_rule" ADD CONSTRAINT "recurring_rule_card_id_credit_card_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."credit_card"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_rule" ADD CONSTRAINT "recurring_rule_account_id_finance_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."finance_account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "finance_transaction_card_idx" ON "finance_transaction" USING btree ("card_id");