import { pgTable, serial, text, integer, real, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const generationHistoryTable = pgTable("generation_history", {
  id: serial("id").primaryKey(),
  filename: text("filename").notNull(),
  entriesCount: integer("entries_count").notNull(),
  totalTA: real("total_ta").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertGenerationHistorySchema = createInsertSchema(generationHistoryTable).omit({ id: true, createdAt: true });
export type InsertGenerationHistory = z.infer<typeof insertGenerationHistorySchema>;
export type GenerationHistory = typeof generationHistoryTable.$inferSelect;
