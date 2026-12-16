// BARUNA Service Guide (English), CATATAN 2eg. Same ids and order as helpGuide.id.ts;
// keep both in step with the flows that actually run in the application.
import type { GuideTopic } from "./helpGuide.types";

export const GUIDE_EN: GuideTopic[] = [
  {
    id: "akun",
    group: "Account",
    title: "Creating an account, signing in, and forgotten passwords",
    keywords: ["account", "sign up", "register", "sign in", "login", "password", "forgot", "profile"],
    paragraphs: [
      "Create an account on the Sign in page by choosing Register, then enter your name, email, phone number (with country code), and a password of at least 8 characters containing letters and numbers. A new account has the Registered User role.",
      "If you forget your password, choose \"Forgot password?\" on the Sign in page. A link to set a new password is sent to your email and can be used only once. After the password is changed, your other devices are signed out.",
      "Account details can be updated in Account Profile.",
    ],
    link: { to: "/auth", label: "Sign in page" },
  },
  {
    id: "peran",
    group: "Account",
    title: "User roles and role requests",
    keywords: ["role", "roles", "access", "participant", "expert", "trainer", "operator", "reviewer", "verifier", "approver", "publisher", "admin", "role request"],
    paragraphs: [
      "Every account has roles that decide which menus and actions it may use. Registered User comes with a new account. Participant is given automatically once the Participant Form (biodata) is saved. Expert comes from an approved expert application, and Trainer from choosing the Trainer role in that application or from the Trainer Application.",
      "Curation roles (Operator, Reviewer, Verifier, Approver, Publisher) can be requested in Account Profile under Role Requests and are decided by an Admin. Admin and Super Admin cannot be requested.",
      "Operators manage operational data, Reviewers review submissions, Verifiers check correctness and evidence, Approvers approve or reject, and Publishers manage the publication of approved content.",
    ],
    link: { to: "/account/profile", label: "Account Profile" },
  },
  {
    id: "tata-kelola",
    group: "Account",
    title: "Governance principles: approval, reasons, and audit trail",
    keywords: ["approval", "review", "governance", "audit", "version", "reason", "published", "publication", "rules"],
    paragraphs: [
      "Content and data in BARUNA are published only after review and approval. The person who submits something cannot approve it.",
      "Rejections, revision requests, and remedial decisions always include a reason the submitter can read. Every status change and decision is recorded in the audit trail (who, when, and what).",
      "Published content stays published while its revision is reviewed. Approving a revision adds a new version without deleting the history. A Publisher or Admin can temporarily withdraw published content with a reason and publish it again.",
    ],
  },
  {
    id: "academy",
    group: "Academy",
    title: "Training programs and self-paced modules in the Academy",
    keywords: ["academy", "training", "program", "programme", "course", "module", "self-paced", "cohort", "catalog", "class"],
    paragraphs: [
      "The Academy offers two forms of learning. Cohort training programs (Course Offerings) have a schedule, capacity, enrollment period, and may include in-person sessions. Self-paced modules can be studied at the participant's own pace.",
      "Each cohort program is built from an approved Master Course. Master Courses and Course Offerings are created as drafts, reviewed, and approved by another Approver or Admin before they appear in the catalog.",
      "A program page shows the description, schedule, required documents, completion rules, and cost information.",
    ],
    link: { to: "/academy", label: "Academy" },
  },
  {
    id: "pendaftaran",
    group: "Academy",
    title: "Enrolling in a training program",
    keywords: ["enroll", "enrollment", "register", "registration", "apply", "application", "biodata", "documents", "requirements", "revision", "resubmit"],
    paragraphs: [
      "Open the program page in the Academy and choose Enroll in Course. Accounts that are not yet participants are first asked to complete the Participant Form (employee ID, institution, position, and grade), then return to the program page.",
      "If the program requires documents, upload each one as a PDF (up to 10 MB) before applying. Documents are stored privately and can be opened only by their owner and the enrollment managers.",
      "Managers decide applications in Participant Approval: approved (the participant is enrolled immediately), rejected with a reason (the participant may apply again), or revision requested with a note (the participant replaces the documents and chooses Resubmit). An account can have only one active application per program, and applications are accepted only during the enrollment period.",
    ],
    link: { to: "/academy/daftar-peserta", label: "Participant Form" },
  },
  {
    id: "biaya",
    group: "Academy",
    title: "Fees, bills, and proof of payment",
    keywords: ["fee", "fees", "cost", "pay", "payment", "bill", "billing", "price", "free", "paid", "sponsor", "institution", "cost sharing", "proof of payment", "paid in full"],
    paragraphs: [
      "Each program shows its cost arrangement: free for participants (including government-funded programs), paid by the participant, paid by the participant's institution, covered by a sponsor or partner, cost sharing between the participant and another party by a set percentage, or free to learn with a fee only for the certificate. Fee amounts follow the applicable official rates.",
      "For paid programs, managers issue a bill with a unique reference number. Participants see their own bill on the program page and upload proof of payment (PDF up to 10 MB, or JPG/PNG up to 2 MB). Proofs are verified by the managers; if a proof is rejected, the reason is shown and a new proof can be sent.",
      "The learning materials of a paid program open once all bills are paid. Payment does not decide completion: a participant can still pass, and only the certificate waits for payment.",
    ],
  },
  {
    id: "belajar",
    group: "Academy",
    title: "Learning, quizzes, and attendance",
    keywords: ["learning", "study", "materials", "module", "video", "quiz", "exam", "test", "score", "attendance", "session", "reminder", "progress"],
    paragraphs: [
      "Learning materials open only to approved participants. Modules may contain videos, documents, and quizzes. In interactive videos, the video cannot be sped up or skipped, and in-video questions must be answered correctly to continue.",
      "End-of-module quizzes are graded on the server against the pass mark set by the module. Questions and options may be shuffled per participant, and a quiz may have a time limit, an attempt limit, and opening and closing times. Learning progress is saved on the server, so it can be continued on another device.",
      "For programs with sessions, managers record attendance per session (Present, Late, Excused, or Absent), and participants can see it on the program page. The notification bell reminds participants who have not started, have not studied for a while, or whose class is about to close.",
    ],
  },
  {
    id: "kelulusan",
    group: "Academy",
    title: "Completion and certificates",
    keywords: ["completion", "pass", "graduate", "certificate", "remedial", "requirements", "verify", "verification", "authenticity", "certificate number", "QR"],
    paragraphs: [
      "The completion requirements are listed on the program page: all modules finished, the final evaluation submitted when required, and minimum attendance when set (Present and Late count as attended). Participants who meet them enter the Completion Approval queue automatically.",
      "Another Approver or Admin decides: Approve (the participant passes and the certificate is issued) or Request remedial with a reason. For self-paced modules, a participant who passes the quiz checks their identity details and then requests the certificate for approval; managers may ask for the data to be corrected.",
      "Every certificate has a unique number and a QR code. Its authenticity can be checked on the Academy Certification page by entering the certificate number.",
    ],
    link: { to: "/academy/certification", label: "Certificate verification" },
  },
  {
    id: "request-training",
    group: "Academy",
    title: "Request a Training and the TNA",
    keywords: ["request a training", "training request", "propose training", "TNA", "training needs analysis", "needs analysis", "recommendation", "new program"],
    paragraphs: [
      "Institutions or users can propose training through the Request a Training form. While typing the topic, similar BARUNA programs and your own requests still in process are shown; duplicate requests are refused.",
      "An Operator checks completeness (and may ask the requester for corrections), then assigns a reviewer for the substantive review. Similar requests are grouped into one Training Needs Analysis (TNA) containing competency gaps, target participants, priority, and a recommendation: an existing program, a new program, or not feasible, with reasons.",
      "Another Approver or Admin approves or returns the TNA. Requesters follow the status, service deadlines, and BARUNA's recommendation in My Training Requests. When a new program is recommended, it is prepared and the requester is notified when it is approved and when its class opens.",
    ],
    link: { to: "/academy/request-training", label: "Request a Training" },
  },
  {
    id: "knowledge-hub",
    group: "Knowledge Hub",
    title: "Knowledge Hub: content types and search",
    keywords: ["knowledge hub", "publications", "knowledge", "research", "best practices", "videos", "policy briefs", "infographics", "case studies", "toolkits", "learning modules", "download"],
    paragraphs: [
      "The Knowledge Hub gathers curated marine and fisheries knowledge: Publications, Learning Modules, Best Practices, Videos, Policy Briefs, Infographics, Case Studies, and Toolkits.",
      "Content can be searched by keyword, type, topic, language, year, and country through Search. Only approved public content is shown to visitors.",
    ],
    link: { to: "/knowledge-hub", label: "Knowledge Hub" },
  },
  {
    id: "kontribusi",
    group: "Knowledge Hub",
    title: "Contributing to the Knowledge Hub (Contribute Knowledge)",
    keywords: ["contribute", "contribution", "submit resource", "upload", "license", "copyright", "curator", "my contributions", "duplicate"],
    paragraphs: [
      "Signed-in users can send content through Submit a Resource: title, a file or an http(s) link, topic, language, and a statement of rights to the content. Best Practices must complete their six structured sections. You are warned if the title is similar to, or the link the same as, a published item.",
      "Submissions are reviewed by curators, may be returned for revision, and are then decided. Approved content is published with a version number. Track your submissions in My Contributions; updates to published content are also reviewed without withdrawing the version that is live.",
    ],
    link: { to: "/knowledge-hub/submit-resource", label: "Submit a Resource" },
  },
  {
    id: "experts",
    group: "Expert & Trainer",
    title: "Expert directory",
    keywords: ["expert", "experts", "specialist", "directory", "speaker", "expert profile", "facilitation history"],
    paragraphs: [
      "The Experts directory lists marine and fisheries experts who have been verified and approved, with their fields of expertise, institution, and facilitation history. Personal contact details are not shown in the public directory.",
      "To involve an expert as a speaker, facilitator, or in another role, submit an expert request (see the topic Requesting an expert).",
    ],
    link: { to: "/experts", label: "Experts" },
  },
  {
    id: "menjadi-expert",
    group: "Expert & Trainer",
    title: "Becoming an expert and claiming a profile",
    keywords: ["become an expert", "join as an expert", "join", "expert application", "verification", "profile claim", "claim this profile"],
    paragraphs: [
      "Apply through Join as an Expert (Become an Expert): enter your personal details, fields of expertise, experience, and supporting evidence. The application is verified and approved before the profile appears in the directory. If you choose the Trainer role in the application, your account becomes a trainer once approved.",
      "If the managers already created a profile in your name (a profile without an account), claim it through the claim link they send or the Claim this profile button on its page. A claim needs a statement and proof of identity; once approved, your account is linked to that same profile and its history.",
      "Updates to a published expert profile are also reviewed, and the current profile stays published during the review.",
    ],
    link: { to: "/experts/join", label: "Join as an Expert" },
  },
  {
    id: "trainer",
    group: "Expert & Trainer",
    title: "Trainers: qualification, modules, and availability",
    keywords: ["trainer", "instructor", "trainer application", "trainer qualification", "level", "quota", "submit module", "trainer portal", "availability", "leave"],
    paragraphs: [
      "Experts can become trainers through the Trainer Application, which is reviewed by the managers. Each trainer has a level, and each level has a module quota; modules still waiting for review count toward it.",
      "In the Trainer Portal, trainers submit modules (videos up to 50 MB, documents, final quizzes, and in-video questions), follow their review status, and respond to assignments. The module form is saved automatically on the device in use. Modules are published after approval, and revising a module does not withdraw the live version.",
      "Trainers fill in Availability (general status and unavailable dates). An expert who is unavailable on the activity date cannot be proposed for an assignment on that date.",
    ],
    link: { to: "/experts/portal", label: "Trainer Portal" },
  },
  {
    id: "meminta-expert",
    group: "Expert & Trainer",
    title: "Requesting an expert (Expert Assignment)",
    keywords: ["request an expert", "expert request", "assignment", "speaker", "facilitator", "mentor", "technical assistance", "my requests"],
    paragraphs: [
      "Submit a request through Request an Expert. Choose the request type (Speaker, Trainer, Reviewer, Mentor, or Technical Assistance), then fill in the details, such as organization, topic, activity date, and a preferred expert (optional). Requesters receive an acknowledgement, and the managers may ask for more information.",
      "An Operator or Admin proposes one to three candidates with reasons, checking availability and conflicts of interest. Another Approver or Admin approves one candidate. The expert sees the request only after approval, then accepts or declines with a reason; if declined, the managers look for another expert.",
      "When the activity is completed, one facilitation record is added to the expert's profile. Requesters follow the status in My Requests, and every step is notified.",
    ],
    link: { to: "/experts/request", label: "Request an Expert" },
  },
  {
    id: "notifikasi",
    group: "Other",
    title: "Notifications, dashboard, and search",
    keywords: ["notification", "notifications", "bell", "dashboard", "search", "find", "filter"],
    paragraphs: [
      "The notification bell reports every decision on your submissions (approved, rejected, revision requested), bills and payments, completion, assignments, and learning reminders. Most decisions appear immediately without reloading the page.",
      "The dashboard summarises your enrollments, learning progress, submissions that need corrections, and your requests. Site search covers the Academy, Knowledge Hub, Experts, and site pages, with filters for type, topic, language, year, and country.",
    ],
    link: { to: "/notifications", label: "Notifications" },
  },
  {
    id: "menu-lain",
    group: "Other",
    title: "Fellowship & Exchange, Community, Events, and Partnership",
    keywords: ["fellowship", "exchange", "community", "events", "event", "activities", "schedule", "calendar", "webinar", "seminar", "conference", "partnership", "partner", "form"],
    paragraphs: [
      "The Fellowship & Exchange, Community, Events, and Partnership menus provide information on development opportunities, communities of practice, activities, and BARUNA partnerships. The Fellowship & Exchange, Community, and Partnership pages can be updated by managers through the content system; pages published through the content system can also be read by the BARUNA Assistant.",
      "The list of activities in the Events menu (schedule, calendar, and past events) is not yet connected to BARUNA data. The BARUNA Assistant therefore cannot yet name current or upcoming events; please check the Events page directly.",
      "Some pages include forms, for example to register interest. Forms can be sent only by signed-in users, the number of submissions per day is limited, and attached files can be opened only by the sender and the managers.",
    ],
  },
  {
    id: "data-pribadi",
    group: "Other",
    title: "Personal data and security",
    keywords: ["personal data", "privacy", "security", "safe", "documents", "confidential", "files"],
    paragraphs: [
      "Enrollment documents, payment proofs, and form attachments are stored privately. They can be opened only by their owner and authorised managers, through temporary links.",
      "The public directory does not show experts' personal contacts. Participant biodata is used for training administration and certificates. Do not write personal data such as ID or phone numbers in your questions to the BARUNA Assistant.",
    ],
  },
  {
    id: "asisten",
    group: "Other",
    title: "BARUNA Assistant",
    keywords: ["assistant", "chatbot", "AI", "ask", "allowance", "staff", "admin", "contact", "live chat", "help"],
    paragraphs: [
      "The BARUNA Assistant answers questions about BARUNA only from published content and this guide, and always lists its sources. Questions outside BARUNA are not answered.",
      "Answers are generated automatically and may be wrong, so check the sources. Each account has a daily question allowance. Open the assistant from the round button at the bottom right of public pages or from the Assistant page.",
      "To contact BARUNA staff, click the round Chat with staff button at the bottom right, below the Assistant button (when this service is switched on). Staff chat uses the Crisp service and does not require signing in. Do not write passwords or unnecessary personal data in the chat.",
    ],
    link: { to: "/assistant", label: "BARUNA Assistant" },
  },
];
