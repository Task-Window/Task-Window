# TaskWindow AI Website Maintenance Agent

## Features in this first release
- Admin-only homepage audit at `/admin/ai-agent.html`.
- Checks homepage HTTP availability, response time and basic metadata.
- Uses OpenAI to generate prioritized, evidence-based recommendations.
- Saves audit history to Supabase.
- Can prepare a one-file code repair as a **draft GitHub pull request** on a separate branch.
- Never merges a pull request or deploys a change automatically.

## Setup
1. Review and merge the GitHub pull request adding this agent.
2. Apply `supabase/migrations/202612290001_website_agent_audits.sql` to the existing TaskWindow Supabase project.
3. Deploy the Edge Function:
   `supabase functions deploy website-agent`
4. Set the OpenAI secret:
   `supabase secrets set OPENAI_API_KEY=YOUR_OPENAI_API_KEY`
5. Create a GitHub fine-grained personal access token scoped only to `Task-Window/Task-Window`, with **Contents: Read and write** and **Pull requests: Read and write**. Store it as:
   `supabase secrets set GITHUB_TOKEN=YOUR_GITHUB_TOKEN`
6. Keep JWT verification enabled for the Edge Function.
7. Sign in as an existing TaskWindow admin and open `/admin/ai-agent.html`.

Supabase provides `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Do not put any secret in browser JavaScript or commit it to GitHub.

## Repair workflow
1. Select one supported top-level HTML, CSS or JS file.
2. Describe one specific change.
3. The agent reads that file from `main`, asks the model for a complete updated file, creates a new `ai/maintenance-...` branch and opens a draft pull request.
4. Review the diff, run your normal tests and preview the change.
5. Merge only after you approve it. Your hosting provider can then deploy from the main branch according to its existing configuration.

The agent currently allows these files: `index.html`, `style.css`, `login.html`, `login.css`, `post-task.html`, `post-task.css`, `pricing.js`, `browse-tasks.html`, `contact-customer.html`, `how-it-works.html`, `invitation-video-maker.html`, and `reset-password.html`.

## Scope and limitations
- The audit currently checks the homepage only. It does not claim to test every link, form, checkout, or database workflow.
- Repair proposals are limited to one allowlisted top-level file per request.
- The model-generated code is untrusted until reviewed and tested.
- No automatic merge, production deployment, database writes, customer data changes, or pricing changes.
