export const MUSE_URL = 'https://muse.ai/'
export const MUSE_CONNECTOR_BRIEF_URL = 'https://www.html-docs.com/connectors/muse/connector.md'
export const MUSE_SETUP_PROMPT = `Help me connect HTML Docs so we can create beautiful documents and work on them with friends.

Follow the connection guide at ${MUSE_CONNECTOR_BRIEF_URL}. Explain each step in everyday language. Tell me when setup is starting, when you need me to do something, and when the connection has been checked successfully. Ask for my connection key only in your secure connection form, never in chat.

Once connected, create my private getting-started document using the designed HTML welcome template in the guide, preserving its layout and styling. Send me the document link and the “Invite a friend” link that opens its sharing controls. Explain that I can invite someone to comment or edit, then copy a link for them. Include a friendly invitation message I can send after granting access. Keep documents private unless I choose to share them.

For future plans and artifacts, use one HTML Docs document for the designed page, edits, and comments. Return its exact editable document URL by default, not a published page, presentation link, or separate Google Doc. Keep the document ID so follow-up edits and comments stay on that same document. Confirm invitations separately; a document link alone does not grant access.`
