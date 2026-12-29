import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const openAiKey = Deno.env.get("OPENAI_API_KEY");
  if (!openAiKey) return json({ error: "OPENAI_API_KEY is not configured for this Supabase project." }, 503);

  const authHeader = req.headers.get("Authorization") ?? "";
  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return json({ error: "Please sign in again." }, 401);

  const { data: role, error: roleError } = await userClient.rpc("get_my_role");
  if (roleError || role !== "admin") return json({ error: "Admin access required." }, 403);

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { body = {}; }

  // A repair request creates a GitHub branch and pull request only. It never merges or deploys.
  if (body.action === "propose_fix") {
    const githubToken = Deno.env.get("GITHUB_TOKEN");
    if (!githubToken) return json({ error: "GITHUB_TOKEN is not configured in Supabase secrets." }, 503);
    const path = String(body.path ?? "");
    const request = String(body.change_request ?? "").trim();
    const allowed = /^(index|style|login|post-task|pricing|browse-tasks|contact-customer|how-it-works|invitation-video-maker|reset-password)\.(html|css|js)$/i;
    if (!allowed.test(path) || path.includes("..")) return json({ error: "For safety, choose a supported top-level website HTML, CSS or JS file." }, 400);
    if (request.length < 15 || request.length > 2000) return json({ error: "Describe the requested change in 15–2,000 characters." }, 400);

    const api = "https://api.github.com";
    const headers = { "Authorization": `Bearer ${githubToken}`, "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" };
    const gh = async (url: string, init: RequestInit = {}) => {
      const res = await fetch(api + url, { ...init, headers: { ...headers, ...(init.headers ?? {}) } });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`GitHub API ${res.status}: ${JSON.stringify(data).slice(0, 350)}`);
      return data;
    };
    try {
      const repo = "/repos/Task-Window/Task-Window";
      const base = await gh(repo + "/git/ref/heads/main");
      const current = await gh(repo + "/contents/" + path + "?ref=main");
      if (!current.content || current.type !== "file") return json({ error: "Could not read the selected source file." }, 404);
      const oldContent = new TextDecoder().decode(Uint8Array.from(atob(String(current.content).replace(/\s/g, "")), c => c.charCodeAt(0)));
      const patchPrompt = `You are a conservative senior web engineer maintaining TaskWindow. Make only the requested change, preserve existing functionality and visual identity, and do not add dependencies or expose secrets. Return JSON with exactly one key: file_content, containing the complete updated UTF-8 file. If the request cannot be safely completed from this file alone, return the unchanged file and explain that in a second key named note.\n\nRequested change: ${request}\n\nCurrent file (${path}):\n${oldContent}`;
      const ai = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": `Bearer ${openAiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: "gpt-4.1-mini", temperature: 0.1, response_format: { type: "json_object" }, messages: [
          { role: "system", content: "Return a complete file as JSON. Never invent hidden project files or credentials." },
          { role: "user", content: patchPrompt }
        ] })
      });
      if (!ai.ok) return json({ error: "AI code generation failed." }, 502);
      const aiData = await ai.json();
      const generated = JSON.parse(aiData.choices?.[0]?.message?.content ?? "{}");
      const updated = String(generated.file_content ?? "");
      if (!updated || updated === oldContent) return json({ error: generated.note || "The agent did not produce a code change." }, 422);
      if (updated.length > 180000) return json({ error: "Generated file exceeds the safe size limit." }, 413);

      const branch = "ai/maintenance-" + crypto.randomUUID().slice(0, 8);
      await gh(repo + "/git/refs", { method: "POST", body: JSON.stringify({ ref: "refs/heads/" + branch, sha: base.object.sha }) });
      await gh(repo + "/contents/" + path, { method: "PUT", body: JSON.stringify({
        message: "AI maintenance proposal: " + request.slice(0, 65),
        content: btoa(String.fromCharCode(...new TextEncoder().encode(updated))),
        sha: current.sha,
        branch
      }) });
      const pr = await gh(repo + "/pulls", { method: "POST", body: JSON.stringify({
        title: "AI maintenance proposal: " + request.slice(0, 65),
        head: branch, base: "main", draft: true,
        body: "## AI-generated maintenance proposal\n\n**Requested change:** " + request + "\n\nThis draft was generated by the TaskWindow maintenance agent. Review the full diff and run tests before merging. It has not been deployed."\n      }) });
      return json({ ok: true, pull_request_url: pr.html_url, pull_request_number: pr.number, branch, file: path, note: generated.note ?? "Draft PR created. Review and test before merging." });
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Unable to create repair proposal." }, 502);
    }
  }

  let requestedUrl = "https://task-window.com/";
  if (body.url) requestedUrl = String(body.url);

  let parsed: URL;
  try { parsed = new URL(requestedUrl); } catch { return json({ error: "Invalid website URL." }, 400); }
  if (parsed.protocol !== "https:" || parsed.hostname !== "task-window.com") {
    return json({ error: "For safety, this agent only audits https://task-window.com." }, 400);
  }

  const started = Date.now();
  let response: Response;
  let html = "";
  try {
    response = await fetch(parsed.toString(), { headers: { "User-Agent": "TaskWindow-Maintenance-Agent/1.0" }, signal: AbortSignal.timeout(20000) });
    html = (await response.text()).slice(0, 45000);
  } catch (error) {
    return json({ error: "Website request failed: " + (error instanceof Error ? error.message : "unknown error") }, 502);
  }
  const responseMs = Date.now() - started;
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/\s+/g, " ").trim() ?? "Title not found";
  const description = html.match(/<meta\s+name=["']description["']\s+content=["']([^"']*)/i)?.[1] ?? "";
  const links = (html.match(/<a\s/gi) ?? []).length;
  const images = (html.match(/<img\s/gi) ?? []).length;
  const hasViewport = /name=["']viewport["']/i.test(html);
  const hasH1 = /<h1[\s>]/i.test(html);
  const safeHtml = html.replace(/<script[\s\S]*?<\/script>/gi, "[script removed]").replace(/<style[\s\S]*?<\/style>/gi, "[style removed]").slice(0, 24000);

  const prompt = `You are the website maintenance analyst for TaskWindow, a service marketplace. Review this homepage snapshot and return actionable findings. Do not claim to have tested links, forms, checkout, database, or other pages; only inspect the supplied homepage HTML and metrics. Prioritize security, availability, accessibility, SEO, mobile UX, and performance. Return JSON with keys summary (string), findings (array of objects with severity = critical|high|medium|low, area, issue, recommendation). Keep findings concise and evidence-based.\n\nHTTP status: ${response.status}\nResponse time ms: ${responseMs}\nTitle: ${title}\nMeta description: ${description}\nLinks: ${links}; images: ${images}; viewport meta: ${hasViewport}; H1 present: ${hasH1}\n\nHTML snapshot:\n${safeHtml}`;

  const aiResponse = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Authorization": `Bearer ${openAiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "gpt-4.1-mini",
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "You are a careful website audit agent. Never invent test results." },
        { role: "user", content: prompt }
      ]
    })
  });
  if (!aiResponse.ok) return json({ error: "AI analysis failed.", details: (await aiResponse.text()).slice(0, 500) }, 502);
  const aiJson = await aiResponse.json();
  let analysis: { summary?: string; findings?: unknown[] };
  try { analysis = JSON.parse(aiJson.choices?.[0]?.message?.content ?? "{}"); }
  catch { return json({ error: "AI returned an unreadable audit." }, 502); }

  const adminClient = createClient(supabaseUrl, serviceKey);
  const { data: saved, error: saveError } = await adminClient.from("website_agent_audits").insert({
    status_code: response.status,
    response_ms: responseMs,
    page_title: title,
    findings: analysis.findings ?? [],
    summary: analysis.summary ?? "Audit completed.",
    model: "gpt-4.1-mini"
  }).select("id, created_at").single();

  return json({
    ok: true,
    audit_id: saved?.id ?? null,
    saved: !saveError,
    checked_url: parsed.toString(),
    status_code: response.status,
    response_ms: responseMs,
    page_title: title,
    summary: analysis.summary ?? "Audit completed.",
    findings: analysis.findings ?? [],
    note: "This first version audits the homepage only. It does not edit files or deploy changes."
  });
});
