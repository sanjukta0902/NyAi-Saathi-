import * as z from "zod/v4";

/** A piece of text in the reader's language, with an English version so a lawyer or paralegal can check it. */
const Bi = z.strictObject({
  local: z.string().describe("Text in the reader's chosen language, in simple everyday words."),
  english: z.string().describe("The same text in simple English."),
});

export const ExplanationSchema = z.strictObject({
  is_legal_document: z
    .boolean()
    .describe("False if the input is not a court, police or prison document."),
  readable: z
    .boolean()
    .describe("False if the image is too blurry, cut off or dark to read reliably."),
  document_type: Bi.describe("What kind of document this is, e.g. bail order, bail bond, charge sheet."),
  summary: Bi.describe("3 to 6 short sentences: what this paper says and what it means for the person."),
  case_details: z.strictObject({
    court: z.string(),
    case_number: z.string(),
    fir_number: z.string(),
    police_station: z.string(),
    order_date: z.string(),
    judge: z.string(),
  }).describe("Copied exactly from the document. Empty string when not present."),
  charges: z.array(
    z.strictObject({
      section: z.string().describe("Section number exactly as written, e.g. 'Section 303(2)'."),
      law: z.string().describe("e.g. BNS 2023, IPC 1860, NDPS Act 1985."),
      plain_meaning: Bi,
      bailable: z.enum(["bailable", "non_bailable", "unknown"]),
    }),
  ),
  bail: z.strictObject({
    status: z.enum(["granted", "rejected", "pending", "not_applicable", "unclear"]),
    explanation: Bi,
  }),
  amounts: z.array(
    z.strictObject({
      what: Bi.describe("What the money is for, e.g. personal bond, each surety."),
      amount: z.string().describe("Exactly as written, e.g. '₹25,000'."),
    }),
  ),
  conditions: z.array(
    z.strictObject({
      original: z.string().describe("The condition as written in the document."),
      meaning: Bi.describe("What the person must or must not do, in plain words."),
    }),
  ),
  important_dates: z.array(
    z.strictObject({
      date: z.string().describe("Exactly as written."),
      what: Bi,
    }),
  ),
  next_steps: z.array(Bi).describe("Concrete practical steps, in order."),
  terms: z.array(
    z.strictObject({
      term: z.string().describe("The legal word or phrase as it appears, e.g. 'surety', 'personal bond'."),
      meaning: Bi,
    }),
  ),
  warnings: z
    .array(Bi)
    .describe("Anything unclear, unreadable, or that must be checked with a lawyer."),
  extracted_text: z
    .string()
    .describe("The full original text of the document, transcribed as faithfully as possible."),
});

export type Explanation = z.infer<typeof ExplanationSchema>;

export const AnswerSchema = z.strictObject({
  answer: z.string().describe("Answer in the reader's language."),
  answer_english: z.string().describe("The same answer in simple English."),
});

export type Answer = z.infer<typeof AnswerSchema>;

export const RightsTranslationSchema = z.strictObject({
  items: z.array(
    z.strictObject({
      id: z.string(),
      title: z.string(),
      body: z.string(),
    }),
  ),
});
