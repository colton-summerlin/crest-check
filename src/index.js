import ResolverImport from "@forge/resolver";
import api, { route } from "@forge/api";
// Forge bundles the CJS resolver so the default import can be the module namespace; unwrap it.
const Resolver = typeof ResolverImport === "function" ? ResolverImport : ResolverImport.default;

const PROP = "crest-check";
const resolver = new Resolver();

async function readProp(issueKey) {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/properties/${PROP}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Jira returned ${res.status} reading Crest Check results`);
  return (await res.json()).value;
}

async function writeProp(issueKey, value) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/properties/${PROP}`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value),
  });
  if (!res.ok) throw new Error(`Jira returned ${res.status} saving Crest Check results`);
}

resolver.define("load", async ({ context }) => readProp(context.extension.issue.key));

// Save measured preflight results for one attachment. Sign-off is cleared whenever
// the measurements change, so an old approval never covers a new file.
resolver.define("savePreflight", async ({ payload, context }) => {
  const key = context.extension.issue.key;
  const cur = (await readProp(key)) || { files: {} };
  cur.files[payload.attachmentId] = { name: payload.name, result: payload.result, measuredAt: new Date().toISOString(), signoff: null };
  await writeProp(key, cur);
  return cur;
});

resolver.define("signOff", async ({ payload, context }) => {
  const key = context.extension.issue.key;
  const cur = await readProp(key);
  const f = cur?.files?.[payload.attachmentId];
  if (!f) throw new Error("Run the preflight before signing off.");
  f.signoff = { accountId: context.accountId, views: payload.views, concern: payload.concern || "", at: new Date().toISOString() };
  await writeProp(key, cur);
  const verdict = payload.concern ? `Concern raised: ${payload.concern}` : "No unintended symbol seen in any view.";
  const text = `Crest Check: ${f.name} passed ${f.result.passed}/${f.result.total} measured checks. Symbol check: ${verdict}`;
  // The sign-off is already saved. A comment failure must not undo it, so report it
  // back to the panel with commentPosted instead of throwing.
  let commentPosted = false, commentError = "";
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/issue/${key}/comment`, {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ body: { type: "doc", version: 1, content: [{ type: "paragraph", content: [{ type: "text", text }] }] } }),
    });
    commentPosted = res.ok;
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      commentError = `Jira returned ${res.status}`;
      console.error(`Crest Check: sign-off comment on ${key} failed: ${res.status} ${body.slice(0, 500)}`);
    }
  } catch (e) {
    commentError = e && e.message ? e.message : String(e);
    console.error(`Crest Check: sign-off comment on ${key} failed: ${commentError}`);
  }
  return { ...cur, commentPosted, commentError };
});

export const handler = resolver.getDefinitions();

// Rovo action: plain facts for the agent to report.
export async function getResults(payload) {
  const issueKey = payload?.issueKey || payload?.context?.jira?.issueKey;
  if (!issueKey) return { error: "Tell me which issue to check, for example BRAND-12." };
  const v = await readProp(issueKey);
  if (!v || !Object.keys(v.files || {}).length) return { issueKey, message: "No Crest Check results on this issue yet. Open the Crest Check panel and run the preflight." };
  return {
    issueKey,
    files: Object.values(v.files).map((f) => ({
      name: f.name, measuredAt: f.measuredAt,
      passed: f.result.passed, total: f.result.total,
      failed: f.result.checks.filter((c) => !c.pass).map((c) => `${c.label}: ${c.detail}`),
      symbolCheck: f.signoff ? { signedOffAt: f.signoff.at, concern: f.signoff.concern || null } : "not signed off yet",
    })),
  };
}
