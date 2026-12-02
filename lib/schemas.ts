import * as z from "zod/v4";

/** A piece of text in the reader's language, with an English version so a lawyer or paralegal can check it. */
const Bi = z.strictObject({
  local: z.string().describe("Text in the reader's chosen language, in simple everyday words."),
  english: z.string().describe("The same text in simple English."),
});

export const DOCUMENT_CATEGORIES = [
  "bail_order",
  "bail_rejection",
  "bail_bond",
  "remand_order",
  "charge_sheet",
  "fir",
  "summons",
  "warrant",
  "judgment",
  "court_notice",
  "prison_document",
  "other_legal",
  "not_legal",
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

export const ExplanationSchema = z.strictObject({
  // Read first, explain second: transcribing the whole text up front makes the explanation more accurate.
  extracted_text: z
    .string()
    .describe("Step 1 (OCR): the full original text of the document, transcribed faithfully, page by page. Mark unreadable parts as [unreadable]."),
  readable: z
    .boolean()
    .describe("False if the image is too blurry, cut off or dark to read reliably."),
  category: z
    .enum(DOCUMENT_CATEGORIES)
    .describe("Step 2: the type of document. bail_rejection = bail application dismissed/rejected."),
  category_confidence: z.enum(["high", "medium", "low"]),
  document_type: Bi.describe("Specific name of the document, e.g. 'Bail order of the Chief Judicial Magistrate'."),
  key_points: z
    .array(Bi)
    .describe("The 3 most important things for the person, each one short simple sentence. Most important first."),
  summary: Bi.describe("Plain-language explanation in 4 to 8 short sentences: what this paper means for the person's life. NOT a translation of the paper."),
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
  missing_info: z
    .array(
      z.strictObject({
        item: Bi.describe("What is missing, incomplete or unclear in the document itself."),
        why_it_matters: Bi.describe("Why this matters for the person, in one short sentence."),
        severity: z.enum(["important", "minor"]),
      }),
    )
    .describe("Information a document of this category normally contains but this one lacks or leaves unclear."),
  lawyer_questions: z
    .array(
      z.strictObject({
        question: Bi.describe("A short, specific question the person or family should ask their lawyer."),
        why: Bi.describe("Why this question helps, in one short sentence."),
      }),
    )
    .describe("4 to 7 questions based on THIS document, most useful first."),
  terms: z.array(
    z.strictObject({
      term: z.string().describe("The legal word or phrase as it appears, e.g. 'surety', 'personal bond'."),
      meaning: Bi,
    }),
  ),
  warnings: z
    .array(Bi)
    .describe("Doubts about reading or interpreting this document that must be checked with a lawyer."),
  spoken_script: z
    .string()
    .describe("A complete explanation written to be HEARD, in the reader's language only, as described in the instructions."),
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
