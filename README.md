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


## Public prospect submissions (moderated queue)

Submission form: https://alrecruiting.com/#submit
Private review queue: https://alrecruiting.com/admin.html → Pending submissions

- Incoming submissions are written as **private** JSON blobs to the Vercel Blob store attached to the AL Recruiting team.
- Required fields: player name, school, class, position and a public HTTPS verification link. Optional: offers, commitment and public-context notes.
- No email addresses, home addresses, phone numbers or personal contact details are requested.
- The submission form uses a timestamped HMAC challenge, an invisible honeypot and a server-side per-IP 10-minute rate marker.
- For stronger automated bot protection, configure Cloudflare Turnstile credentials in the Vercel production environment: TURNSTILE_SITE_KEY (public site key) and TURNSTILE_SECRET_KEY (sensitive secret). Both are required together. The backend validates every Turnstile response when those variables exist. After adding variables, redeploy.
- **This baseline challenge and rate marker are not a substitute for a production CAPTCHA/WAF**, and the quota implementation uses Blob records that require periodic cleanup or a retention policy.
- Only authenticated AL Recruiting administrators can list, approve or reject pending blobs. The GitHub OAuth account ID restriction remains in effect.
- Approval requires the admin to verify the submitted public source. Approval copies only the public recruiting fields to data/prospects.json through GitHub's API and then removes the pending private blob. Notes are never published.
- Rejection deletes the private pending blob without publishing.
- The queue displays up to 500 items at a time and signals when there are more. Avoid receiving sensitive data; users may still type it into optional fields.
- Data changes from the admin update GitHub immediately, while public browsing of raw.githubusercontent.com may be delayed by CDN caches.

## Photos and recruiting measurements (December 2026)

The public submission form now accepts optional height, weight (lbs), HTTPS highlights link and a JPEG, PNG or WebP player photo. The browser resizes uploaded photos and exports as JPEG before sending the picture, removing camera EXIF metadata. Photos over 1.2 MB after resizing are rejected.

**Photo permission:** When someone provides a photo they must explicitly confirm that they own the copyright or have the owner's permission to authorize AL Recruiting to display it. An attestation is not independent verification: administrators should confirm permission and remove disputed photos promptly. Photo upload is optional; player information can still be submitted without an image.

Photo handling: pictures from public submissions are stored in the **private Vercel Blob store** and can be previewed only by an authenticated administrator at `/api/pending-photo`. A photo is made public via the GitHub media directory only when the admin clicks Approve; rejected photos are deleted. Admin-edit uploads require the same rights confirmation but are published to GitHub immediately. Submitted photo files are not made public automatically.

The player profile page renders approved photos, height, weight, highlight links, and photo-based Open Graph previews for social sharing. The admin editor preserves all these fields when saving older player records. The first two original players retain their current profiles until updated with new details.

For legal/takedown requests, send a message through AL Recruiting's public Facebook or X accounts; promptly review any reported copyright ownership concerns.

## Editing pending submissions before approval

The authenticated admin dashboard's **Pending submissions** queue includes **Edit submission** on every pending card. The editor allows corrections to name, school, graduation year, position, college offers, college commitment, verification URL, measurements, highlight URL, and private notes. Click **Save corrections** to update the private submission in Vercel Blob; this **does not** publish or approve it. Use **Approve & publish** separately after checking the corrected details.

Only authenticated GitHub administrators can edit. On save the server validates all editable fields, checks that the submission has not changed since it was loaded, and retains its original ID, submission time, submitted private photo and photo rights attestation. Photo rights cannot be changed via the editing form. A submission remains available for editing until approved or rejected.
