import { z } from "zod";

// "YYYY" or "YYYY-MM": never more precise than the resume itself.
const DATE = /^\d{4}(-(0[1-9]|1[0-2]))?$/;
// "present" lives in endDate, so "current job with an end date" cannot be expressed.
const END_DATE = /^(present|\d{4}(-(0[1-9]|1[0-2]))?)$/;

export const ExperienceSchema = z.strictObject({
  company: z.string().nullable(),
  title: z.string().nullable(),
  startDate: z.string().regex(DATE).nullable(),
  endDate: z.string().regex(END_DATE).nullable(),
});

export const LanguageSchema = z.strictObject({
  name: z.string(),
  level: z.string().nullable(),
});

/**
 * Every key is required. Missing facts are null or [], so "not in the resume"
 * is always distinguishable from "the model forgot the field".
 */
export const ResumeSchema = z.strictObject({
  name: z.string().nullable(),
  headline: z.string().nullable(),
  skills: z.array(z.string()),
  experience: z.array(ExperienceSchema),
  languages: z.array(LanguageSchema),
  summary: z.string().nullable(),
});

export type Resume = z.infer<typeof ResumeSchema>;
