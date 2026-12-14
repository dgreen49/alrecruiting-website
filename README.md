# AL Recruiting

Public Alabama football recruiting website for **ALRecruiting.com**.

## Content management (restricted to GitHub repository collaborators)

Verified recruiting information is stored in:
- data/prospects.json
- data/news.json

Only the GitHub repository owner or approved collaborators can change these files. The public website has no unsecured admin console.

Prospect entry example (do not publish unverified/example details):
```json
{
  "name": "Player Name",
  "school": "High School",
  "year": 2028,
  "position": "QB",
  "offers": ["College A", "College B"],
  "commitment": "",
  "source": "https://example.com/public-recruiting-announcement"
}
```

News entry example:
```json
{
  "title": "Verified recruiting news headline",
  "date": "2026-12-14",
  "summary": "Short summary based on a publicly available source.",
  "url": "https://example.com/source"
}
```

JSON files must contain arrays of objects. No sample athletes are published as real athletes. Entries should be verified using public sources before publishing, and avoid private student contact information.

## Deployments

The Vercel project is "alrecruiting-website" in the "AL Recruiting" team. As of initial setup, Vercel has **not** been linked to the GitHub repository for automatic redeployment. Changes in GitHub will not automatically reach production until Git integration is configured. Deploy the updated index.html and data files together in the meantime.

Social links are outbound links, not an automated or scraped social feed. Submissions are handled on the official social accounts until a secure database and moderation flow are provisioned.
