// Classifies a candidate email into a job-application status.
// Strategy: cheap keyword rules first (covers the vast majority of
// ATS-generated emails), falling back to a Claude call only for emails
// that look job-related but don't match a clear rule.

export type ApplicationStatus =
  | "applied"
  | "oa_assessment"
  | "interview"
  | "offer"
  | "rejected";

export interface Classification {
  isJobRelated: boolean;
  status?: ApplicationStatus;
  company?: string;
  role?: string;
}

interface EmailInput {
  from: string;
  subject: string;
  snippet: string;
}

const REJECTED_PATTERNS = [
  /unfortunately/i,
  /regret to inform/i,
  /not (be )?moving forward/i,
  /decided (not )?to (move forward|proceed) with other candidates/i,
  /other candidates whose (qualifications|experience)/i,
  /will not be (proceeding|progressing)/i,
  /pursue other candidates/i,
];

const OFFER_PATTERNS = [
  /pleased to (offer|extend)/i,
  /offer of employment/i,
  /job offer/i,
  /extend(ing)? an offer/i,
  /welcome to the team/i,
];

const INTERVIEW_PATTERNS = [
  /schedule (a|your) (call|interview)/i,
  /interview/i,
  /phone screen/i,
  /would like to (chat|speak|talk|meet)/i,
  /onsite/i,
  /next steps? in (the|our) (interview|hiring) process/i,
];

const ASSESSMENT_PATTERNS = [
  /online assessment/i,
  /coding (challenge|test|assessment)/i,
  /take-?home (assignment|project|test)/i,
  /hackerrank/i,
  /codesignal/i,
  /technical (screen|assessment)/i,
];

const APPLIED_PATTERNS = [
  /application (has been )?received/i,
  /thank you for applying/i,
  /thanks for (your interest|applying)/i,
  /we('| ha)ve received your application/i,
  /your application (for|to)/i,
];

function matchesAny(patterns: RegExp[], text: string): boolean {
  return patterns.some((p) => p.test(text));
}

const ATS_DOMAIN_SUFFIXES = [
  "greenhouse.io",
  "lever.co",
  "myworkday.com",
  "icims.com",
  "smartrecruiters.com",
  "ashbyhq.com",
  "jobvite.com",
  "taleo.net",
];

const NAME_NOISE_WORDS = [
  "careers",
  "recruiting",
  "recruitment",
  "talent acquisition",
  "hiring team",
  "no-?reply",
  "notifications?",
];

function extractCompany(from: string): string {
  // "Google Careers <careers@google.com>" -> "Google"
  const nameMatch = from.match(/^"?([^"<]+)"?\s*<([^>]+)>/);
  const displayName = nameMatch?.[1]?.trim();
  const email = nameMatch?.[2] ?? from;
  const domain = email.split("@")[1]?.toLowerCase() ?? "";

  if (displayName) {
    const noisePattern = new RegExp(`\\b(${NAME_NOISE_WORDS.join("|")})\\b`, "gi");
    const cleaned = displayName.replace(noisePattern, "").trim().replace(/[-|]+$/, "").trim();
    if (cleaned && !ATS_DOMAIN_SUFFIXES.some((d) => domain.endsWith(d))) {
      return cleaned;
    }
  }

  // Fall back to the registrable domain, minus known ATS providers.
  const parts = domain.split(".");
  const base = parts.length >= 2 ? parts[parts.length - 2] : domain;
  return base ? base[0].toUpperCase() + base.slice(1) : "Unknown";
}

function extractRole(subject: string): string | undefined {
  const patterns = [
    /application for (?:the )?(.+?)(?: position)?(?: at .+)?$/i,
    /for the (.+?) (?:role|position)/i,
    /(.+?) role at/i,
  ];
  for (const p of patterns) {
    const m = subject.match(p);
    if (m?.[1]) return m[1].trim();
  }
  return undefined;
}

export function classifyByRules(email: EmailInput): Classification {
  const text = `${email.subject}\n${email.snippet}`;

  if (matchesAny(REJECTED_PATTERNS, text)) {
    return { isJobRelated: true, status: "rejected", company: extractCompany(email.from), role: extractRole(email.subject) };
  }
  if (matchesAny(OFFER_PATTERNS, text)) {
    return { isJobRelated: true, status: "offer", company: extractCompany(email.from), role: extractRole(email.subject) };
  }
  if (matchesAny(ASSESSMENT_PATTERNS, text)) {
    return { isJobRelated: true, status: "oa_assessment", company: extractCompany(email.from), role: extractRole(email.subject) };
  }
  if (matchesAny(INTERVIEW_PATTERNS, text)) {
    return { isJobRelated: true, status: "interview", company: extractCompany(email.from), role: extractRole(email.subject) };
  }
  if (matchesAny(APPLIED_PATTERNS, text)) {
    return { isJobRelated: true, status: "applied", company: extractCompany(email.from), role: extractRole(email.subject) };
  }

  return { isJobRelated: false };
}

// Used when the email came back from the Gmail search query (so it's
// plausibly job-related) but no rule matched confidently.
export async function classifyWithClaude(email: EmailInput): Promise<Classification> {
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) {
    // No LLM configured: treat as not-confidently job-related rather than fail the sync.
    return { isJobRelated: false };
  }

  const prompt = `You classify emails related to a job search. Given the email below, respond with ONLY a JSON object (no prose) of the shape:
{"is_job_related": boolean, "company": string | null, "role": string | null, "status": "applied" | "oa_assessment" | "interview" | "offer" | "rejected" | null}

- "applied": application acknowledgement / received
- "oa_assessment": online assessment, coding challenge, take-home test
- "interview": interview invite/scheduling, phone screen, onsite
- "offer": job offer
- "rejected": rejection / not moving forward
- is_job_related should be false for newsletters, job alerts/digests, or unrelated mail.

From: ${email.from}
Subject: ${email.subject}
Snippet: ${email.snippet}`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-sonnet-5",
      max_tokens: 200,
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!res.ok) {
    console.error("Claude classification failed", res.status, await res.text());
    return { isJobRelated: false };
  }

  const data = await res.json();
  const text = data.content?.[0]?.text ?? "{}";
  try {
    const parsed = JSON.parse(text);
    if (!parsed.is_job_related) return { isJobRelated: false };
    return {
      isJobRelated: true,
      status: parsed.status ?? undefined,
      company: parsed.company ?? extractCompany(email.from),
      role: parsed.role ?? undefined,
    };
  } catch {
    return { isJobRelated: false };
  }
}

export async function classifyEmail(email: EmailInput): Promise<Classification> {
  const ruleResult = classifyByRules(email);
  if (ruleResult.isJobRelated) return ruleResult;
  return classifyWithClaude(email);
}
