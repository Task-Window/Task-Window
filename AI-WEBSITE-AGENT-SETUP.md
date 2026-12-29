# TaskWindow AI Website Maintenance Agent

## First version
This branch adds an approval-first homepage audit:
- Checks the public homepage HTTP response and response time.
- Extracts basic metadata and a small HTML snapshot.
- Uses OpenAI to produce evidence-based prioritized recommendations.
- Saves audit history to Supabase.
- Adds an admin-only page at `/admin/ai-agent.html`.
- Does not modify website files, customer data, pricing, or deployments.

## Setup
1. Apply `supabase/migrations/202612290001_website_agent_audits.sql` to the existing TaskWindow Supabase project.
2. Deploy the Edge Function:
   `supabase functions deploy website-agent`
3. Set the Edge Function secret:
   `supabase secrets set OPENAI_API_KEY=YOUR_OPENAI_API_KEY`
   Supabase provides SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY to Edge Functions.
4. Confirm the Edge Function requires JWT verification.
5. Sign in as an existing TaskWindow admin and open `/admin/ai-agent.html`.

## Safety and limitations
- This is a first-stage audit agent, not a self-modifying agent.
- It audits only the homepage. It does not claim to test links, forms, checkout, or database workflows.
- It does not automatically fix code or deploy changes. Future code changes should be prepared as GitHub pull requests and require explicit approval.
- Keep OPENAI_API_KEY and SUPABASE_SERVICE_ROLE_KEY in Supabase secrets only; never put them in browser code or Git.
