import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))
const pagesDir = path.join(root, 'pages')

const sources = [
  { id: 'S01', title: 'NCI — Follow-Up Medical Care', url: 'https://www.cancer.gov/about-cancer/coping/survivorship/follow-up-care', authority: 'National Cancer Institute', use: 'Cancer treatment summaries, follow-up plans, and coordination burden.' },
  { id: 'S02', title: 'CMS — Hospital Discharge Planning Guidance', url: 'https://www.cms.gov/files/document/r235soma.pdf', authority: 'Centers for Medicare & Medicaid Services', use: 'Patient and caregiver participation in safe discharge planning.' },
  { id: 'S03', title: 'IDEA — Parent Participation and Records', url: 'https://sites.ed.gov/idea/regs/b/e/300.501', authority: 'U.S. Department of Education', use: 'Parent participation and access to education records.' },
  { id: 'S04', title: 'VA — Evidence Needed for Disability Claims', url: 'https://www.benefits.va.gov/compensation/evidence.asp', authority: 'U.S. Department of Veterans Affairs', use: 'Medical, service, and lay evidence in disability claims.' },
  { id: 'S05', title: 'IRS — Responsibilities of an Estate Administrator', url: 'https://www.irs.gov/individuals/responsibilities-of-an-estate-administrator', authority: 'Internal Revenue Service', use: 'Executor duties, asset accounting, creditors, and tax filings.' },
  { id: 'S06', title: 'NIST CSF 2.0 Small Business Quick-Start Guide', url: 'https://www.nist.gov/publications/nist-cybersecurity-framework-20-small-business-quick-start-guide', authority: 'National Institute of Standards and Technology', use: 'Small-business cybersecurity risk-management structure.' },
  { id: 'S07', title: 'OSHA — Safety and Health Programs', url: 'https://www.osha.gov/safety-management', authority: 'Occupational Safety and Health Administration', use: 'Written safety programs, hazard controls, training, and continual improvement.' },
  { id: 'S08', title: 'FAR 15.305 — Proposal Evaluation', url: 'https://www.acquisition.gov/far/15.305', authority: 'Acquisition.gov', use: 'Evaluation factors, technical approach, past performance, and documented proposal assessment.' },
  { id: 'S09', title: 'Grants.gov — Grant Reporting', url: 'https://www.grants.gov/learn-grants/grant-reporting.html', authority: 'Grants.gov', use: 'Financial, compliance, and performance reporting throughout a grant.' },
  { id: 'S10', title: 'FDA M11 — Clinical Electronic Structured Harmonised Protocol', url: 'https://www.fda.gov/regulatory-information/search-fda-guidance-documents/m11-clinical-electronic-structured-harmonised-protocol', authority: 'U.S. Food and Drug Administration', use: 'Structured clinical protocol content and exchange.' },
  { id: 'S11', title: 'FEMA — Individual Assistance Program and Policy Guide', url: 'https://www.fema.gov/sites/default/files/documents/fema_iappg-1.1.pdf', authority: 'Federal Emergency Management Agency', use: 'Damage documentation, estimates, receipts, and insurance records.' },
  { id: 'S12', title: 'USCIS — Documentation and Evidence for Principal Applicants', url: 'https://www.uscis.gov/node/93275', authority: 'U.S. Citizenship and Immigration Services', use: 'Evidence sufficiency, credibility, and applicant burden.' },
  { id: 'S13', title: 'Federal Rule of Civil Procedure 26', url: 'https://www.uscourts.gov/sites/default/files/rule7026_0.pdf', authority: 'United States Courts', use: 'Disclosures, documents, damages evidence, and expert reports.' },
  { id: 'S14', title: 'U.S. Courts — Civil Cases', url: 'https://www.uscourts.gov/about-federal-courts/types-cases/civil-cases', authority: 'United States Courts', use: 'Discovery, documents, witnesses, motions, and settlement.' },
  { id: 'S15', title: 'ABA — First Ethics Guidance on Lawyers’ Use of AI', url: 'https://www.americanbar.org/news/abanews/aba-news-archives/2024/07/aba-issues-first-ethics-guidance-ai-tools/', authority: 'American Bar Association', use: 'Competence, confidentiality, communication, and fee obligations for lawyers using generative AI.' },
  { id: 'S16', title: 'Undivided — IEP Assistant', url: 'https://undivided.io/resources/undivideds-new-iep-assistant-common-parent-questions-3609', authority: 'Undivided', use: 'Competitive signal for parent-side IEP review and meeting preparation.' },
  { id: 'S17', title: 'FORGE — AI Travel Tools for Advisors', url: 'https://forgetravel.co/', authority: 'FORGE', use: 'Competitive signal for travel-advisor itinerary generation and client portals.' },
  { id: 'S18', title: 'Clinion eProtocol', url: 'https://www.clinion.com/protocol-automation/', authority: 'Clinion', use: 'Competitive signal for AI-assisted structured protocol authoring.' },
  { id: 'S19', title: 'Marketing Skills Collection', url: 'https://github.com/alirezarezvani/claude-skills/tree/main/marketing-skill', authority: 'Alireza Rezvani / GitHub', use: 'Positioning, landing-page, CRO, acquisition, and measurement frameworks.' },
]

const verticals = [
  {
    slug: 'property-loss-claims', category: 'Property & field', priority: 1, score: 94,
    brand: 'LossScope', name: 'Property-loss claim workspace',
    buyer: 'Restoration contractors, public adjusters, roofers, and mitigation firms',
    headline: 'Turn a disputed claim into one clear, evidence-backed scope.',
    subhead: 'Bring estimates, photos, insurer letters, and supplements into a client-ready page where every disputed line has context, evidence, and a decision.',
    pain: 'The actual claim is fragmented across estimating software, photo folders, email, and PDFs. Homeowners cannot tell what changed, while teams repeatedly explain the same disputed items.',
    promise: 'A living claim narrative that makes the scope understandable without replacing the estimating system.',
    artifact: 'Claim scope, damage map, estimate comparison, evidence index, supplement log, invoices, and homeowner update.',
    inputs: ['Estimate exports', 'Photos and inspection notes', 'Carrier correspondence'],
    outputs: ['Client-readable scope', 'Disputed-line evidence map', 'Versioned supplement history'],
    features: ['Evidence anchored to each scope item', 'Comments among contractor and homeowner', 'Same-link revisions after carrier response'],
    pricing: '$99 per claim or $599 per office/month', channel: 'Direct sales to restoration firms; public-adjuster and roofing associations; estimator consultants',
    lead: 'Free “carrier estimate vs. contractor estimate” comparison page for one real claim',
    campaign: 'Recruit 10 firms with an active supplement. Build the first artifact concierge-style within 24 hours and ask them to forward the link to the homeowner.',
    content: ['Why supplements stall even when the estimate is correct', 'Before/after: the 80-page claim file becomes one review page', 'A homeowner-safe guide to reading a repair scope'],
    metric: 'Claims shared externally that receive a comment or scope decision within seven days',
    risk: 'Do not claim estimating accuracy or insurance representation; preserve source attribution and professional review.',
    sources: ['S11'], hue: '#b74627', ink: '#29170f', paper: '#f5eadb', accent: '#f1b84b',
    metaphor: 'A forensic evidence wall', layout: 'blueprint', proof: 'Pilot with an active supplement, not a demo estimate.',
    keywords: ['insurance supplement software', 'property damage claim documentation', 'restoration estimate client portal'],
  },
  {
    slug: 'inspection-repair-plan', category: 'Property & field', priority: 6, score: 88,
    brand: 'InspectMap', name: 'Inspection-to-repair plan',
    buyer: 'Home inspectors, buyer agents, and inspection franchises',
    headline: 'The inspection report should become the repair plan.',
    subhead: 'Convert a dense inspection PDF into a prioritized, collaborative plan buyers can price, negotiate, and keep after closing.',
    pain: 'Inspection reports document findings but rarely help a buyer decide what is urgent, what to negotiate, or how to manage repairs after closing.',
    promise: 'A premium post-inspection experience that turns findings into action.',
    artifact: 'Severity map, room-by-room findings, repair shortlist, bid tracker, negotiation status, and first-year maintenance plan.',
    inputs: ['Inspection PDF', 'Inspector photos', 'Buyer priorities'],
    outputs: ['Priority repair map', 'Negotiation shortlist', 'Owner maintenance handoff'],
    features: ['Severity and responsibility views', 'Buyer-agent comments', 'Printable negotiation appendix'],
    pricing: '$29 per report or $249 per inspector/month', channel: 'Inspector franchises, real-estate teams, continuing-education webinars',
    lead: 'Convert one existing inspection report into a branded repair map',
    campaign: 'Partner with five buyer agents who want a differentiated closing experience and let their preferred inspectors sponsor the artifact.',
    content: ['The 15 findings buyers actually need to prioritize', 'What gets lost between inspection and negotiation', 'How agents can hand buyers a first-year home plan'],
    metric: 'Percentage of converted reports opened by both buyer and agent',
    risk: 'Keep severity labels configurable and inspector-approved; do not introduce diagnoses absent from the source.',
    sources: [], hue: '#2d6a62', ink: '#17322e', paper: '#eaf3ed', accent: '#d99035',
    metaphor: 'A house cutaway with repair pins', layout: 'field', proof: 'Measure whether agents forward it during a live negotiation.',
    keywords: ['interactive home inspection report', 'inspection repair list', 'buyer repair negotiation tool'],
  },
  {
    slug: 'hoa-capital-plan', category: 'Property & field', priority: 13, score: 78,
    brand: 'ReserveRoom', name: 'HOA capital-plan boardroom',
    buyer: 'Reserve-study firms, community managers, and HOA boards',
    headline: 'Turn the reserve study into the board’s living capital plan.',
    subhead: 'Give every major component a plain-language explanation, funding context, project history, bids, and a place for board decisions.',
    pain: 'A static reserve-study PDF is consulted during crises but does not accumulate project decisions, updated bids, or board explanations.',
    promise: 'A durable capital narrative that connects the study to real projects.',
    artifact: 'Component schedule, funding scenarios, project pages, bid comparisons, photos, decisions, and owner communications.',
    inputs: ['Reserve-study PDF', 'Board minutes', 'Vendor bids'],
    outputs: ['Interactive capital timeline', 'Project decision pages', 'Resident-facing summaries'],
    features: ['30-year visual plan', 'Board comment threads', 'Version history for assumptions'],
    pricing: '$750 setup plus $199/property/month', channel: 'Reserve-study consultants and community-management firms as resellers',
    lead: 'Modernize one completed reserve study as a sales demo for the consultant',
    campaign: 'Target reserve-study firms first; position the page as their premium delivery layer rather than board software.',
    content: ['Why a reserve study stops being useful the day it is delivered', 'A board-friendly guide to funding assumptions', 'From PDF schedule to accountable project history'],
    metric: 'Consultant clients that keep the artifact active six months after delivery',
    risk: 'Financial scenarios must preserve original assumptions and dates; avoid representing projections as guarantees.',
    sources: [], hue: '#344e73', ink: '#172236', paper: '#edf0f4', accent: '#d2a95c',
    metaphor: 'A long-range harbor chart', layout: 'editorial', proof: 'Sell to the study provider with one real board presentation.',
    keywords: ['interactive reserve study', 'HOA capital planning portal', 'reserve study board presentation'],
  },
  {
    slug: 'construction-closeout', category: 'Property & field', priority: 5, score: 90,
    brand: 'HomeHandbook', name: 'Construction closeout and owner manual',
    buyer: 'Custom builders, remodelers, architects, and owner’s representatives',
    headline: 'Hand over the home—not a folder full of warranties.',
    subhead: 'One beautiful, permanent owner manual for finishes, systems, subcontractors, warranties, maintenance, and every approved change.',
    pain: 'Premium projects end with a low-quality handoff: scattered manuals, email attachments, paint codes, and warranty documents.',
    promise: 'A closeout experience worthy of the project and useful for years.',
    artifact: 'Room index, finish schedule, systems guide, warranty register, vendor directory, seasonal maintenance, and project record.',
    inputs: ['Closeout binder', 'Finish schedules', 'Manuals and warranties'],
    outputs: ['Branded owner site', 'Maintenance calendar', 'Searchable warranty register'],
    features: ['Room-by-room navigation', 'Builder-approved updates', 'Printable home record'],
    pricing: '$350–$1,500 per project', channel: 'Custom builders, design-build firms, architects, and luxury-home consultants',
    lead: 'Build a sample owner handbook from one recently completed project',
    campaign: 'Offer a white-glove “closeout in 72 hours” pilot to ten builders whose websites emphasize customer experience.',
    content: ['Why the final handoff is part of the build quality', 'The warranty question every builder answers repeatedly', 'A digital owner manual buyers will not lose'],
    metric: 'Builders purchasing the artifact on a second project',
    risk: 'Do not imply warranty coverage beyond the uploaded source documents.',
    sources: [], hue: '#77523b', ink: '#2f2219', paper: '#f4eee5', accent: '#a7b56d',
    metaphor: 'An architect’s material library', layout: 'dossier', proof: 'Use the builder’s actual finish schedule in the pilot.',
    keywords: ['digital homeowner manual', 'construction closeout software', 'builder warranty handoff'],
  },
  {
    slug: 'oncology-caregiver-plan', category: 'Care & family', priority: 19, score: 72,
    brand: 'ChemoCompass', name: 'Oncology caregiver plan',
    buyer: 'Oncology-navigation practices, patient-support organizations, and families',
    headline: 'One shared plan for the days when nobody can hold it all in their head.',
    subhead: 'Organize the treatment schedule, medications, questions, contacts, instructions, and family roles without pretending to replace the oncology team.',
    pain: 'Treatment information arrives across portals, printouts, calls, and memory while caregivers coordinate appointments, symptoms, transportation, and questions.',
    promise: 'A calm, clinician-reviewed coordination artifact for the patient and family.',
    artifact: 'Treatment summary, calendar, medication record, care-team directory, questions, symptom notes, and caregiver assignments.',
    inputs: ['Clinician-provided plan', 'Visit summaries', 'Family logistics'],
    outputs: ['Shared treatment compass', 'Visit question briefs', 'Caregiver responsibility view'],
    features: ['Source-linked instructions', 'Family comments', 'Printable appointment brief'],
    pricing: 'B2B2C licensing or $20 per family/month', channel: 'Navigation practices, oncology social workers, support organizations',
    lead: 'A local-only or de-identified caregiver-plan prototype reviewed by one oncology navigator',
    campaign: 'Start with navigators rather than hospital procurement. Validate whether they would prescribe the artifact as a coordination aid.',
    content: ['What belongs in a family treatment binder', 'How to prepare questions without replacing medical advice', 'Keeping every caregiver on the same page'],
    metric: 'Plans updated after at least three care events and shared with a second caregiver',
    risk: 'High sensitivity. Requires strong access controls, appropriate agreements, auditability, and explicit clinician review before handling PHI.',
    sources: ['S01'], hue: '#6f3f78', ink: '#2b1931', paper: '#f4edf4', accent: '#db9a64',
    metaphor: 'A calm navigation chart', layout: 'editorial', proof: 'Navigator approval and repeated family use—not consumer signups.',
    keywords: ['cancer caregiver planner', 'chemotherapy treatment organizer', 'oncology care coordination tool'],
  },
  {
    slug: 'discharge-recovery-plan', category: 'Care & family', priority: 18, score: 74,
    brand: 'RecoveryRelay', name: 'Post-discharge recovery plan',
    buyer: 'Care-transition teams, home-health agencies, and independent care managers',
    headline: 'Discharge instructions become a plan people can actually follow.',
    subhead: 'Translate the approved discharge packet into one role-based home plan for the patient, family, home-health team, and follow-up clinicians.',
    pain: 'A high-stakes transition is communicated through dense paperwork while responsibilities, transport, medications, equipment, and warning signs cross organizations.',
    promise: 'A patient-readable handoff that preserves the approved instructions and makes ownership visible.',
    artifact: 'Medication schedule, appointments, restrictions, equipment, red flags, contact tree, transport, and caregiver task map.',
    inputs: ['Discharge packet', 'Medication list', 'Care-manager interview'],
    outputs: ['Home recovery page', 'Role-based task list', 'Follow-up appointment brief'],
    features: ['Plain-language layers over source text', 'Caregiver assignments', 'Update history across the transition'],
    pricing: 'Per-discharge fee or care-management license', channel: 'Independent care managers and home-health operators before hospitals',
    lead: 'Transform a de-identified discharge packet and test comprehension with caregivers',
    campaign: 'Partner with three transition-of-care nurses for shadow pilots and measure questions prevented within 72 hours.',
    content: ['The gap between a discharge document and a discharge plan', 'Who owns each task after the patient gets home', 'Designing instructions for the exhausted reader'],
    metric: 'Care plans opened by the patient or caregiver within 24 hours and revisited within seven days',
    risk: 'Never infer clinical instructions; every action must remain traceable to an approved source or clinician.',
    sources: ['S02'], hue: '#176b70', ink: '#113538', paper: '#e8f3f1', accent: '#e3a34b',
    metaphor: 'A relay baton handoff', layout: 'field', proof: 'Comprehension and task completion in a supervised pilot.',
    keywords: ['patient discharge plan', 'care transition software', 'caregiver discharge instructions'],
  },
  {
    slug: 'iep-family-brief', category: 'Care & family', priority: 16, score: 77,
    brand: 'IEP Brief', name: 'IEP family briefing room',
    buyer: 'Special-education advocates, parent-information centers, and families',
    headline: 'Walk into the IEP meeting knowing what changed—and what to ask.',
    subhead: 'Organize evaluations, goals, progress, concerns, and proposed language into a parent-owned meeting brief.',
    pain: 'Parents receive long, technical, versioned records and must participate in consequential meetings without a clear view of changes or unresolved questions.',
    promise: 'A preparation and collaboration layer on the family side of the table.',
    artifact: 'Plain-language summary, goal comparison, evaluations timeline, progress evidence, parent concerns, meeting questions, and agreed follow-ups.',
    inputs: ['Current and prior IEPs', 'Evaluations', 'Parent and provider notes'],
    outputs: ['Change brief', 'Meeting agenda', 'Progress evidence timeline'],
    features: ['Old-vs-new goal comparison', 'Advocate comments', 'Family-owned action record'],
    pricing: '$99 per year or advocate practice plan', channel: 'Independent advocates, parent centers, disability organizations',
    lead: 'Free change map for one redacted IEP',
    campaign: 'Recruit advocates who prepare families manually; test whether a branded brief saves preparation time and improves meetings.',
    content: ['The five changes hidden in a revised IEP', 'How to prepare parent concerns as evidence', 'A meeting brief is not a legal conclusion'],
    metric: 'Briefs reviewed by both family and advocate before a scheduled meeting',
    risk: 'FERPA-sensitive data and jurisdictional variation require strict privacy and clear non-legal positioning.',
    sources: ['S03', 'S16'], hue: '#365d9b', ink: '#182947', paper: '#edf1f8', accent: '#ecad3f',
    metaphor: 'A meeting folder with transparent overlays', layout: 'dossier', proof: 'Advocate time saved and parent comprehension.',
    keywords: ['IEP review for parents', 'compare IEP documents', 'IEP meeting preparation tool'],
  },
  {
    slug: 'veterans-evidence-dossier', category: 'Care & family', priority: 21, score: 69,
    brand: 'ServiceProof', name: 'Veterans’ evidence dossier',
    buyer: 'Accredited representatives, VSOs, and veterans’ legal clinics',
    headline: 'Make the evidence trail visible before the claim is filed.',
    subhead: 'Build a reviewable chronology of service, diagnosis, treatment, lay evidence, decisions, and missing records for an accredited professional to verify.',
    pain: 'Relevant evidence spans decades, facilities, service records, personal statements, and decision letters.',
    promise: 'An evidence organization layer that helps accredited professionals review a case—not an automated benefits decision.',
    artifact: 'Service chronology, condition-by-condition evidence map, records index, missing evidence, lay-statement workspace, and decision history.',
    inputs: ['Service records', 'Medical records', 'Decision letters and statements'],
    outputs: ['Evidence chronology', 'Missing-record checklist', 'Professional review packet'],
    features: ['Evidence-to-issue mapping', 'Accredited reviewer comments', 'Versioned case narrative'],
    pricing: 'Organizational license or per-case fee', channel: 'VSOs, accredited agents, law-school clinics',
    lead: 'A de-identified chronology for a closed case',
    campaign: 'Run discovery with accredited representatives; do not market directly to veterans until review and privacy safeguards exist.',
    content: ['What “new and relevant” evidence means operationally', 'Building a service-to-treatment chronology', 'Why a clean evidence index helps professional review'],
    metric: 'Cases where the representative accepts and uses the generated chronology',
    risk: 'Sensitive health and identity data; unauthorized representation and outcome claims must be avoided.',
    sources: ['S04'], hue: '#2f5447', ink: '#182d26', paper: '#edf2ec', accent: '#b49b57',
    metaphor: 'A service record ledger', layout: 'editorial', proof: 'Accredited-professional adoption, not model confidence.',
    keywords: ['VA claim evidence organizer', 'veterans disability case chronology', 'VSO case preparation software'],
  },
  {
    slug: 'executor-settlement-workspace', category: 'Legal practice', priority: 12, score: 80,
    brand: 'Executor Desk', name: 'Executor settlement workspace',
    buyer: 'Estate attorneys, professional fiduciaries, wealth advisers, and families',
    headline: 'Give the executor one place to see what remains—and why.',
    subhead: 'Translate the attorney’s process into a shared estate-administration workspace with assets, creditors, taxes, distributions, documents, and family updates.',
    pain: 'A non-professional executor coordinates legal, tax, financial, property, and family work over months while the authoritative record is split among advisers.',
    promise: 'A client-facing administration layer around professional advice.',
    artifact: 'Asset and debt inventory, deadline map, document register, valuation status, adviser requests, beneficiary updates, and distribution log.',
    inputs: ['Attorney checklist', 'Estate records', 'Accountant and adviser requests'],
    outputs: ['Executor roadmap', 'Professional request tracker', 'Beneficiary-safe updates'],
    features: ['Role-specific views', 'Document-linked tasks', 'Durable decision history'],
    pricing: '$250–$750 per estate or firm subscription', channel: 'Estate-planning and probate firms; fiduciary practices; wealth advisers',
    lead: 'Convert a firm’s executor checklist into a branded client workspace',
    campaign: 'Approach firms with high-touch probate practices and demonstrate fewer repetitive status emails.',
    content: ['The executor’s job is a workflow, not a checklist', 'What beneficiaries need to know—and what they do not', 'From attorney PDF to shared administration record'],
    metric: 'Reduction in repeated client status questions and second-case adoption by the firm',
    risk: 'Legal and tax conclusions remain with licensed professionals; permissions must separate executor, beneficiary, and adviser views.',
    sources: ['S05', 'S15'], hue: '#5d3e6f', ink: '#2b1e32', paper: '#f1ecf3', accent: '#c39b54',
    metaphor: 'A dignified estate ledger', layout: 'dossier', proof: 'One firm uses it on a real open estate.',
    keywords: ['executor portal', 'estate administration client workspace', 'probate case checklist software'],
  },
  {
    slug: 'msp-cyber-roadmap', category: 'Regulated B2B', priority: 2, score: 93,
    brand: 'ControlRoadmap', name: 'White-label cybersecurity remediation report',
    buyer: 'Managed service providers, virtual CISOs, and security consultants',
    headline: 'Stop delivering assessments that become obsolete PDFs.',
    subhead: 'Turn scanner output, interviews, policies, and evidence into a living client roadmap that explains risk, assigns owners, and shows progress every quarter.',
    pain: 'MSPs perform high-value assessment work but the client receives a static report and struggles to see progress or approve the next engagement.',
    promise: 'A white-label artifact that makes remediation visible and recurring.',
    artifact: 'Executive posture, control gaps, evidence, prioritized roadmap, owner actions, policy links, exceptions, and quarterly versions.',
    inputs: ['Assessment exports', 'Policies and evidence', 'Consultant findings'],
    outputs: ['Executive report', 'Control roadmap', 'Quarterly progress edition'],
    features: ['NIST-aligned narrative', 'Client comments and approvals', 'Evidence-linked recommendations'],
    pricing: '$299–$1,499 per MSP/month', channel: 'MSP communities, vCISO consultants, compliance distributors',
    lead: 'White-label one existing assessment at no charge',
    campaign: 'Recruit five MSPs and give each a prospect-facing sample they can use to win or expand an account.',
    content: ['Why the assessment PDF fails to sell remediation', 'Turn NIST outcomes into a client-readable roadmap', 'Quarterly evidence beats annual compliance theater'],
    metric: 'Client artifacts that produce an approved remediation action or follow-on service',
    risk: 'The report must distinguish observed evidence, consultant judgment, and framework mapping.',
    sources: ['S06'], hue: '#142a44', ink: '#0c1726', paper: '#e9eef3', accent: '#69d2bd',
    metaphor: 'A security operations control board', layout: 'terminal', proof: 'The MSP uses it in a paid client review.',
    keywords: ['white label cybersecurity report', 'vCISO client roadmap', 'NIST assessment report software'],
  },
  {
    slug: 'worksite-safety-playbook', category: 'Regulated B2B', priority: 8, score: 85,
    brand: 'SiteSafe', name: 'Worksite safety-plan studio',
    buyer: 'Safety consultants, specialty contractors, and multi-site operators',
    headline: 'Every worksite gets the plan it actually needs.',
    subhead: 'Convert company policies, job details, hazards, and training material into a site-specific safety playbook workers and supervisors can review together.',
    pain: 'Generic binders satisfy neither field comprehension nor the need to document site-specific hazards, roles, and changes.',
    promise: 'A living safety artifact built from approved company programs and site facts.',
    artifact: 'Site safety plan, job hazard analyses, emergency actions, toolbox talks, contacts, responsibilities, and revision log.',
    inputs: ['Corporate programs', 'Project scope', 'Site hazards and roles'],
    outputs: ['Site-specific plan', 'Worker brief', 'Supervisor revision record'],
    features: ['Role and literacy-aware views', 'Multilingual-ready content structure', 'Versioned hazard updates'],
    pricing: '$150 per site or consultant subscription', channel: 'Safety consultants, contractor associations, insurance risk advisers',
    lead: 'Convert one existing site plan into a mobile field edition',
    campaign: 'Sell through consultants who already author plans and need a premium delivery and update layer.',
    content: ['A written program is not the same as field understanding', 'What changes between the company manual and the site plan', 'How to keep toolbox talks connected to actual hazards'],
    metric: 'Sites with at least one supervisor update and repeated worker access',
    risk: 'Professional approval and jurisdiction-specific requirements are mandatory; never represent a generated plan as automatically compliant.',
    sources: ['S07'], hue: '#b44c20', ink: '#29180f', paper: '#f5ede5', accent: '#e9c74b',
    metaphor: 'An industrial permit board', layout: 'field', proof: 'Safety consultant signs off on a real site edition.',
    keywords: ['site specific safety plan software', 'JHA generator consultant', 'digital safety manual contractor'],
  },
  {
    slug: 'govcon-proposal-room', category: 'Regulated B2B', priority: 15, score: 76,
    brand: 'BidRoom', name: 'GovCon proposal review room',
    buyer: 'Small federal contractors, proposal consultants, and capture teams',
    headline: 'Every requirement, every answer, every reviewer—in one room.',
    subhead: 'Shred the solicitation into a traceable compliance map, draft against the evaluation factors, and run red-team review on the rendered proposal.',
    pain: 'Proposal teams reconcile instructions, evaluation factors, amendments, past performance, drafts, and reviewer feedback across Word, spreadsheets, and email.',
    promise: 'A review artifact above the drafting stack, optimized for traceability and controlled revision.',
    artifact: 'Requirement matrix, response outline, evidence library, section drafts, amendment diff, red-team comments, and final compliance check.',
    inputs: ['Solicitation and amendments', 'Past proposals', 'Capability evidence'],
    outputs: ['Compliance matrix', 'Reviewable proposal', 'Amendment impact brief'],
    features: ['Requirement-to-section traceability', 'Reviewer comment resolution', 'Versioned color-team editions'],
    pricing: '$500–$2,500 per bid or team plan', channel: 'Proposal consultants, APEX Accelerators, small GovCon communities',
    lead: 'Free Section L/M shred for one active opportunity',
    campaign: 'Partner with three proposal consultants rather than compete for end buyers; prove faster review and fewer missed requirements.',
    content: ['Why the compliance matrix should survive the first draft', 'The amendment diff proposal teams need', 'Red-team review on the artifact, not in email'],
    metric: 'Requirements resolved before final review and consultant repeat usage',
    risk: 'Crowded market and sensitive procurement data; differentiation must be review traceability, not generic AI writing.',
    sources: ['S08'], hue: '#304f80', ink: '#16243b', paper: '#edf0f6', accent: '#d1a341',
    metaphor: 'A capture-team war room', layout: 'blueprint', proof: 'A consultant brings a second live solicitation.',
    keywords: ['government RFP compliance matrix', 'GovCon proposal review software', 'Section L M requirements tool'],
  },
  {
    slug: 'grant-performance-workspace', category: 'Regulated B2B', priority: 7, score: 86,
    brand: 'GrantLedger', name: 'Grant performance workspace',
    buyer: 'Nonprofits, research administrators, and grant consultants',
    headline: 'Start the final report on the day the grant begins.',
    subhead: 'Turn the award package into a living record of requirements, evidence, outcomes, budget narrative, and funder-ready reporting.',
    pain: 'Program evidence and reporting obligations are rediscovered near deadlines while financial, compliance, and impact information live in separate systems.',
    promise: 'A reporting artifact that accumulates proof throughout the award.',
    artifact: 'Award requirements, milestone calendar, output and outcome evidence, budget narrative, subrecipient inputs, progress reports, and final impact edition.',
    inputs: ['Award package', 'Budget and milestones', 'Program evidence'],
    outputs: ['Reporting roadmap', 'Progress report editions', 'Funder-facing impact page'],
    features: ['Requirement-linked evidence', 'Subrecipient contribution workflow', 'Immutable reporting versions'],
    pricing: '$250–$1,000 per grant/year', channel: 'Grant consultants, nonprofit finance advisers, research offices',
    lead: 'Convert one award notice into a reporting roadmap',
    campaign: 'Recruit grant consultants during post-award onboarding and make the artifact part of their retained-service package.',
    content: ['The final report begins at award kickoff', 'Where program evidence disappears', 'A single narrative across finance, compliance, and impact'],
    metric: 'Awards with evidence added monthly and on-time report editions',
    risk: 'The artifact complements—not replaces—agency submission systems and financial controls.',
    sources: ['S09'], hue: '#356448', ink: '#193022', paper: '#edf3ed', accent: '#d69a45',
    metaphor: 'A field scientist’s evidence ledger', layout: 'editorial', proof: 'A consultant uses it across two reporting periods.',
    keywords: ['grant reporting software nonprofit', 'performance progress report workspace', 'grant evidence tracking'],
  },
  {
    slug: 'clinical-protocol-studio', category: 'Regulated B2B', priority: 25, score: 61,
    brand: 'ProtocolStudio', name: 'Clinical-protocol modernization studio',
    buyer: 'Small biotech sponsors, CROs, and medical-writing teams',
    headline: 'Modernize the protocol without losing control of the protocol.',
    subhead: 'Convert legacy Word documents into structured, reviewable protocol artifacts with section ownership, evidence, amendment diffs, and controlled proposals.',
    pain: 'Protocol authoring involves specialized structure, multiple reviewers, high-consequence amendments, and legacy document workflows.',
    promise: 'A human-controlled structured review layer compatible with modern protocol standards.',
    artifact: 'Structured protocol, section ownership, source references, reviewer comments, amendment impact, approvals, and patient-facing synopsis.',
    inputs: ['Legacy protocol', 'Study synopsis', 'Standards and evidence'],
    outputs: ['Structured protocol edition', 'Amendment diff', 'Reviewer resolution log'],
    features: ['Stable section identity', 'Conflict-aware agent proposals', 'Audit-ready export path'],
    pricing: 'Enterprise pilot and annual contract', channel: 'Medical-writing consultancies and small sponsors',
    lead: 'Modernize one historical protocol with no live subject data',
    campaign: 'Partner with a regulatory medical writer; sell controlled review and conversion, not autonomous protocol design.',
    content: ['What M11 changes about protocol structure', 'Why amendment review needs stable sections', 'Human-controlled AI for medical writing'],
    metric: 'Writer-approved sections and review-cycle time in a historical-document pilot',
    risk: 'High validation, security, audit, and regulatory burden; established competitors already target authoring.',
    sources: ['S10', 'S18'], hue: '#244f63', ink: '#132934', paper: '#eaf1f3', accent: '#db8d58',
    metaphor: 'A laboratory protocol bench', layout: 'terminal', proof: 'Medical-writer validation on a historical protocol.',
    keywords: ['structured clinical protocol authoring', 'M11 protocol software', 'protocol amendment review'],
  },
  {
    slug: 'franchise-playbook', category: 'Operations & services', priority: 4, score: 91,
    brand: 'OpsAtlas', name: 'Franchise playbook modernizer',
    buyer: 'Emerging franchisors, multi-location operators, and franchise consultants',
    headline: 'Your operating manual should run the system—not sit on a shelf.',
    subhead: 'Convert legacy binders, SOPs, checklists, and training decks into a role-based operating site with approved local variants and visible updates.',
    pain: 'The operating system is trapped in static PDFs, duplicated folders, and tribal knowledge while locations need current answers.',
    promise: 'A premium conversion service that becomes recurring operations infrastructure.',
    artifact: 'Role-based manual, process pages, opening and closing checklists, brand standards, training modules, location variants, and update log.',
    inputs: ['Operations manual', 'SOPs and checklists', 'Training decks'],
    outputs: ['Branded operations site', 'Role-based quick guides', 'Location-specific editions'],
    features: ['One source with controlled variants', 'Operator comments and suggestions', 'Visible revision history'],
    pricing: '$3,000–$15,000 setup plus per-location fee', channel: 'Franchise consultants, operations advisers, franchise-law and development partners',
    lead: 'Modernize one chapter of the operations manual',
    campaign: 'Sell a service-led conversion to emerging systems with 5–50 locations; use the transformed chapter as the sales artifact.',
    content: ['The hidden tax of a PDF operating manual', 'How to update 30 locations without version chaos', 'Turn operator questions into approved process improvements'],
    metric: 'Multi-location rollout and recurring monthly operator usage',
    risk: 'Permissions, document ownership, and controlled local variants must precede broader rollout.',
    sources: [], hue: '#7a4628', ink: '#321f14', paper: '#f6eee4', accent: '#8cac5a',
    metaphor: 'A cartographer’s operations atlas', layout: 'editorial', proof: 'A second location uses the same transformed chapter.',
    keywords: ['franchise operations manual software', 'digital SOP platform franchise', 'modernize operations manual'],
  },
  {
    slug: 'equipment-service-manual', category: 'Operations & services', priority: 11, score: 81,
    brand: 'ServiceManual Live', name: 'Equipment service-manual layer',
    buyer: 'Equipment manufacturers, distributors, and field-service networks',
    headline: 'The service manual learns—without becoming ungoverned.',
    subhead: 'Convert legacy manuals and approved field knowledge into a visual, versioned service artifact for installation, diagnosis, maintenance, and repair.',
    pain: 'Technicians search large PDFs, rely on unofficial notes, and repeatedly rediscover exceptions that never make it into the approved manual.',
    promise: 'A controlled bridge between authoritative documentation and field learning.',
    artifact: 'Model overview, safety, install steps, diagnostic paths, parts, service bulletins, approved field notes, and revision history.',
    inputs: ['Legacy manuals', 'Service bulletins', 'Approved technician feedback'],
    outputs: ['Mobile service guide', 'Diagnostic path pages', 'Versioned model editions'],
    features: ['Procedure-level comments', 'Approved field-note workflow', 'Printable service edition'],
    pricing: 'Per equipment family or technician seat', channel: 'Manufacturers, distributors, specialized service contractors',
    lead: 'Convert one difficult troubleshooting chapter',
    campaign: 'Find service managers with a known “manual nobody uses” and prove time-to-answer on five real technician questions.',
    content: ['Why field knowledge never reaches the manual', 'Designing a diagnostic path for mobile use', 'Controlled feedback from technicians'],
    metric: 'Time-to-answer on selected service questions and approved feedback incorporated',
    risk: 'Safety-critical procedures require engineering approval and strict edition control.',
    sources: [], hue: '#3f5360', ink: '#1d282f', paper: '#edf0f1', accent: '#e2a33b',
    metaphor: 'An engineer’s exploded-view bench', layout: 'blueprint', proof: 'Technicians solve real questions faster without deviating from approved content.',
    keywords: ['interactive service manual', 'field technician knowledge base', 'equipment manual conversion'],
  },
  {
    slug: 'customer-implementation-room', category: 'Operations & services', priority: 3, score: 92,
    brand: 'LaunchRoom', name: 'Customer implementation room',
    buyer: 'Vertical SaaS vendors, implementation consultancies, and systems integrators',
    headline: 'Turn the SOW into the shared plan your customer actually reads.',
    subhead: 'Generate a living implementation artifact from the sales call, scope, requirements, and meetings—then keep decisions, risks, training, and go-live aligned.',
    pain: 'The customer experiences implementation through project tools, slides, call notes, and status emails that were designed for the delivery team.',
    promise: 'A customer-readable mutual action plan that stays current automatically but remains human-controlled.',
    artifact: 'Goals, scope, requirements, decisions, migration plan, risks, training, responsibilities, milestones, and go-live handoff.',
    inputs: ['Sales transcript', 'Proposal and SOW', 'Meeting notes'],
    outputs: ['Mutual action plan', 'Decision record', 'Go-live handoff'],
    features: ['Customer-facing status narrative', 'Comment-to-revision loop', 'Same link from kickoff to handoff'],
    pricing: '$49–$250 per implementation or company plan', channel: 'Implementation consultancies and complex vertical SaaS',
    lead: 'Generate a live room from one completed SOW',
    campaign: 'Target consultancies first. Concierge-build five rooms and measure whether customers engage more than with the existing project plan.',
    content: ['Project management is not customer communication', 'The implementation document that should survive kickoff', 'From sales promise to go-live decision record'],
    metric: 'Non-owner customer interactions followed by an accepted revision or decision',
    risk: 'Do not become a generic project manager; integrate or link to the task system.',
    sources: [], hue: '#2b4e9a', ink: '#182a52', paper: '#edf0f8', accent: '#ed9f4c',
    metaphor: 'A launch control room', layout: 'terminal', proof: 'A customer comments and a consultant revises the same room.',
    keywords: ['customer implementation portal', 'mutual action plan software implementation', 'client onboarding project room'],
  },
  {
    slug: 'commercial-insurance-renewal', category: 'Operations & services', priority: 14, score: 77,
    brand: 'CoverageBrief', name: 'Commercial insurance renewal brief',
    buyer: 'Independent commercial brokers and risk advisers',
    headline: 'Make the renewal decision legible before asking for the signature.',
    subhead: 'Transform policies, renewal proposals, loss runs, exclusions, and recommendations into a client-readable comparison with a durable decision record.',
    pain: 'A consequential annual decision is communicated through large policy documents, proposal summaries, spreadsheets, and broker explanations.',
    promise: 'A premium client-review layer around licensed broker judgment.',
    artifact: 'Current-vs-renewal comparison, limits, exclusions, loss history, open questions, broker recommendations, options, and approvals.',
    inputs: ['Current policies', 'Renewal proposals', 'Loss runs and broker notes'],
    outputs: ['Coverage comparison', 'Client question log', 'Renewal decision record'],
    features: ['Source-linked differences', 'Client comments', 'Annual version history'],
    pricing: 'Per renewal or agency license', channel: 'Independent brokers, association programs, risk-management consultants',
    lead: 'Convert one anonymized renewal proposal into a client brief',
    campaign: 'Recruit brokers competing on advice rather than price and test the artifact during live renewal reviews.',
    content: ['The renewal proposal clients cannot compare', 'Show the source behind every coverage difference', 'Turn annual renewal into a durable risk record'],
    metric: 'Client review completion and agency repeat use at the next renewal',
    risk: 'Only licensed professionals make recommendations; extraction accuracy and source traceability are critical.',
    sources: [], hue: '#315a54', ink: '#1b312e', paper: '#edf3f1', accent: '#c99148',
    metaphor: 'An underwriting comparison desk', layout: 'dossier', proof: 'Broker and client use it during an actual renewal call.',
    keywords: ['commercial insurance renewal comparison', 'broker client portal renewal', 'policy comparison software broker'],
  },
  {
    slug: 'travel-advisor-itinerary', category: 'Operations & services', priority: 23, score: 65,
    brand: 'JourneyBook', name: 'Specialist travel-advisor proposal and itinerary',
    buyer: 'Luxury, group, accessible, educational, and specialist travel advisers',
    headline: 'Turn confirmed travel into a journey clients can understand.',
    subhead: 'Convert supplier invoices, confirmations, and adviser notes into a branded proposal and live itinerary—with approvals and revisions on the same link.',
    pain: 'Advisers retype supplier details into client-facing formats and manage options, approvals, changes, confirmations, and emergency information across tools.',
    promise: 'Premium artifact production for specialist advisers—not another generic destination chatbot.',
    artifact: 'Trip proposal, option comparison, day plans, confirmations, inclusions, payments, traveler notes, changes, and emergency details.',
    inputs: ['Supplier invoices', 'Booking confirmations', 'Adviser recommendations'],
    outputs: ['Branded proposal', 'Live itinerary', 'Final travel book'],
    features: ['Supplier-to-client conversion', 'Traveler approvals and comments', 'Same-link itinerary updates'],
    pricing: '$20 per trip or $99–$399/month', channel: 'Host agencies, specialist adviser communities, destination-management partners',
    lead: 'Convert one booked trip from supplier documents',
    campaign: 'Choose one specialist segment—accessible or educational group travel—and sell document conversion before trip generation.',
    content: ['Stop retyping supplier invoices into itineraries', 'The client handoff after the booking is confirmed', 'Why generic AI itineraries weaken adviser differentiation'],
    metric: 'Paid repeat trips per adviser',
    risk: 'Travel planning is crowded; focus on confirmed-detail conversion and a narrow adviser segment.',
    sources: ['S17'], hue: '#1f6980', ink: '#123641', paper: '#eaf3f4', accent: '#e8944d',
    metaphor: 'A beautifully annotated passport', layout: 'editorial', proof: 'An adviser pays to convert a second confirmed trip.',
    keywords: ['travel advisor itinerary builder', 'supplier invoice to itinerary', 'branded travel proposal software'],
  },
  {
    slug: 'expert-course-conversion', category: 'Operations & services', priority: 10, score: 82,
    brand: 'CourseFoundry', name: 'Expert-to-course conversion studio',
    buyer: 'Professional associations, consultancies, cohort instructors, and subject-matter experts',
    headline: 'Your best material is already written. Turn it into the course.',
    subhead: 'Convert PDFs, decks, recordings, and notes into a designed, source-grounded learning site with modules, exercises, diagrams, checks, and versioned updates.',
    pain: 'Experts own valuable source material but course production requires structure, visual explanation, assessments, hosting, and ongoing revision.',
    promise: 'A productized conversion service supported by the existing HTML-Docs course infrastructure.',
    artifact: 'Course map, lesson pages, diagrams, videos, practice, checks, resources, citations, and refreshable source dependencies.',
    inputs: ['PDFs and articles', 'Slide decks', 'Recordings and notes'],
    outputs: ['Learning site', 'Lesson artifacts', 'Source-grounded updates'],
    features: ['Evidence-backed lesson structure', 'Human editorial review', 'Document and video from one model'],
    pricing: '$2,000–$20,000 per course plus hosting', channel: 'Associations, consultancies, expert creators, continuing education providers',
    lead: 'Convert one chapter or workshop into a complete sample lesson',
    campaign: 'Sell a paid sample lesson, not an entire course. Target experts with existing distribution and high-value professional knowledge.',
    content: ['Why content is not yet a course', 'The paid sample lesson offer', 'How source-grounded courses stay current'],
    metric: 'Sample lessons that convert to full-course contracts',
    risk: 'Crowded creator market; avoid low-price consumer courses and focus on professional expertise.',
    sources: [], hue: '#633f78', ink: '#2e1f38', paper: '#f1edf4', accent: '#df9456',
    metaphor: 'A craft foundry for ideas', layout: 'field', proof: 'A paid sample lesson from real source material.',
    keywords: ['convert PDF to online course', 'course production for experts', 'AI course conversion service'],
  },
  {
    slug: 'litigation-chronology', category: 'Legal practice', priority: 9, score: 84,
    brand: 'CaseLine', name: 'Litigation chronology and theory room',
    buyer: 'Boutique litigation firms, plaintiff practices, and litigation-support consultants',
    headline: 'See the case as a story with evidence—not a folder with filenames.',
    subhead: 'Turn pleadings, discovery, transcripts, medical records, and correspondence into a reviewable chronology where every event links back to its source.',
    pain: 'Case understanding is rebuilt across attorney notes, spreadsheets, deposition summaries, document systems, and memory.',
    promise: 'A narrative and review layer above the document repository, with attorney control over every conclusion.',
    artifact: 'Case chronology, issue map, witnesses, damages evidence, contradictions, source excerpts, open questions, and theory versions.',
    inputs: ['Pleadings and discovery', 'Depositions and records', 'Attorney work product'],
    outputs: ['Evidence-linked chronology', 'Issue and witness briefs', 'Case-theory editions'],
    features: ['Event-to-source traceability', 'Attorney comments and approvals', 'Chronology version history'],
    pricing: '$1,000–$10,000 per matter or firm license', channel: 'Litigation-support consultants and boutique firms',
    lead: 'Build a chronology from a closed, redacted matter',
    campaign: 'Partner with a litigation-support professional. Demonstrate on a historical case before requesting confidential live data.',
    content: ['A chronology is only useful when every event has a source', 'From document production to case narrative', 'The review layer your DMS does not provide'],
    metric: 'Attorney-approved events and use in a live case meeting',
    risk: 'Privilege, confidentiality, protective orders, source integrity, and attorney supervision are existential requirements.',
    sources: ['S13', 'S14', 'S15'], hue: '#4f3346', ink: '#291a24', paper: '#f2ecef', accent: '#c7954f',
    metaphor: 'A trial team’s evidence wall', layout: 'dossier', proof: 'Attorney uses the chronology in preparation, not just admires the demo.',
    keywords: ['litigation chronology software', 'case timeline evidence tool', 'legal case narrative platform'],
  },
  {
    slug: 'immigration-evidence-workspace', category: 'Legal practice', priority: 22, score: 67,
    brand: 'PetitionProof', name: 'Immigration evidence and RFE workspace',
    buyer: 'Immigration firms, accredited representatives, and legal-aid clinics',
    headline: 'Make every eligibility claim traceable to the evidence counsel reviewed.',
    subhead: 'Organize forms, declarations, official records, financial documents, and RFE requests into a controlled attorney-client review artifact.',
    pain: 'A case can contain hundreds of personal records across languages and sources, while missing or inconsistent evidence must be identified and resolved.',
    promise: 'An evidence assembly and client-collaboration layer for professional review.',
    artifact: 'Eligibility-element map, evidence index, chronology, translations status, missing evidence, client questions, RFE response plan, and attorney approvals.',
    inputs: ['Forms and notices', 'Identity and civil records', 'Declarations and supporting evidence'],
    outputs: ['Evidence-to-element map', 'Client request checklist', 'Attorney review packet'],
    features: ['Claim-to-source traceability', 'Client-safe requests', 'Versioned RFE response plan'],
    pricing: 'Per-case fee or firm license', channel: 'Immigration practices and accredited nonprofit providers',
    lead: 'Map a closed, redacted RFE response to its evidence',
    campaign: 'Discovery only with licensed or accredited professionals; sell reduced evidence-chasing and clearer client requests.',
    content: ['The difference between an argument and evidence', 'Designing a client request list that gets complete answers', 'How to preserve the source behind every case assertion'],
    metric: 'Professional-approved evidence maps and fewer follow-up document requests',
    risk: 'Do not market direct legal advice. Immigration data is exceptionally sensitive and demands jurisdiction-aware professional supervision.',
    sources: ['S12', 'S15'], hue: '#3d5076', ink: '#202a3d', paper: '#edf0f5', accent: '#d4a148',
    metaphor: 'A petition assembly table', layout: 'blueprint', proof: 'Counsel confirms the map saves review time on a historical case.',
    keywords: ['immigration evidence organizer', 'RFE response workspace', 'immigration attorney client document portal'],
  },
  {
    slug: 'expert-witness-report', category: 'Legal practice', priority: 17, score: 75,
    brand: 'ExpertRecord', name: 'Expert-witness report studio',
    buyer: 'Expert witnesses, forensic consultancies, and retaining counsel',
    headline: 'Every opinion should show its basis before opposing counsel asks.',
    subhead: 'Build the expert report, source record, exhibits, qualifications, assumptions, and revision history as one controlled review artifact.',
    pain: 'Experts and counsel coordinate opinions, facts, data, exhibits, credentials, prior testimony, and revisions under deadline.',
    promise: 'A structured drafting and evidence-review layer that leaves the signed professional judgment with the expert.',
    artifact: 'Opinion outline, bases and reasons, facts and data considered, exhibits, qualifications, compensation, testimony list, assumptions, and final report.',
    inputs: ['Case materials', 'Expert analysis', 'Credentials and exhibits'],
    outputs: ['Structured draft', 'Source and assumption index', 'Counsel review edition'],
    features: ['Opinion-to-basis traceability', 'Protected review workflow design', 'Final signed export'],
    pricing: '$500–$3,000 per report or consultancy license', channel: 'Forensic engineering, medical, damages, and technical expert practices',
    lead: 'Convert one historical report into a structured review edition',
    campaign: 'Pick one expert category—construction defects or damages—and partner with a report editor or expert-services firm.',
    content: ['The six structures every expert report must make visible', 'Trace an opinion to the facts and data considered', 'A better review loop between expert and counsel'],
    metric: 'Expert-approved sections and reduced revision rounds',
    risk: 'Draft protection and disclosure rules vary; counsel must determine the workflow and retention posture.',
    sources: ['S13', 'S15'], hue: '#315b65', ink: '#1a3136', paper: '#ebf1f1', accent: '#c8874e',
    metaphor: 'A forensic laboratory notebook', layout: 'terminal', proof: 'An expert approves and exports a historical report.',
    keywords: ['expert witness report software', 'forensic report writing tool', 'Rule 26 expert report template'],
  },
  {
    slug: 'contract-obligation-map', category: 'Legal practice', priority: 20, score: 70,
    brand: 'ObligationMap', name: 'Contract obligation and negotiation handoff',
    buyer: 'Boutique commercial firms, fractional general counsel, and procurement advisers',
    headline: 'After the redline, show the business what it actually agreed to.',
    subhead: 'Translate counsel-approved contract terms into a living obligation map with owners, dates, dependencies, notices, evidence, and amendment history.',
    pain: 'Legal review ends at signature while operational teams struggle to locate obligations, notice rules, renewal dates, deliverables, and negotiated exceptions.',
    promise: 'A business-facing artifact derived from counsel-approved text, not an autonomous contract opinion.',
    artifact: 'Obligations, owners, dates, deliverables, notices, renewal and termination, exceptions, source clauses, amendments, and decision notes.',
    inputs: ['Executed agreement', 'Negotiation notes', 'Amendments and schedules'],
    outputs: ['Obligation map', 'Owner brief', 'Amendment edition'],
    features: ['Clause-to-obligation links', 'Business-owner comments', 'Versioned amendment history'],
    pricing: '$250–$2,000 per agreement or portfolio plan', channel: 'Fractional GCs, contract consultants, procurement advisers',
    lead: 'Convert one executed agreement into an obligation handoff',
    campaign: 'Start with fractional GCs serving operationally complex SMBs; attach the artifact to a paid contract review.',
    content: ['The work starts when the contract is signed', 'Turn notice clauses into owned operational actions', 'A contract summary that links back to the clause'],
    metric: 'Obligations assigned and revisited after execution',
    risk: 'Counsel must approve interpretations; the product should expose the source clause and uncertainty, never hide it.',
    sources: ['S15'], hue: '#675238', ink: '#32281d', paper: '#f4f0e8', accent: '#5d8c83',
    metaphor: 'A switchboard of promises', layout: 'blueprint', proof: 'A fractional GC uses it in a client handoff.',
    keywords: ['contract obligation management SMB', 'post signature contract handoff', 'contract summary client portal'],
  },
  {
    slug: 'mediation-resolution-room', category: 'Legal practice', priority: 24, score: 63,
    brand: 'ResolutionRoom', name: 'Mediation and settlement narrative room',
    buyer: 'Mediators, plaintiff and defense boutiques, and claims professionals',
    headline: 'Give the decision-makers one clear path through the dispute.',
    subhead: 'Build a controlled mediation artifact that organizes chronology, key evidence, damages, disputed facts, offers, and scenario assumptions for the authorized audience.',
    pain: 'Mediation narratives, exhibits, damages models, and settlement positions move through long PDFs and separate confidential communications.',
    promise: 'A clearer preparation and presentation layer while keeping mediator and counsel control over access and conclusions.',
    artifact: 'Neutral or party narrative, key chronology, exhibits, damages components, disputed points, scenario table, offers, and resolution record.',
    inputs: ['Mediation statements', 'Key exhibits', 'Damages and offer history'],
    outputs: ['Decision-maker brief', 'Evidence-linked narrative', 'Settlement scenario edition'],
    features: ['Audience-specific editions', 'Evidence-linked disputed facts', 'Immutable offer-history snapshots'],
    pricing: '$500–$5,000 per matter', channel: 'Independent mediators and litigation boutiques',
    lead: 'Create a neutral, fictional mediation brief to recruit design partners',
    campaign: 'Interview mediators first. Determine where an interactive artifact clarifies rather than complicates confidentiality and caucus practice.',
    content: ['What a decision-maker needs before mediation day', 'Separate facts, disputes, and assumptions', 'When an interactive brief helps—and when paper is safer'],
    metric: 'Mediator or counsel willingness to use it in a real preparation workflow',
    risk: 'Confidentiality boundaries and separate caucus information make permissions unusually complex; this is a later-stage wedge.',
    sources: ['S14', 'S15'], hue: '#6a3c48', ink: '#321f25', paper: '#f4ecee', accent: '#c9a057',
    metaphor: 'A quiet settlement table', layout: 'editorial', proof: 'Mediator defines a safe real-world pilot.',
    keywords: ['mediation case presentation software', 'settlement brief platform', 'interactive mediation statement'],
  },
]

function esc(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

function list(items, className = '') {
  return `<ul class="${className}">${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>`
}

function citations(ids, prefix = '../') {
  if (!ids.length) return '<span class="evidence hypothesis">Market hypothesis</span>'
  return ids.map((id) => `<a class="evidence" href="${prefix}sources.html#${id}">${id}</a>`).join(' ')
}

function artifactSvg(v) {
  const rows = v.outputs.slice(0, 3)
  return `
    <svg viewBox="0 0 660 390" role="img" aria-label="${esc(v.artifact)}">
      <defs>
        <pattern id="grid-${v.slug}" width="22" height="22" patternUnits="userSpaceOnUse">
          <path d="M 22 0 L 0 0 0 22" fill="none" stroke="${v.hue}" stroke-opacity=".08" stroke-width="1"/>
        </pattern>
      </defs>
      <rect x="0" y="0" width="660" height="390" rx="18" fill="${v.paper}"/>
      <rect x="0" y="0" width="660" height="390" rx="18" fill="url(#grid-${v.slug})"/>
      <rect x="25" y="24" width="610" height="48" rx="8" fill="${v.ink}"/>
      <circle cx="49" cy="48" r="7" fill="${v.accent}"/>
      <text x="69" y="53" font-family="ui-monospace, monospace" font-size="14" fill="${v.paper}">${esc(v.brand)} / LIVE ARTIFACT</text>
      <rect x="25" y="94" width="188" height="266" rx="10" fill="#fff" fill-opacity=".68" stroke="${v.hue}" stroke-opacity=".25"/>
      <text x="44" y="123" font-family="ui-monospace, monospace" font-size="11" fill="${v.hue}">SOURCE BUNDLE</text>
      ${v.inputs.slice(0, 3).map((item, i) => `
        <rect x="44" y="${145 + i * 54}" width="150" height="38" rx="6" fill="${v.hue}" fill-opacity="${0.08 + i * 0.03}"/>
        <text x="56" y="${168 + i * 54}" font-family="system-ui, sans-serif" font-size="12" fill="${v.ink}">${esc(item.length > 22 ? item.slice(0, 21) + '…' : item)}</text>
      `).join('')}
      <path d="M232 228 H278" stroke="${v.accent}" stroke-width="4" stroke-linecap="round"/>
      <path d="M266 216 L280 228 L266 240" fill="none" stroke="${v.accent}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="298" y="94" width="337" height="266" rx="10" fill="#fff" fill-opacity=".82" stroke="${v.hue}" stroke-opacity=".25"/>
      <text x="320" y="123" font-family="ui-monospace, monospace" font-size="11" fill="${v.hue}">DECISION-READY OUTPUT</text>
      ${rows.map((item, i) => `
        <circle cx="331" cy="${158 + i * 66}" r="10" fill="${v.accent}" fill-opacity="${0.95 - i * 0.15}"/>
        <path d="M327 ${158 + i * 66} l3 3 l6 -7" fill="none" stroke="${v.ink}" stroke-width="2"/>
        <text x="353" y="${162 + i * 66}" font-family="system-ui, sans-serif" font-size="14" fill="${v.ink}">${esc(item)}</text>
        <line x1="320" y1="${186 + i * 66}" x2="607" y2="${186 + i * 66}" stroke="${v.hue}" stroke-opacity=".12"/>
      `).join('')}
      <rect x="486" y="322" width="122" height="21" rx="10" fill="${v.hue}" fill-opacity=".12"/>
      <text x="547" y="337" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10" fill="${v.hue}">VERSION 03 · REVIEW</text>
    </svg>`
}

function landingPage(v, index) {
  const isReverse = index % 2 === 1
  const fonts = [
    ['"Iowan Old Style", "Palatino Linotype", Georgia, serif', '"Avenir Next", "Segoe UI", system-ui, sans-serif'],
    ['ui-monospace, "SF Mono", Menlo, monospace', '"Segoe UI", system-ui, sans-serif'],
    ['Georgia, "Times New Roman", serif', '"Gill Sans", "Trebuchet MS", system-ui, sans-serif'],
    ['"Avenir Next Condensed", "Arial Narrow", system-ui, sans-serif', '"Hoefler Text", Georgia, serif'],
    ['"Hoefler Text", Georgia, serif', '"Avenir Next", system-ui, sans-serif'],
  ][index % 5]
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${esc(v.subhead)}">
  <title>${esc(v.brand)} — ${esc(v.name)}</title>
  <style>
    :root{--hue:${v.hue};--ink:${v.ink};--paper:${v.paper};--accent:${v.accent};--display:${fonts[0]};--body:${fonts[1]}}
    *{box-sizing:border-box}html{scroll-behavior:smooth;background:var(--paper)}
    body{margin:0;color:var(--ink);font-family:var(--body);font-size:17px;line-height:1.62;background:
      radial-gradient(circle at 86% 5%,color-mix(in srgb,var(--accent) 22%,transparent),transparent 28rem),
      linear-gradient(color-mix(in srgb,var(--hue) 4%,transparent) 1px,transparent 1px),
      var(--paper);background-size:auto,100% 32px}
    a{color:inherit}.shell{max-width:1180px;margin:auto;padding:0 24px}.top{display:flex;justify-content:space-between;gap:24px;align-items:center;padding:24px 0;font-size:12px;letter-spacing:.12em;text-transform:uppercase}
    .brand{font-weight:800}.concept{padding:7px 11px;border:1px solid color-mix(in srgb,var(--hue) 28%,transparent);border-radius:999px}
    .hero{min-height:78vh;display:grid;grid-template-columns:${isReverse ? '1.02fr .98fr' : '.94fr 1.06fr'};gap:64px;align-items:center;padding:72px 0 96px}
    .hero-copy{${isReverse ? 'order:2' : ''}}.hero-visual{${isReverse ? 'order:1' : ''}}
    .eyebrow{font:700 12px/1 var(--body);letter-spacing:.14em;text-transform:uppercase;color:var(--hue);margin-bottom:24px}
    h1,h2,h3{font-family:var(--display);line-height:.98;letter-spacing:-.045em;text-wrap:balance}h1{font-size:clamp(48px,7vw,88px);margin:0 0 28px;font-weight:700}
    .lede{font-size:clamp(19px,2vw,25px);line-height:1.42;max-width:680px;margin:0 0 34px;color:color-mix(in srgb,var(--ink) 78%,var(--paper))}
    .buttons{display:flex;flex-wrap:wrap;gap:12px}.button{display:inline-block;padding:13px 19px;text-decoration:none;font-weight:750;border:1px solid var(--ink)}
    .button.primary{background:var(--ink);color:var(--paper)}.button.secondary{background:color-mix(in srgb,var(--paper) 82%,transparent)}
    .hero-visual svg{display:block;width:100%;height:auto;filter:drop-shadow(0 24px 40px color-mix(in srgb,var(--ink) 15%,transparent))}
    .strip{border-block:1px solid color-mix(in srgb,var(--hue) 22%,transparent);display:grid;grid-template-columns:repeat(3,1fr);margin-bottom:96px}
    .strip div{padding:22px;border-right:1px solid color-mix(in srgb,var(--hue) 22%,transparent)}.strip div:last-child{border:0}.strip b{display:block;font-size:13px;text-transform:uppercase;letter-spacing:.09em;color:var(--hue)}
    section{padding:90px 0;border-top:1px solid color-mix(in srgb,var(--hue) 20%,transparent)}h2{font-size:clamp(38px,5vw,66px);max-width:850px;margin:0 0 46px}
    .problem{display:grid;grid-template-columns:.8fr 1.2fr;gap:70px}.problem .label{font:700 12px var(--body);letter-spacing:.12em;text-transform:uppercase;color:var(--hue)}
    .problem p{font-family:var(--display);font-size:clamp(25px,3vw,40px);line-height:1.25;margin:0}
    .steps{display:grid;grid-template-columns:repeat(3,1fr);gap:0;border:1px solid color-mix(in srgb,var(--hue) 25%,transparent)}
    .step{padding:34px;min-height:240px;border-right:1px solid color-mix(in srgb,var(--hue) 25%,transparent);background:color-mix(in srgb,#fff 48%,transparent)}
    .step:last-child{border:0}.number{font:700 12px ui-monospace,monospace;color:var(--hue)}.step h3{font-size:27px;letter-spacing:-.025em;margin:28px 0 14px}.step p{font-size:15px}
    .feature-grid{display:grid;grid-template-columns:1.1fr .9fr;gap:58px;align-items:start}.feature-list{list-style:none;padding:0;margin:0}.feature-list li{padding:22px 0;border-bottom:1px solid color-mix(in srgb,var(--hue) 18%,transparent);font-family:var(--display);font-size:25px}
    .offer{background:var(--ink);color:var(--paper);padding:48px;position:sticky;top:24px}.offer .kicker{font:700 11px ui-monospace,monospace;letter-spacing:.11em;color:var(--accent)}.offer h3{font-size:34px;margin:22px 0}.offer p{color:color-mix(in srgb,var(--paper) 75%,transparent)}
    .risk{margin-top:26px;padding-top:22px;border-top:1px solid color-mix(in srgb,var(--paper) 20%,transparent);font-size:13px}
    .final{padding:112px 0;text-align:${index % 3 === 0 ? 'left' : 'center'}}.final h2{margin:${index % 3 === 0 ? '0 0 28px' : '0 auto 28px'};max-width:900px}.final p{max-width:650px;margin:${index % 3 === 0 ? '0 0 32px' : '0 auto 32px'}}
    footer{padding:30px 0 48px;border-top:1px solid color-mix(in srgb,var(--hue) 20%,transparent);display:flex;justify-content:space-between;gap:20px;font-size:12px}
    @media(max-width:850px){.hero,.problem,.feature-grid{grid-template-columns:1fr;gap:36px}.hero-copy,.hero-visual{order:initial}.hero{padding:48px 0}.steps,.strip{grid-template-columns:1fr}.step,.strip div{border-right:0;border-bottom:1px solid color-mix(in srgb,var(--hue) 22%,transparent)}.offer{position:static}}
    @media(prefers-reduced-motion:no-preference){.hero-copy{animation:settle .55s cubic-bezier(.16,1,.3,1) both}@keyframes settle{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}}
  </style>
</head>
<body class="${v.layout}">
  <div class="shell">
    <header class="top"><a class="brand" href="../index.html">HTML Docs / vertical lab</a><span class="concept">Concept ${String(index + 1).padStart(2, '0')} · ${esc(v.category)}</span></header>
    <main>
      <section class="hero">
        <div class="hero-copy">
          <div class="eyebrow">${esc(v.brand)} · powered by HTML Docs infrastructure</div>
          <h1>${esc(v.headline)}</h1>
          <p class="lede">${esc(v.subhead)}</p>
          <div class="buttons"><a class="button primary" href="#workflow">See the workflow</a><a class="button secondary" href="#pilot">Join the design-partner pilot</a></div>
        </div>
        <div class="hero-visual">${artifactSvg(v)}</div>
      </section>
      <div class="strip">
        <div><b>For</b>${esc(v.buyer)}</div>
        <div><b>Artifact</b>${esc(v.artifact)}</div>
        <div><b>Pricing hypothesis</b>${esc(v.pricing)}</div>
      </div>
      <section class="problem">
        <div class="label">The expensive gap</div>
        <p>${esc(v.pain)}</p>
      </section>
      <section id="workflow">
        <div class="eyebrow">Source bundle → controlled artifact → decision</div>
        <h2>${esc(v.promise)}</h2>
        <div class="steps">
          <article class="step"><span class="number">01 / CAPTURE</span><h3>Bring the real material</h3>${list(v.inputs)}</article>
          <article class="step"><span class="number">02 / BUILD</span><h3>Agent proposes the structure</h3><p>Docsmith or a domain agent extracts the working model. A professional reviews the evidence and accepts the smallest safe changes.</p></article>
          <article class="step"><span class="number">03 / REVIEW</span><h3>Keep one link current</h3>${list(v.outputs)}</article>
        </div>
      </section>
      <section class="feature-grid">
        <div>
          <div class="eyebrow">What the vertical product adds</div>
          <h2>Not a generic document with a new logo.</h2>
          ${list(v.features, 'feature-list')}
        </div>
        <aside class="offer" id="pilot">
          <div class="kicker">DESIGN-PARTNER OFFER</div>
          <h3>${esc(v.lead)}</h3>
          <p>${esc(v.campaign)}</p>
          <a class="button primary" href="mailto:hello@html-docs.com?subject=${encodeURIComponent(v.brand + ' design partner')}">Request a pilot</a>
          <div class="risk"><strong>Boundary:</strong> ${esc(v.risk)}</div>
        </aside>
      </section>
      <section class="final">
        <div class="eyebrow">Concept landing page · not a shipped product claim</div>
        <h2>${esc(v.proof)}</h2>
        <p>The next step is a real artifact with a real buyer and a paid or behaviorally committed pilot—not more feature work.</p>
        <a class="button primary" href="../marketing-plan.html#${v.slug}">Read the go-to-market plan</a>
      </section>
    </main>
    <footer><span>${esc(v.brand)} concept · HTML Docs vertical lab</span><span><a href="../index.html">All concepts</a> · <a href="../marketing-plan.html">Marketing plan</a></span></footer>
  </div>
</body>
</html>`
}

function indexPage() {
  const categories = [...new Set(verticals.map((v) => v.category))]
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="Twenty-five vertical business concepts built on the HTML Docs artifact infrastructure.">
<title>HTML Docs Vertical Lab — 25 business concepts</title>
<style>
  :root{--ink:#241b2a;--paper:#f3eee4;--plum:#4d214f;--acid:#c8ef4d;--line:rgba(36,27,42,.17)}
  *{box-sizing:border-box}html{scroll-behavior:smooth;background:var(--paper)}body{margin:0;color:var(--ink);font-family:"Avenir Next","Segoe UI",system-ui,sans-serif;background:linear-gradient(rgba(36,27,42,.025) 1px,transparent 1px),var(--paper);background-size:100% 30px}
  a{color:inherit}.shell{max-width:1380px;margin:auto;padding:0 24px}.top{display:flex;justify-content:space-between;padding:24px 0;font-size:12px;letter-spacing:.12em;text-transform:uppercase}
  .hero{min-height:78vh;display:grid;grid-template-columns:1.15fr .85fr;gap:64px;align-items:center;padding:80px 0}.eyebrow{font:700 12px ui-monospace,monospace;letter-spacing:.13em;color:var(--plum)}
  h1,h2,h3{font-family:"Iowan Old Style","Palatino Linotype",Georgia,serif;letter-spacing:-.045em;line-height:.98;text-wrap:balance}h1{font-size:clamp(58px,9vw,126px);margin:22px 0 30px}h1 em{color:var(--plum);font-weight:400}
  .lede{font-size:clamp(21px,2.4vw,30px);line-height:1.4;max-width:800px}.thesis{background:var(--plum);color:var(--paper);padding:38px;transform:rotate(1.5deg);box-shadow:18px 20px 0 var(--acid)}
  .thesis b{display:block;font:700 11px ui-monospace,monospace;letter-spacing:.12em;color:var(--acid);margin-bottom:18px}.thesis p{font-family:"Iowan Old Style",Georgia,serif;font-size:25px;line-height:1.4;margin:0}
  .nav{display:flex;flex-wrap:wrap;gap:10px;padding:24px 0 60px;border-top:1px solid var(--line)}.nav a{padding:9px 12px;border:1px solid var(--line);text-decoration:none;font-size:13px}
  section{padding:86px 0;border-top:1px solid var(--line)}h2{font-size:clamp(42px,6vw,78px);margin:0 0 42px}.grid{display:grid;grid-template-columns:repeat(12,1fr);gap:18px;min-width:0}
  .card{grid-column:span 4;min-width:0;min-height:360px;padding:30px;border:1px solid var(--line);background:color-mix(in srgb,var(--card) 9%,#fff 54%);display:flex;flex-direction:column;text-decoration:none;position:relative;overflow:hidden;overflow-wrap:anywhere}
  .card:nth-child(5n+1){grid-column:span 6}.card:nth-child(7n+3){grid-column:span 5}.card:hover{border-color:var(--card)}.rank{font:700 11px ui-monospace,monospace;color:var(--card);letter-spacing:.1em}
  .card h3{font-size:34px;margin:32px 0 16px}.card p{margin:0;color:color-mix(in srgb,var(--ink) 72%,var(--paper))}.score{margin-top:auto;display:flex;align-items:end;justify-content:space-between;padding-top:34px}
  .score strong{font:700 46px/1 ui-monospace,monospace;color:var(--card)}.score span{font-size:11px;text-transform:uppercase;letter-spacing:.1em}
  .card:after{content:"";position:absolute;width:110px;height:110px;border:1px solid var(--card);border-radius:50%;right:-52px;top:-48px;box-shadow:0 0 0 18px color-mix(in srgb,var(--card) 7%,transparent),0 0 0 36px color-mix(in srgb,var(--card) 5%,transparent)}
  .method{display:grid;grid-template-columns:.8fr 1.2fr;gap:60px;min-width:0;overflow-wrap:anywhere}.method ol{margin:0;padding:0;list-style:none;counter-reset:steps}.method li{counter-increment:steps;padding:22px 0;border-bottom:1px solid var(--line);font-size:21px}.method li:before{content:"0" counter(steps);font:700 11px ui-monospace,monospace;color:var(--plum);margin-right:28px}
  .cta{min-width:0;background:var(--plum);color:var(--paper);padding:64px;overflow-wrap:anywhere}.cta h2{max-width:850px}.cta a{display:inline-block;background:var(--acid);color:var(--ink);padding:15px 20px;text-decoration:none;font-weight:800}
  footer{padding:36px 0;font-size:12px;display:flex;justify-content:space-between}
  @media(max-width:900px){.hero,.method{grid-template-columns:1fr}.card,.card:nth-child(5n+1),.card:nth-child(7n+3){grid-column:span 6}}@media(max-width:620px){.card,.card:nth-child(5n+1),.card:nth-child(7n+3){grid-column:1/-1}.card:after{display:none}.thesis{transform:none;box-shadow:8px 9px 0 var(--acid)}}
</style></head><body><div class="shell">
<header class="top"><b>HTML Docs / vertical lab</b><span>25 market concepts · 2026-07-26</span></header>
<main>
  <section class="hero">
    <div><div class="eyebrow">The artifact layer as a vertical company</div><h1>One engine.<br><em>Twenty-five businesses.</em></h1><p class="lede">Mock landing pages and go-to-market plans for document-heavy work where evidence becomes a living artifact that people must review, act on, and keep current.</p></div>
    <aside class="thesis"><b>THE FILTER</b><p>Messy sources → expert-controlled structure → multi-party review → durable decision record.</p></aside>
  </section>
  <nav class="nav">${categories.map((c) => `<a href="#${c.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}">${esc(c)}</a>`).join('')}<a href="marketing-plan.html">Full marketing plan</a><a href="sources.html">Evidence</a></nav>
  ${categories.map((category) => `
    <section id="${category.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}">
      <div class="eyebrow">${esc(category)}</div><h2>${esc(category)}</h2>
      <div class="grid">${verticals.filter((v) => v.category === category).map((v) => `
        <a class="card" style="--card:${v.hue}" href="pages/${v.slug}.html">
          <span class="rank">PRIORITY ${String(v.priority).padStart(2, '0')} · ${esc(v.brand)}</span>
          <h3>${esc(v.name)}</h3><p>${esc(v.headline)}</p>
          <div class="score"><strong>${v.score}</strong><span>opportunity score<br>hypothesis / 100</span></div>
        </a>`).join('')}</div>
    </section>`).join('')}
  <section class="method"><div><div class="eyebrow">Shared infrastructure</div><h2>Verticalize the schema, not the editor.</h2></div><ol><li>Ingest the vertical’s real source bundle.</li><li>Extract into a typed artifact template.</li><li>Let an agent propose bounded changes.</li><li>Use comments, versions, and approvals for review.</li><li>Publish a branded HTML/PDF decision record.</li></ol></section>
  <section class="cta"><div class="eyebrow" style="color:var(--acid)">Recommendation</div><h2>Start with LossScope, ControlRoadmap, or LaunchRoom.</h2><p>They combine high document pain, repeat volume, measurable value, and a lighter compliance burden than care or legal workflows.</p><a href="marketing-plan.html">Open the complete marketing plan</a></section>
</main><footer><span>HTML Docs vertical opportunity lab</span><span>Concepts, not shipped product claims</span></footer>
</div></body></html>`
}

function planPage() {
  const ranked = [...verticals].sort((a, b) => a.priority - b.priority)
  const legal = verticals.filter((v) => v.category === 'Legal practice')
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="Detailed marketing plan for 25 vertical businesses built on HTML Docs infrastructure.">
<title>HTML Docs Vertical Marketing Plan</title>
<style>
  :root{--ink:#221b24;--muted:#6a626d;--paper:#f4f0e8;--plum:#4e224f;--lime:#cbed55;--line:rgba(34,27,36,.17)}
  *{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:24px;background:var(--paper)}body{margin:0;color:var(--ink);font-family:"Avenir Next","Segoe UI",system-ui,sans-serif;line-height:1.62;background:linear-gradient(90deg,rgba(34,27,36,.025) 1px,transparent 1px),var(--paper);background-size:28px 100%}a{color:inherit}
  .mast{background:var(--plum);color:var(--paper);padding:24px 24px 90px}.mast-inner{max-width:1160px;margin:auto}.top{display:flex;justify-content:space-between;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:rgba(255,255,255,.7)}
  .hero{padding:100px 0 0}.kicker{font:700 12px ui-monospace,monospace;letter-spacing:.13em;color:var(--lime)}h1,h2,h3{font-family:"Iowan Old Style","Palatino Linotype",Georgia,serif;letter-spacing:-.045em;line-height:1.02;text-wrap:balance}
  h1{font-size:clamp(58px,9vw,116px);margin:24px 0 32px;max-width:1050px}.dek{font-size:clamp(21px,2.4vw,30px);line-height:1.42;max-width:820px;color:rgba(255,255,255,.78)}
  .layout{max-width:1460px;margin:auto;padding:0 24px;display:grid;grid-template-columns:220px minmax(0,1040px);gap:58px;justify-content:center;min-width:0}.toc{position:sticky;top:20px;align-self:start;padding:65px 0;font-size:12px}.toc b{display:block;margin-bottom:14px;letter-spacing:.1em;text-transform:uppercase}.toc a{display:block;padding:6px 0;color:var(--muted);text-decoration:none}
  main{min-width:0;width:100%;background:rgba(255,255,255,.42);border-inline:1px solid var(--line)}section{min-width:0;padding:84px clamp(26px,6vw,72px);border-bottom:1px solid var(--line);overflow-wrap:anywhere}.label{font:700 11px ui-monospace,monospace;letter-spacing:.12em;color:var(--plum);text-transform:uppercase}
  h2{font-size:clamp(42px,6vw,72px);margin:18px 0 30px;color:var(--plum)}h3{font-size:30px;margin:42px 0 16px;color:var(--plum)}p{max-width:76ch}.callout{padding:28px;background:var(--plum);color:var(--paper);font-family:"Iowan Old Style",Georgia,serif;font-size:25px;line-height:1.4}
  .scoreboard{display:grid;grid-template-columns:repeat(4,1fr);border:1px solid var(--line)}.scoreboard div{padding:22px;border-right:1px solid var(--line)}.scoreboard div:last-child{border:0}.scoreboard strong{display:block;font:700 36px ui-monospace,monospace;color:var(--plum)}.scoreboard span{font-size:12px;color:var(--muted)}
  table{width:100%;border-collapse:collapse;font-size:14px}th,td{padding:13px 10px;text-align:left;border-bottom:1px solid var(--line);vertical-align:top}th{font:700 11px ui-monospace,monospace;letter-spacing:.08em;color:var(--plum);text-transform:uppercase}.bar{height:6px;background:rgba(78,34,79,.12);margin-top:7px}.bar i{display:block;height:100%;background:var(--plum)}
  .legal-grid,.channel-grid,.phase-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:18px}.panel{padding:26px;border:1px solid var(--line);background:rgba(255,255,255,.48)}.panel h3{margin:0 0 14px;font-size:26px}.panel ul{padding-left:20px}
  .vertical{scroll-margin-top:20px}.vertical-head{display:grid;grid-template-columns:1fr auto;gap:30px;align-items:start}.vertical-head h2{font-size:clamp(36px,5vw,60px)}.score{font:700 48px ui-monospace,monospace;color:var(--hue);border:1px solid color-mix(in srgb,var(--hue) 30%,transparent);padding:16px}
  .meta{display:grid;grid-template-columns:repeat(3,1fr);border:1px solid var(--line);margin:28px 0}.meta div{padding:18px;border-right:1px solid var(--line);font-size:13px}.meta div:last-child{border:0}.meta b{display:block;color:var(--hue);font-size:11px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:7px}
  .plan-grid{display:grid;grid-template-columns:1fr 1fr;gap:0;border:1px solid var(--line)}.plan-grid article{padding:24px;border-right:1px solid var(--line);border-bottom:1px solid var(--line)}.plan-grid article:nth-child(2n){border-right:0}.plan-grid article h3{font:700 11px ui-monospace,monospace;letter-spacing:.09em;text-transform:uppercase;color:var(--hue);margin:0 0 12px}.plan-grid article p,.plan-grid article li{font-size:14px}.plan-grid article ul{padding-left:18px}
  .evidence{display:inline-block;padding:3px 7px;margin:2px;border:1px solid color-mix(in srgb,var(--hue) 30%,transparent);font:700 10px ui-monospace,monospace;text-decoration:none}.hypothesis{color:var(--muted)}
  .roadmap{display:grid;grid-template-columns:repeat(3,1fr);gap:0;border:1px solid var(--line)}.roadmap article{padding:28px;border-right:1px solid var(--line)}.roadmap article:last-child{border:0}.roadmap b{font:700 11px ui-monospace,monospace;color:var(--plum)}
  .source{padding:17px 0;border-bottom:1px solid var(--line)}.source b{font:700 11px ui-monospace,monospace;color:var(--plum);margin-right:12px}
  @media(max-width:1180px){.layout{grid-template-columns:minmax(0,1fr)}.toc{display:none}}@media(max-width:760px){.scoreboard,.legal-grid,.channel-grid,.phase-grid,.meta,.plan-grid,.roadmap{grid-template-columns:1fr}.scoreboard div,.meta div,.roadmap article,.plan-grid article{border-right:0;border-bottom:1px solid var(--line)}.vertical-head{grid-template-columns:1fr}table{display:block;max-width:100%;overflow-x:auto}}
</style></head><body>
<header class="mast"><div class="mast-inner"><div class="top"><a href="index.html">HTML Docs / vertical lab</a><span>Private strategy memo · 2026-07-26</span></div><div class="hero"><div class="kicker">25 businesses · one artifact engine</div><h1>Vertical marketing plan.</h1><p class="dek">A portfolio strategy, legal-market expansion, landing-page messaging, acquisition motion, proof ladder, pricing hypothesis, and measurement plan for every concept.</p></div></div></header>
<div class="layout">
  <nav class="toc"><b>Contents</b><a href="#decision">Decision</a><a href="#portfolio">Portfolio</a><a href="#legal">Legal verticals</a><a href="#system">GTM system</a><a href="#measurement">Measurement</a><a href="#cro">CRO launch gate</a><a href="#roadmap">90-day roadmap</a>${ranked.map((v) => `<a href="#${v.slug}">${v.priority}. ${esc(v.brand)}</a>`).join('')}<a href="#sources">Sources</a></nav>
  <main>
    <section id="decision"><div class="label">01 / Executive decision</div><h2>Sell the governed artifact, not the document editor.</h2><div class="callout">The winning vertical has expensive source chaos, an identifiable professional owner, at least one external reviewer, and a durable decision or handoff worth paying to improve.</div>
      <p>The first commercial experiments should be <strong>LossScope</strong>, <strong>ControlRoadmap</strong>, and <strong>LaunchRoom</strong>. They have visible before/after transformations, repeat volume, channel partners, and lower initial compliance burden than health and legal cases.</p>
      <div class="scoreboard"><div><strong>25</strong><span>vertical concepts</span></div><div><strong>6</strong><span>legal-practice wedges</span></div><div><strong>3</strong><span>first-wave pilots</span></div><div><strong>1</strong><span>shared artifact engine</span></div></div>
    </section>
    <section id="portfolio"><div class="label">02 / Portfolio strategy</div><h2>Prioritize proof velocity before total market size.</h2>
      <table><thead><tr><th>Rank</th><th>Concept</th><th>Buyer</th><th>Score</th><th>First proof</th></tr></thead><tbody>${ranked.map((v) => `<tr><td>${v.priority}</td><td><a href="pages/${v.slug}.html"><strong>${esc(v.brand)}</strong></a><br>${esc(v.name)}</td><td>${esc(v.buyer)}</td><td>${v.score}<div class="bar"><i style="width:${v.score}%"></i></div></td><td>${esc(v.proof)}</td></tr>`).join('')}</tbody></table>
      <h3>Scoring model</h3><p>The opportunity score is a directional hypothesis combining document pain, decision value, recurrence, buyer accessibility, review-loop fit, conversion-led MVP feasibility, compliance burden, and competitive density. It is not market size and should be replaced by interview and pilot evidence.</p>
    </section>
    <section id="legal"><div class="label">03 / Legal verticals</div><h2>Legal is promising when counsel owns the judgment.</h2>
      <p>Legal work is rich in documents, evidence, chronology, expert review, client communication, and durable versions. The safest positioning is “professional-controlled evidence and client collaboration,” never “AI lawyer.” The ABA’s AI guidance emphasizes competence, confidentiality, communication, and reasonable fees, so security and professional review are part of the product—not footnotes. <a href="sources.html#S15">S15</a></p>
      <div class="legal-grid">${legal.map((v) => `<article class="panel"><h3><a href="pages/${v.slug}.html">${esc(v.brand)}</a></h3><p>${esc(v.promise)}</p><ul><li><strong>Buyer:</strong> ${esc(v.buyer)}</li><li><strong>Proof:</strong> ${esc(v.proof)}</li><li><strong>Boundary:</strong> ${esc(v.risk)}</li></ul></article>`).join('')}</div>
      <h3>Legal product requirements before live client data</h3>
      <ul><li>Tenant isolation and row-level access controls enabled and verified.</li><li>Matter-level permissions, export, deletion, retention, audit events, and access review.</li><li>Clear model-data handling, subprocessor, and client-consent posture.</li><li>Professional approval state for every analysis or client-facing edition.</li><li>Source citations, uncertainty, and immutable snapshots for generated assertions.</li><li>No public-link defaults, indexing, or cross-matter agent context.</li></ul>
    </section>
    <section id="system"><div class="label">04 / Go-to-market system</div><h2>Run three motions, matched to the artifact.</h2>
      <div class="channel-grid">
        <article class="panel"><h3>Conversion-led</h3><p>Sell a concrete service: “send the old binder/PDF; receive the modern artifact.” Best for franchise manuals, closeout books, inspections, courses, and equipment manuals.</p></article>
        <article class="panel"><h3>Channel-led</h3><p>Give a professional a white-label artifact they can sell downstream. Best for MSPs, consultants, brokers, advocates, care managers, and attorneys.</p></article>
        <article class="panel"><h3>Case-led</h3><p>Charge per matter, claim, implementation, grant, or trip. The artifact’s value is tied to the economic event rather than seats.</p></article>
        <article class="panel"><h3>Review-loop SaaS</h3><p>After concierge proof, productize templates, source extraction, comments, versions, and bounded agent updates as recurring software.</p></article>
      </div>
      <h3>Shared funnel</h3>
      <ol><li><strong>Problem-aware proof:</strong> publish before/after transformations using redacted or fictional source bundles.</li><li><strong>Lead magnet:</strong> convert one real artifact or one difficult chapter at no charge.</li><li><strong>Design-partner pilot:</strong> require a live workflow, named professional reviewer, and success metric.</li><li><strong>Paid repeat:</strong> the proof is a second claim, client, location, matter, or project.</li><li><strong>Channel expansion:</strong> make the professional buyer’s client-facing artifact white-label.</li></ol>
    </section>
    <section id="measurement"><div class="label">05 / Measurement</div><h2>Measure artifact behavior, not page traffic alone.</h2>
      <table><thead><tr><th>Lifecycle</th><th>Required event</th><th>Decision gate</th></tr></thead><tbody>
        <tr><td>Acquisition</td><td><code>vertical_page_viewed</code> with concept and source</td><td>Which buyer message earns qualified pilot requests?</td></tr>
        <tr><td>Intent</td><td><code>pilot_requested</code> with vertical and source artifact type</td><td>At least 10 qualified requests before paid reach.</td></tr>
        <tr><td>Activation</td><td><code>source_bundle_received</code> → <code>artifact_published</code></td><td>Artifact reaches review-ready state inside the promised SLA.</td></tr>
        <tr><td>Collaboration</td><td><code>external_reviewer_opened</code> and <code>comment_created</code></td><td>At least 30% of pilots produce external interaction.</td></tr>
        <tr><td>Value</td><td><code>decision_recorded</code> or <code>revision_published</code></td><td>Artifact changes or accelerates the real workflow.</td></tr>
        <tr><td>Retention</td><td><code>second_artifact_paid</code></td><td>At least three of five completed pilots repeat or subscribe.</td></tr>
      </tbody></table>
      <p>UTM convention: <code>utm_campaign=vertical_lab_&lt;slug&gt;</code>, <code>utm_content=&lt;proof|before_after|lead_magnet&gt;</code>. Keep vertical, buyer role, source format, artifact status, reviewer type, and decision outcome as first-class properties.</p>
    </section>
    <section id="cro"><div class="label">06 / CRO launch gate</div><h2>Do not invent trust to improve a mock-page score.</h2>
      <div class="callout">Representative landing pages scored 69/100 in the installed mechanical CRO audit: 100 for CTA presence, 100 for mobile viewport, 65 for social-proof signals, 60 for a form-free flow, and 20 for trust signals. The low trust score is honest: these are concepts without customers, certifications, or a production privacy posture.</div>
      <h3>Quick wins before sending qualified traffic</h3>
      <ul><li>Connect the hero’s pilot CTA to a vertical-specific, three-field intake: work email, source-artifact type, and role.</li><li>Add a real redacted sample artifact beside the promise so the buyer can judge the output before booking.</li><li>Publish the actual privacy, retention, model-data, and security posture for legal, healthcare, and regulated concepts.</li><li>Replace every hypothetical proof statement with one named pilot result as evidence becomes available.</li></ul>
      <h3>High-impact proof assets</h3>
      <div class="channel-grid"><article class="panel"><h3>Before / after</h3><p>Show the old binder, spreadsheet, or PDF beside the governed live artifact. Measure time-to-understanding with a target buyer.</p></article><article class="panel"><h3>Review-loop replay</h3><p>Demonstrate comments, professional approval, version changes, and the final decision—not just AI generation.</p></article><article class="panel"><h3>Role-specific trust</h3><p>Give economic buyers the workflow result, technical buyers the data-handling facts, and practitioners the exact review controls.</p></article><article class="panel"><h3>Paid repeat</h3><p>The strongest testimonial is a second paid matter, project, or client. Ask for permission to turn that behavior into a case study.</p></article></div>
      <h3>Tests after obvious gaps are fixed</h3>
      <table><thead><tr><th>Hypothesis</th><th>Variant A</th><th>Variant B</th><th>Success metric</th></tr></thead><tbody><tr><td>Artifact-first intent is stronger than generic demo intent.</td><td>See the workflow</td><td>Open a sample artifact</td><td>Qualified pilot starts per visitor</td></tr><tr><td>A concrete conversion offer lowers ambiguity.</td><td>Join the design-partner pilot</td><td>Convert one real document</td><td>Source bundles received per CTA click</td></tr><tr><td>Professional control matters most in regulated work.</td><td>Lead with speed</td><td>Lead with review, citation, and approval</td><td>Qualified conversion by buyer role</td></tr></tbody></table>
    </section>
    <section id="roadmap"><div class="label">07 / 90-day roadmap</div><h2>Three verticals enter. One earns a product roadmap.</h2>
      <div class="roadmap"><article><b>DAYS 1–30 / DISCOVERY</b><h3>Find the live artifact</h3><ul><li>15 interviews per first-wave vertical</li><li>Five real source bundles total</li><li>Three concierge conversions</li><li>Instrument the full review loop</li></ul></article><article><b>DAYS 31–60 / PAYMENT</b><h3>Charge for the repeat</h3><ul><li>One verticalized intake</li><li>One reusable artifact template each</li><li>Five paid pilots</li><li>Two channel-partner tests</li></ul></article><article><b>DAYS 61–90 / COMMIT</b><h3>Choose the wedge</h3><ul><li>At least three repeat payments</li><li>Observed external review</li><li>Measured decision or time impact</li><li>Security and integration plan</li></ul></article></div>
      <h3>Kill criteria</h3><p>Pause a vertical if professionals will not provide a real source bundle, external reviewers do not engage, the artifact cannot demonstrate a decision or time benefit, or the necessary compliance work overwhelms reachable contract value.</p>
    </section>
    ${ranked.map((v, idx) => `
      <section class="vertical" id="${v.slug}" style="--hue:${v.hue}">
        <div class="label">${String(idx + 8).padStart(2, '0')} / Vertical plan · priority ${v.priority}</div>
        <div class="vertical-head"><div><h2>${esc(v.brand)}</h2><p><strong>${esc(v.name)}</strong> — ${esc(v.promise)}</p></div><div class="score">${v.score}</div></div>
        <div class="meta"><div><b>ICP</b>${esc(v.buyer)}</div><div><b>Pricing hypothesis</b>${esc(v.pricing)}</div><div><b>Evidence</b>${citations(v.sources, '')}</div></div>
        <div class="plan-grid">
          <article><h3>Problem and trigger</h3><p>${esc(v.pain)}</p></article>
          <article><h3>Canonical artifact</h3><p>${esc(v.artifact)}</p></article>
          <article><h3>Landing-page message</h3><p><strong>${esc(v.headline)}</strong><br>${esc(v.subhead)}</p></article>
          <article><h3>Design-partner offer</h3><p>${esc(v.lead)}</p></article>
          <article><h3>Primary channel</h3><p>${esc(v.channel)}</p></article>
          <article><h3>First campaign</h3><p>${esc(v.campaign)}</p></article>
          <article><h3>Content engine</h3>${list(v.content)}</article>
          <article><h3>SEO intent</h3>${list(v.keywords)}</article>
          <article><h3>North-star behavior</h3><p>${esc(v.metric)}</p></article>
          <article><h3>Proof required</h3><p>${esc(v.proof)}</p></article>
          <article><h3>Product boundary</h3><p>${esc(v.risk)}</p></article>
          <article><h3>90-day decision</h3><p>Continue only if at least five qualified buyers inspect a real artifact, three complete the workflow, and one pays or brings a second case/project.</p></article>
        </div>
        <p><a href="pages/${v.slug}.html">Open the ${esc(v.brand)} landing-page mock →</a></p>
      </section>`).join('')}
    <section id="sources"><div class="label">Sources</div><h2>Evidence and market signals</h2><p>Claims in the strategy are intentionally narrow. Most revenue, pricing, and channel assertions are hypotheses to validate, while official sources establish the underlying workflow and document burden.</p>${sources.map((s) => `<div class="source"><b>${s.id}</b><a href="${s.url}">${esc(s.title)}</a> — ${esc(s.use)}</div>`).join('')}</section>
  </main>
</div></body></html>`
}

function sourcesPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vertical Lab Sources</title><style>
  :root{--ink:#221b24;--paper:#f4f0e8;--plum:#4e224f;--line:rgba(34,27,36,.17)}*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font-family:"Avenir Next","Segoe UI",system-ui,sans-serif;line-height:1.62}.shell{max-width:1000px;margin:auto;padding:30px 24px 80px}a{color:inherit}.top{display:flex;justify-content:space-between;font-size:12px;text-transform:uppercase;letter-spacing:.1em;padding:10px 0 70px}h1{font-family:"Iowan Old Style",Georgia,serif;font-size:clamp(52px,8vw,96px);line-height:1;letter-spacing:-.05em;margin:0 0 30px}.lede{font-size:22px;max-width:760px}.source{padding:30px 0;border-top:1px solid var(--line);scroll-margin-top:20px}.source b{font:700 12px ui-monospace,monospace;color:var(--plum);letter-spacing:.1em}.source h2{font-family:"Iowan Old Style",Georgia,serif;font-size:31px;margin:12px 0}.source p{margin:5px 0}.meta{color:#6a626d;font-size:13px}</style></head><body><div class="shell"><header class="top"><a href="index.html">HTML Docs / vertical lab</a><a href="marketing-plan.html">Marketing plan</a></header><main><h1>Evidence manifest.</h1><p class="lede">Primary and authoritative workflow sources plus selected first-party competitive signals. Retrieved 2026-07-26.</p>${sources.map((s) => `<section class="source" id="${s.id}"><b>${s.id}</b><h2><a href="${s.url}">${esc(s.title)}</a></h2><p>${esc(s.use)}</p><p class="meta">${esc(s.authority)} · ${esc(s.url)}</p></section>`).join('')}</main></div></body></html>`
}

function readme() {
  return `# HTML Docs vertical concept gallery

Generated 2026-07-26.

- \`index.html\` — gallery and portfolio overview
- \`marketing-plan.html\` — detailed strategy and per-vertical plans
- \`sources.html\` / \`sources.json\` — evidence manifest
- \`pages/*.html\` — 25 self-contained landing-page mocks
- \`generate.mjs\` — deterministic source for the portfolio

All landing pages are concept mocks. They intentionally avoid claims of shipped compliance, integrations, or customer outcomes.

Regenerate with:

\`\`\`bash
node marketing/vertical-concept-gallery-2026-07-26/generate.mjs
\`\`\`
`
}

fs.mkdirSync(pagesDir, { recursive: true })
for (const [index, vertical] of verticals.entries()) {
  fs.writeFileSync(path.join(pagesDir, `${vertical.slug}.html`), landingPage(vertical, index))
}
fs.writeFileSync(path.join(root, 'index.html'), indexPage())
fs.writeFileSync(path.join(root, 'marketing-plan.html'), planPage())
fs.writeFileSync(path.join(root, 'sources.html'), sourcesPage())
fs.writeFileSync(path.join(root, 'sources.json'), JSON.stringify({ generated_at: '2026-07-26', sources }, null, 2) + '\n')
fs.writeFileSync(path.join(root, 'README.md'), readme())

console.log(`Generated ${verticals.length} landing pages plus index, plan, and evidence manifest in ${root}`)
