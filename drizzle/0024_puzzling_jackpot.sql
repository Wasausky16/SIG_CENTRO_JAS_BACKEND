CREATE TABLE "attendance_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"activity_id" uuid NOT NULL,
	"file_key" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"reported_attendees" integer NOT NULL,
	"notes" text,
	"uploaded_by" uuid,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendance_documents_file_key_unique" UNIQUE("file_key"),
	CONSTRAINT "attendance_documents_size_positive" CHECK ("attendance_documents"."size_bytes" > 0),
	CONSTRAINT "attendance_documents_attendees_non_negative" CHECK ("attendance_documents"."reported_attendees" >= 0)
);
--> statement-breakpoint
ALTER TABLE "attendance_documents" ADD CONSTRAINT "attendance_documents_activity_id_activities_id_fk" FOREIGN KEY ("activity_id") REFERENCES "public"."activities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_documents" ADD CONSTRAINT "attendance_documents_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attendance_documents_activity_idx" ON "attendance_documents" USING btree ("activity_id");