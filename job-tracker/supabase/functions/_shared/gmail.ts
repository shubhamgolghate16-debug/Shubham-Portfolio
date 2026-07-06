// Minimal Gmail API client used by the gmail-sync edge function.
// Only ever requests the read-only gmail.readonly scope.

export interface GmailTokens {
  accessToken: string;
  expiresAt: number; // epoch ms
}

export async function refreshAccessToken(refreshToken: string): Promise<GmailTokens> {
  const clientId = Deno.env.get("GOOGLE_CLIENT_ID")!;
  const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET")!;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    throw new Error(`Gmail token refresh failed: ${res.status} ${await res.text()}`);
  }

  const data = await res.json();
  return {
    accessToken: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
}

// Search query catching common ATS + job-related senders/subjects.
// Narrowed further by keyword classification once messages are fetched.
export const JOB_EMAIL_QUERY =
  '(subject:(application OR interview OR assessment OR offer OR "phone screen" OR onsite OR recruiter OR "hiring") ' +
  "OR from:(greenhouse.io OR lever.co OR myworkday.com OR icims.com OR smartrecruiters.com OR ashbyhq.com OR jobvite.com OR taleo.net))";

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  snippet: string;
  internalDate: string; // epoch ms as string
}

export async function listCandidateMessages(
  accessToken: string,
  { after }: { after?: Date } = {},
): Promise<{ id: string; threadId: string }[]> {
  let query = JOB_EMAIL_QUERY;
  if (after) {
    const epochDays = Math.floor(after.getTime() / 1000);
    query += ` after:${epochDays}`;
  }

  const results: { id: string; threadId: string }[] = [];
  let pageToken: string | undefined;

  do {
    const url = new URL("https://gmail.googleapis.com/gmail/v1/users/me/messages");
    url.searchParams.set("q", query);
    url.searchParams.set("maxResults", "50");
    if (pageToken) url.searchParams.set("pageToken", pageToken);

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      throw new Error(`Gmail list messages failed: ${res.status} ${await res.text()}`);
    }
    const data = await res.json();
    for (const m of data.messages ?? []) {
      results.push({ id: m.id, threadId: m.threadId });
    }
    pageToken = data.nextPageToken;
  } while (pageToken && results.length < 200);

  return results;
}

export async function getMessage(
  accessToken: string,
  messageId: string,
): Promise<GmailMessageSummary> {
  const url = new URL(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}`);
  url.searchParams.set("format", "metadata");
  url.searchParams.append("metadataHeaders", "From");
  url.searchParams.append("metadataHeaders", "Subject");

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Gmail get message failed: ${res.status} ${await res.text()}`);
  }
  const data = await res.json();
  const headers: { name: string; value: string }[] = data.payload?.headers ?? [];
  const from = headers.find((h) => h.name === "From")?.value ?? "";
  const subject = headers.find((h) => h.name === "Subject")?.value ?? "";

  return {
    id: data.id,
    threadId: data.threadId,
    from,
    subject,
    snippet: data.snippet ?? "",
    internalDate: data.internalDate,
  };
}
