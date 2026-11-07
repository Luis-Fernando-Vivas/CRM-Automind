import { z } from "zod";

export const viewStateSchema = z.object({
  filter: z.unknown(),
  q: z.string().max(200).default(""),
  sort: z.unknown().optional(),
  columns: z
    .object({
      order: z.array(z.string()).optional(),
      visibility: z.record(z.boolean()).optional(),
      sizing: z.record(z.number()).optional(),
      pinning: z.object({ left: z.array(z.string()).optional(), right: z.array(z.string()).optional() }).optional(),
    })
    .optional(),
  density: z.enum(["compact", "normal", "comfortable"]).optional(),
});
export type ViewState = z.infer<typeof viewStateSchema>;
