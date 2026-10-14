CREATE INDEX "leader_assignments_position_idx" ON "leader_assignments" USING btree ("position_id");--> statement-breakpoint
CREATE INDEX "leader_assignments_stake_idx" ON "leader_assignments" USING btree ("stake_id");--> statement-breakpoint
CREATE INDEX "leader_assignments_ward_idx" ON "leader_assignments" USING btree ("ward_id");--> statement-breakpoint
CREATE INDEX "users_person_idx" ON "users" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "volunteer_profiles_area_idx" ON "volunteer_profiles" USING btree ("area_id");--> statement-breakpoint
CREATE INDEX "volunteer_profiles_role_idx" ON "volunteer_profiles" USING btree ("role_id");--> statement-breakpoint
CREATE INDEX "activities_type_idx" ON "activities" USING btree ("type_id");--> statement-breakpoint
CREATE INDEX "activities_coordinator_idx" ON "activities" USING btree ("coordinator_user_id");--> statement-breakpoint
CREATE INDEX "activity_assignments_person_idx" ON "activity_assignments" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "attendance_ward_idx" ON "attendance" USING btree ("ward_id");--> statement-breakpoint
CREATE INDEX "financial_transactions_category_idx" ON "financial_transactions" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "suppliers_category_idx" ON "suppliers" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "agreements_task_idx" ON "agreements" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "meeting_attendees_person_idx" ON "meeting_attendees" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "meetings_type_idx" ON "meetings" USING btree ("type_id");--> statement-breakpoint
CREATE INDEX "meetings_leader_idx" ON "meetings" USING btree ("leader_person_id");