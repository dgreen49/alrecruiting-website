# AL Recruiting website and secure management

Live website: https://alrecruiting.com

## How the management system works

The editor is at https://alrecruiting.com/admin.html.

- Owner signs in using GitHub OAuth with PKCE and CSRF protection.
- Server verifies the GitHub account ID matches the authorized owner.
- Encrypted, HTTP-only, 8-hour cookies store the session. The client never sees an OAuth access token.
- Only authenticated serverless endpoints can read/write recruiting content in GitHub.
- Prospect and article data are saved under data/prospects.json and data/news.json in this public GitHub repository with version checks.
- Public site reads the published files from GitHub's raw content endpoint. Updates may take a few minutes to propagate.
- The admin interface may be viewed without login, but the management API will not return or modify content without authentication.
- No unverified prospect information is preloaded, and public submissions remain directed to official social media accounts pending a separate moderated intake system.

## One-time setup: GitHub OAuth

1. Open https://github.com/settings/developers and choose OAuth Apps -> New OAuth App.
2. Application name: AL Recruiting Admin
3. Homepage URL: https://alrecruiting.com
4. Authorization callback URL: https://alrecruiting.com/api/callback
5. Register application, find Client ID and generate a Client Secret.
6. In Vercel, open AL Recruiting team -> alrecruiting-website -> Settings -> Environment Variables. Set **GITHUB_OAUTH_CLIENT_ID** and **GITHUB_OAUTH_CLIENT_SECRET** to the matching values for Production. Use an encrypted or sensitive variable for the secret.
7. Verify SESSION_SECRET (random 64-character hex encryption key) and GITHUB_ADMIN_ID (authorized GitHub numeric ID) already exist in Production; never publish their values in source or chat.
8. Redeploy the latest version of the Vercel production deployment, and sign in from /admin.html.

GitHub requests the public_repo scope. This app limits file operations to two data paths, but GitHub's OAuth permission may cover other public repositories the user has access to. Review that permission before authorizing. Never paste credentials into chat.

## Editing

A valid source URL is required for each prospect or recruiting news article. Save writes a Git commit to main. Changes are displayed publicly after GitHub content caching refreshes. If two editors change the same file, the second editor receives a version conflict instead of overwriting the first.

## Security notes

- Site visitors cannot call the management read/write API without an authenticated owner session.
- POST/PUT methods require same-origin checks. OAuth uses per-login state and PKCE.
- The API accepts JSON only and validates source URLs and record fields.
- All published recruiting data is public. Do not store minors' private contact details, home addresses, or sensitive personal data.
- Revoke compromised GitHub OAuth access and rotate Vercel session keys promptly.
- A separate database and moderation queue will be necessary for storing *private pending submissions* and for multiple editors with granular access.
- The Vercel project has not yet been linked to the GitHub repository; source code changes may need manual Vercel deployment. The editor's data changes publish via GitHub raw content and do not require redeploying the static site.
