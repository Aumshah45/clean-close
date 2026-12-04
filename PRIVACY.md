# Clean Close privacy policy

_Last updated: 5 December 2026_

Clean Close is a Forge app for Atlassian Jira and Confluence, built by Aum Shah as an independent developer. This policy explains what data the app handles and where it goes.

## Summary

Clean Close runs entirely on Atlassian Forge and is eligible for Atlassian's *Runs on Atlassian* program. It makes **no calls to services outside Atlassian**, has **no servers of its own** and uses **no third-party analytics or AI**. The developer does not receive a copy of your data, apart from app logs as described below.

## What the app reads

When you use it, Clean Close reads data from your Atlassian site through Atlassian's APIs:

- **Jira work items:** incidents, bugs, finance close tasks and engineering work, including their summaries, types, statuses, labels, dates and Atlassian account IDs.
- **Teamwork Graph:** pull requests, reviewers, builds and deployments linked to those work items.
- **Confluence spaces:** their names and IDs, so you can choose where to publish evidence packs.

Clean Close never reads ledger or accounting amounts.

## What the app stores, and where

Clean Close stores its records in **Forge SQL**, which Atlassian hosts for your site:

- the financial-systems map;
- close calendar settings;
- findings;
- impact answers;
- evaluated changes;
- controller sign-offs;
- evidence pack snapshots;
- an audit trail.

Some of these records include **Atlassian account IDs**, for example who signed off a change, who answered an impact question, or who generated an evidence pack. Names and email addresses are not stored. They are shown in the app by Atlassian at display time.

This data stays inside Atlassian's infrastructure, in the data residency location of your site, and is subject to [Atlassian's privacy policy](https://www.atlassian.com/legal/privacy-policy).

## What the app writes to your site

- comments on incidents and bugs that affect the close (the impact questions);
- Confluence pages, only when a user generates an evidence pack, created as that user;
- for the optional demo only: two Jira projects, work items labelled `clean-close-demo`, one incident, and sample development data labelled "(sample)".

## App logs

Forge keeps the app's logs, such as error messages and diagnostics. These can include work item keys and error details. If your site shares log access, the developer can read these logs in Atlassian's developer console, only to troubleshoot problems. A site admin can turn log sharing off, or view and download the logs, at admin.atlassian.com.

## Retention and deletion

- **Clear Clean Close data:** a Jira admin can delete all of Clean Close's stored records at any time from **Jira settings → Apps → Clean Close setup**.
- **Uninstalling:** Atlassian deletes the app's Forge SQL data.
- **What isn't deleted:** Jira work items, comments and Confluence pages the app created belong to your site. Clean Close doesn't delete them.

## Contact

Questions or requests: [open an issue on GitHub](https://github.com/Aumshah45/clean-close/issues).
