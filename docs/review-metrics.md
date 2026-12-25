# Review funnel counters

Filter application logs for `"metric":"review"` and group by `event` in the same time window. These are aggregate activity counts. They cannot reconstruct a person's journey or establish that a revision addressed a specific comment. No account, document, URL, token, comment, or payment details are included in the event payload. Existing page views and their retention are separate.

| Event | Trigger |
| --- | --- |
| `document_created` | Successful web HTML/Markdown import, blank doc, direct API create or MCP create. Excludes background site and course generation. |
| `document_shared` | The sharing manager switches a private document to unlisted or public. Copying an existing link and implicit anonymous sharing do not count. |
| `document_viewed` | A non-owner, non-admin request passes the public or unlisted viewer gate on `/s` or `/d`. Skips marked prefetches and server action refreshes. Bots and reloads can count. |
| `document_commented` | A comment or reply was inserted by the web action or agent API. |
| `document_revised` | A region API update, full replacement or explicit web region flush succeeded. Includes automated replacements. Excludes continuous typing and structured editor updates. |
| `second_document` | The new document is second in the owner's current documents ordered by creation time and ID. A bounded post-response read checks this for signed-in creates only. Deletes, concurrent writes and timeouts can affect this estimate. |
| `paid` | A verified Stripe subscription invoice paid a positive amount. Includes renewals and possible webhook retries. |

Check the creation and second-document events with two drafts in a fresh local account. Enable a review link, load it in a separate signed-out browser, add a comment, and update one region via the API. Use Stripe test mode for invoice checks. These counters are unsuitable for billing reconciliation.
