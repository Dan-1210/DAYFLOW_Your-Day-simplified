import { CalendarEvent, EmailItem, DriveFile, DailyTask, ScheduleConflict, DailyBriefing, IntegrationAccount } from '../types/dayflow';

export const INITIAL_BRIEFING: DailyBriefing = {
  overview: "Good morning! You have 5 scheduled meetings today totaling 4.5 hours, alongside 3 high-priority inbox threads awaiting decisions. There is an active calendar conflict at 2:00 PM that needs your attention.",
  topPriorities: [
    "Resolve the 2:00 PM double-booking between 'Sprint 42 Design Review' and 'Quarterly Executive Sync'",
    "Sign off on Sarah Jenkins' Q4 Budget Approval & Contractor extension request before the 11:30 AM deadline",
    "Review updated metrics in 'Series-A Investor Pitch Deck v3' before your 4:00 PM partner call"
  ],
  scheduleInsights: "Your morning has high meeting density from 9:30 AM to 11:30 AM. Protect a 45-minute focus window at 11:30 AM to triage urgent emails before afternoon commitments begin.",
  urgentEmailAction: "Sarah Jenkins (VP Finance) has sent an urgent approval request for contractor extensions. A draft response has been prepared for one-click review.",
  focusAdvice: "Reserve deep analytical work for 11:30 AM - 12:30 PM. Defer minor administrative items to after 5:00 PM.",
  generatedAt: "Updated 8 minutes ago via Gemini 3.8 Flash"
};

export const INITIAL_EVENTS: CalendarEvent[] = [
  {
    id: "evt-1",
    title: "Weekly Leadership Standup",
    startTime: "09:30",
    endTime: "10:15",
    location: "Google Meet",
    meetUrl: "https://meet.google.com/abc-dayflow-xyz",
    attendees: [
      { name: "Alex Chen", email: "alex@company.io", avatar: "AC" },
      { name: "Sarah Jenkins", email: "s.jenkins@company.io", avatar: "SJ" },
      { name: "David Kim", email: "dkim@company.io", avatar: "DK" }
    ],
    priority: "high",
    category: "exec",
    preparationNotes: "Review sprint KPIs and hiring numbers before joining.",
    status: "confirmed"
  },
  {
    id: "evt-2",
    title: "1:1 Sync with Liam Vance (Eng Lead)",
    startTime: "10:30",
    endTime: "11:15",
    location: "Meeting Room Cedar / Meet",
    meetUrl: "https://meet.google.com/eng-sync-1030",
    attendees: [
      { name: "Liam Vance", email: "liam@company.io", avatar: "LV" }
    ],
    priority: "medium",
    category: "1on1",
    preparationNotes: "Discuss cloud migration timeline and Q4 staffing headcount.",
    status: "confirmed"
  },
  {
    id: "evt-3",
    title: "Product Design Review: Design System v2",
    startTime: "14:00",
    endTime: "14:45",
    location: "Design Studio A",
    meetUrl: "https://meet.google.com/des-rev-1400",
    attendees: [
      { name: "Maya Patel", email: "maya@design.co", avatar: "MP" },
      { name: "Kenji Sato", email: "kenji@design.co", avatar: "KS" }
    ],
    isConflict: true,
    conflictWithId: "evt-4",
    priority: "high",
    category: "team",
    preparationNotes: "Figma tokens review. Overlaps with Executive Roadmap Sync!",
    status: "confirmed"
  },
  {
    id: "evt-4",
    title: "Quarterly Executive Roadmap Sync",
    startTime: "14:00",
    endTime: "15:00",
    location: "Boardroom 4B / Meet",
    meetUrl: "https://meet.google.com/board-exec-sync",
    attendees: [
      { name: "Rachel Vance (CEO)", email: "ceo@company.io", avatar: "RV" },
      { name: "Marcus Thorne (CTO)", email: "cto@company.io", avatar: "MT" },
      { name: "Sarah Jenkins (CFO)", email: "cfo@company.io", avatar: "SJ" }
    ],
    isConflict: true,
    conflictWithId: "evt-3",
    priority: "high",
    category: "exec",
    preparationNotes: "MANDATORY attendance: Presentation of Q4 Product milestones.",
    status: "confirmed"
  },
  {
    id: "evt-5",
    title: "Series-A Investor Partner Call",
    startTime: "16:00",
    endTime: "16:45",
    location: "Google Meet",
    meetUrl: "https://meet.google.com/investor-dayflow-partner",
    attendees: [
      { name: "Arthur Pendelton", email: "arthur@vcfund.com", avatar: "AP" },
      { name: "Clara Hughes", email: "clara@vcfund.com", avatar: "CH" }
    ],
    priority: "high",
    category: "client",
    preparationNotes: "Walk through slide 14 on ARR growth and enterprise pipeline.",
    status: "confirmed"
  }
];

export const INITIAL_CONFLICTS: ScheduleConflict[] = [
  {
    id: "conf-1",
    event1Id: "evt-3",
    event2Id: "evt-4",
    timeSlot: "02:00 PM – 02:45 PM",
    event1Title: "Product Design Review",
    event2Title: "Quarterly Executive Roadmap Sync",
    explanation: "Two high-priority sessions are scheduled for the exact same 2:00 PM slot. The Executive Sync requires mandatory attendance with leadership.",
    suggestedResolution: "Delegate the Design Review to Liam Vance or reschedule Design Review to 3:15 PM (open slot)."
  }
];

export const INITIAL_EMAILS: EmailItem[] = [
  {
    id: "mail-1",
    sender: "s.jenkins@company.io",
    senderName: "Sarah Jenkins",
    avatar: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&auto=format&fit=crop&q=80",
    subject: "URGENT: Q4 Budget Approval & Contractor Extensions",
    snippet: "Alex, we need your sign-off on the 3 engineering contractor contract renewals before the 11:30 AM finance batch cutoff today...",
    body: "Hi Alex,\n\nI need your official approval on the three senior frontend contractor contract extensions (Liam's squad) before our 11:30 AM finance batch cutoff today.\n\nThe revised rate sheet is attached in Drive: 'Q4 Contractor Rates Final.xlsx'. The total impact is $38,000 against our buffer pool, which is well within our revised burn model.\n\nCould you please hit reply with your confirmation so payroll can lock this in for month-end?\n\nThanks,\nSarah Jenkins\nVP Finance & Ops",
    receivedAt: "Today, 08:14 AM",
    urgency: "high",
    category: "urgent_action_reply",
    classificationReason: "Contract extensions require sign-off before 11:30 AM finance batch cutoff today.",
    isRead: false,
    isReplied: false,
    hasAttachment: true,
    attachmentName: "Q4 Contractor Rates Final.xlsx",
    driveLink: "https://drive.google.com/file/d/demo-contractor-rates",
    webLink: "https://mail.google.com/mail/u/0/#inbox"
  },
  {
    id: "mail-2",
    sender: "elena.r@enterpriseclient.com",
    senderName: "Elena Rostova",
    avatar: "https://images.unsplash.com/photo-1580489944761-15a19d654956?w=150&auto=format&fit=crop&q=80",
    subject: "Enterprise Contract Terms & SLA Amendment",
    snippet: "Following up on yesterday's legal review. Our General Counsel approved clause 4.2 with the 99.95% availability tier...",
    body: "Hi Alex,\n\nGreat news — our General Counsel reviewed your redline comments and approved Section 4.2 regarding the 99.95% uptime SLA.\n\nWe are ready to execute the master service agreement. Could you confirm if your legal team needs another pass or if we can send the DocuSign link to your inbox by 2 PM?\n\nBest regards,\nElena Rostova\nHead of Enterprise Procurement",
    receivedAt: "Today, 07:45 AM",
    urgency: "medium",
    category: "urgent_action_reply",
    classificationReason: "Direct confirmation requested whether legal team needs another pass before sending DocuSign.",
    isRead: true,
    isReplied: false,
    hasAttachment: false,
    webLink: "https://mail.google.com/mail/u/0/#inbox"
  },
  {
    id: "mail-3",
    sender: "marcus.t@company.io",
    senderName: "Marcus Thorne (CTO)",
    avatar: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80",
    subject: "Feedback requested: API Architecture Migration spec",
    snippet: "I added comments on the database partitioning chapter in Google Docs. Take a quick look before our sync with Liam...",
    body: "Hey Alex,\n\nI left several inline comments on 'Database Partitioning Architecture Spec' on Drive.\n\nMain takeaway: I suggest we migrate user sessions to Redis Cluster first before moving the billing microservices. Let me know your thoughts before our 10:30 sync.\n\nMarcus",
    receivedAt: "Yesterday, 06:12 PM",
    urgency: "medium",
    category: "urgent_action_reply",
    classificationReason: "Direct feedback requested on database partitioning spec before team sync.",
    isRead: true,
    isReplied: false,
    hasAttachment: false,
    driveLink: "https://docs.google.com/document/d/demo-db-spec",
    webLink: "https://mail.google.com/mail/u/0/#inbox"
  },
  {
    id: "mail-4",
    sender: "notifications@github.com",
    senderName: "GitHub DevOps",
    avatar: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=150&auto=format&fit=crop&q=80",
    subject: "[Security Alert] Dependency audit clean for v2.4 deployment",
    snippet: "All 18 automated security tests passed on staging branch. Ready for production release tag...",
    body: "Automated report for main branch:\n- Zero high or critical vulnerabilities found.\n- 18 security suites validated.\n- Ready for staging deployment tag v2.4.0.",
    receivedAt: "Today, 06:00 AM",
    urgency: "low",
    category: "priority",
    classificationReason: "Legitimate automated CI/CD dependency report confirming all tests passed; included in All Priority.",
    isRead: true,
    isReplied: true,
    hasAttachment: false,
    webLink: "https://mail.google.com/mail/u/0/#inbox"
  },
  {
    id: "mail-5",
    sender: "security-notice@paypa1-support-verify.com",
    senderName: "PayPal Billing Security",
    avatar: "https://ui-avatars.com/api/?name=PS&background=ef4444&color=fff",
    subject: "URGENT: Verify your password immediately to avoid suspension",
    snippet: "Unusual activity detected. Click bit.ly/verify-acct-now and enter your password and OTP within 24 hours...",
    body: "Dear Customer,\n\nYour account will be suspended unless you verify your password and confirm your OTP at bit.ly/verify-acct-now immediately.",
    receivedAt: "Today, 05:30 AM",
    urgency: "low",
    category: "spam_suspect",
    spamLabel: "Potential Phishing",
    spamConfidence: "high",
    spamIndicators: [
      "Display name references \"paypal\" but sender domain is \"paypa1-support-verify.com\".",
      "Contains high-risk phishing phrase (\"verify your password\") and shortened URL."
    ],
    classificationReason: "Potential Phishing (high confidence): Impersonates PayPal from lookalike domain with credential/OTP trap.",
    isRead: false,
    isReplied: false,
    hasAttachment: false,
    webLink: "https://mail.google.com/mail/u/0/#inbox"
  }
];

export const INITIAL_DRIVE_FILES: DriveFile[] = [
  {
    id: "drive-1",
    name: "Series-A Investor Pitch Deck v3.2",
    fileType: "slide",
    fileTypeLabel: "Google Slides",
    lastModified: "Today at 08:05 AM",
    modifiedBy: "Sarah Jenkins",
    ownerName: "Alex Chen",
    ownerEmail: "alex@company.io",
    ownedByMe: true,
    driveLocationLabel: "My Drive",
    sharingReason: "Owned by your account in My Drive (shared with team).",
    parentFolderName: "Fundraising",
    avatar: "SJ",
    size: "14.2 MB",
    sharedWithCount: 8,
    aiSummary: "Updated slide 14 with Q3 audited revenues ($1.4M ARR, +140% YoY growth) and clarified enterprise customer retention metrics.",
    keyPoints: [
      "Gross margin increased to 78.4%",
      "Enterprise net retention rate highlighted at 128%",
      "Slide 18 now contains customer logos including FinTech Global"
    ],
    webViewLink: "https://docs.google.com/presentation/d/demo-pitch-deck"
  },
  {
    id: "drive-2",
    name: "Q4 Contractor Rates & Budget Allocation.xlsx",
    fileType: "sheet",
    fileTypeLabel: "Excel Spreadsheet",
    lastModified: "Today at 07:50 AM",
    modifiedBy: "Sarah Jenkins",
    ownerName: "Sarah Jenkins",
    ownerEmail: "s.jenkins@company.io",
    ownedByMe: false,
    sharedWithMe: true,
    driveLocationLabel: "Shared With You",
    sharingReason: "Shared directly with your account by Sarah Jenkins (Owner: Sarah Jenkins).",
    parentFolderName: "Shared With Me",
    avatar: "SJ",
    size: "3.4 MB",
    sharedWithCount: 4,
    aiSummary: "Detailed financial model covering 3 senior engineering contractor extensions through Q1 2027. Net impact $38,000, under threshold.",
    keyPoints: [
      "3 contractors across Platform & Frontend teams",
      "Hourly rate average: $115/hr",
      "Requires executive approval before 11:30 AM cutoff"
    ],
    webViewLink: "https://docs.google.com/spreadsheets/d/demo-budget-sheet"
  },
  {
    id: "drive-3",
    name: "Database Partitioning Architecture Spec v1.4",
    fileType: "doc",
    fileTypeLabel: "Google Doc",
    lastModified: "Yesterday at 05:40 PM",
    modifiedBy: "Marcus Thorne",
    ownerName: "Engineering Shared Drive",
    ownedByMe: false,
    isSharedDrive: true,
    driveLocationLabel: "Shared Drive",
    sharingReason: "Accessible through your Engineering Shared Drive.",
    parentFolderName: "Architecture Specs",
    avatar: "MT",
    size: "820 KB",
    sharedWithCount: 12,
    aiSummary: "Technical architecture specification outlining migration to distributed Postgres sharding with Redis caching for user sessions.",
    keyPoints: [
      "Phased rollout planned for early Q1",
      "Marcus added 4 architectural review comments on failover clusters",
      "Expected to reduce p99 query latency from 180ms to 24ms"
    ],
    webViewLink: "https://docs.google.com/document/d/demo-arch-spec"
  },
  {
    id: "drive-4",
    name: "Enterprise Master Services Agreement - Clean",
    fileType: "pdf",
    fileTypeLabel: "PDF Document",
    lastModified: "Nov 7, 2026",
    modifiedBy: "Legal Ops",
    ownerName: "Legal Ops",
    ownedByMe: false,
    sharedWithMe: true,
    driveLocationLabel: "Shared With You",
    sharingReason: "Shared directly with your account by Legal Ops.",
    parentFolderName: "Enterprise Contracts",
    avatar: "LO",
    size: "1.1 MB",
    sharedWithCount: 3,
    aiSummary: "Master contract for Elena Rostova's enterprise account with revised uptime SLA (99.95%) and standard indemnification terms.",
    keyPoints: [
      "Annual recurring contract value: $96,000",
      "Payment terms: Net-30",
      "Ready for final signature upon mutual email confirmation"
    ],
    webViewLink: "https://drive.google.com/file/d/demo-contract-pdf"
  }
];

export const INITIAL_TASKS: DailyTask[] = [
  {
    id: "task-1",
    title: "Confirm Sarah Jenkins' Q4 Contractor Budget sign-off",
    source: "email",
    sourceTitle: "From Sarah Jenkins email",
    priority: "urgent",
    dueTime: "11:30 AM",
    completed: false,
    category: "Finance"
  },
  {
    id: "task-2",
    title: "Resolve 2:00 PM calendar clash (Design Review vs Exec Sync)",
    source: "calendar",
    sourceTitle: "From Google Calendar conflict",
    priority: "urgent",
    dueTime: "01:30 PM",
    completed: false,
    category: "Schedule"
  },
  {
    id: "task-3",
    title: "Review slide 14 changes in Series-A Pitch Deck on Drive",
    source: "drive",
    sourceTitle: "Google Slides v3.2",
    priority: "high",
    dueTime: "03:45 PM",
    completed: false,
    category: "Fundraising"
  },
  {
    id: "task-4",
    title: "Reply to Elena Rostova confirming DocuSign readiness",
    source: "email",
    sourceTitle: "From Elena Rostova email",
    priority: "medium",
    dueTime: "02:00 PM",
    completed: false,
    category: "Sales"
  },
  {
    id: "task-5",
    title: "Prepare talking points for 1:1 sync with Liam Vance",
    source: "calendar",
    sourceTitle: "From 10:30 AM meeting",
    priority: "medium",
    dueTime: "10:15 AM",
    completed: true,
    category: "Leadership"
  }
];

export const INTEGRATION_ACCOUNTS: IntegrationAccount[] = [
  {
    service: 'gmail',
    name: 'Gmail',
    description: 'Scans priority threads, urgent action items, and unread replies requiring your decision.',
    scopes: [
      'https://www.googleapis.com/auth/gmail.readonly'
    ],
    connected: true,
    accountEmail: 'alex.director@company.io',
    lastSync: 'Synced 3 mins ago',
    itemCountLabel: '3 urgent threads'
  },
  {
    service: 'calendar',
    name: 'Google Calendar',
    description: 'Syncs daily schedule, checks real-time meeting conflicts, and prepares Google Meet links.',
    scopes: [
      'https://www.googleapis.com/auth/calendar.events.readonly',
      'https://www.googleapis.com/auth/calendar.events',
      'https://www.googleapis.com/auth/calendar.readonly'
    ],
    connected: true,
    accountEmail: 'alex.director@company.io',
    lastSync: 'Synced 2 mins ago',
    itemCountLabel: '5 meetings today'
  },
  {
    service: 'drive',
    name: 'Google Drive',
    description: 'Tracks recently modified Docs, Sheets & Slides with instant AI executive summaries.',
    scopes: [
      'https://www.googleapis.com/auth/drive.readonly'
    ],
    connected: true,
    accountEmail: 'alex.director@company.io',
    lastSync: 'Synced 5 mins ago',
    itemCountLabel: '4 modified docs'
  }
];
