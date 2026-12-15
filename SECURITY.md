# Security Policy

## Supported Versions

OSS Radar is developed as a single versioned stream. Security fixes are
applied to the latest release (0.1.0). Older releases are not actively
patched.

| Version | Supported |
| ------- | --------- |
| 0.1.0   | Yes       |

## Reporting a Vulnerability

Please disclose security vulnerabilities responsibly. Do not file public
GitHub issues for security concerns.

Contact: security@pycentric.local

Include the following in your report:

- A description of the vulnerability and affected component.
- Steps to reproduce, including environment and version.
- The potential impact and affected versions.
- Any mitigations or workarounds you have identified.

## Response Timeline

- Acknowledgment within 5 business days.
- Initial assessment within 10 business days.
- Fix development and disclosure coordination on an agreed timeline.

## Security Practices

- OSS Radar is licensed AGPL-3.0-only. Review the LICENSE file before
  redistributing or modifying the software.
- The application calls third-party APIs (GitHub, GitLab, Bitbucket,
  Codeberg, OSV.dev) and self-hosted Sovereign AI Gateway / Sovereign Maps
  endpoints. Handle API keys and secrets as sensitive configuration; never
  commit them to version control.
- Webhook destinations are validated to public HTTPS endpoints only
  (Slack hooks.slack.com/* and Microsoft Teams webhook.office.com/*
  family hosts). Local and private network addresses are blocked.
- Security advisories are fetched from live feeds with a curated
  baseline fallback when live feeds are unavailable.

## Disclosure Policy

We will credit reporters who wish to be credited in release notes and
will coordinate publication timelines before any public advisory is
issued.
