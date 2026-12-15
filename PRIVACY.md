# Privacy Notice

OSS Radar is an internal open-source program office tool. This notice describes the data it processes.

## Data processed

- Repository names and search queries you submit.
- Organization policy, risk tolerance, and shortlist notes you enter.
- Webhook delivery metadata: provider, trigger, status, HTTP status, matched count, actor, timestamp.
- Audit events for policy audits.
- Optional GitHub, GitLab, and Bitbucket tokens for API rate limits.

Shortlist decisions, tags, policy edits, and webhook routing rules are stored in your browser's localStorage. They are not sent to the server unless you dispatch a webhook or run a policy audit.

## Third-party processors

Depending on your actions, data may be sent to:

- GitHub, GitLab, Bitbucket, Codeberg: repository search and advisory lookup.
- OSV.dev: vulnerability lookup.
- Sovereign AI Gateway (self-hosted): policy audit prompts. No third-party AI SaaS is contacted.
- Sovereign Maps (optional, self-hosted): live hub search enrichment. The hub map also resolves fully offline without any network call.
- Slack or Microsoft Teams: webhook delivery.

Each provider has its own privacy terms. Do not send private repository names or confidential policy text to providers that your organization has not approved.

## Retention

- Webhook deliveries and audit events remain in PostgreSQL until an operator deletes them or a retention job removes them.
- Browser-local shortlist, tags, and policy data remain until you clear site data.

## Security

- HTTPS is required in production.
- Basic auth gates the application.
- PII is not intentionally stored, but policy text and repository names may be commercially sensitive.
- Tokens are held in memory for the session and are not written to localStorage.

## Contact

Use the internal PyCentric security channel for privacy requests, deletion, or incident reports.