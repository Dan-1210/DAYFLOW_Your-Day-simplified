export type ServiceType = 'gmail' | 'calendar' | 'drive';

export interface CalendarAttendee {
  name: string;
  email: string;
  avatar?: string;
  self?: boolean;
  organizer?: boolean;
  responseStatus?: 'accepted' | 'declined' | 'tentative' | 'needsAction';
}

export type EventTemporalStatus = 'all_day' | 'upcoming' | 'ongoing' | 'completed';

export interface CalendarEvent {
  id: string;
  title: string;
  dateKey?: string; // YYYY-MM-DD in user's local timezone
  startTime: string; // "HH:MM" (24h local) or "All Day"
  endTime: string;   // "HH:MM" (24h local) or "All Day"
  startIso?: string;
  endIso?: string;
  isAllDay?: boolean;
  durationMinutes?: number;
  durationLabel?: string;
  location?: string;
  meetUrl?: string;
  conferenceId?: string;
  htmlLink?: string;
  description?: string;
  calendarId?: string;
  calendarName?: string;
  attendees: CalendarAttendee[];
  isSharedMeeting?: boolean;
  isConflict?: boolean;
  conflictWithId?: string;
  priority: 'high' | 'medium' | 'low';
  category: 'exec' | 'team' | '1on1' | 'client' | 'deep_work';
  preparationNotes?: string;
  status: 'confirmed' | 'tentative';
  temporalStatus?: EventTemporalStatus;
}

export interface PublicHoliday {
  id: string;
  name: string;
  localName?: string;
  dateKey: string; // YYYY-MM-DD
  countryCode: string;
  countryName: string;
  region?: string;
  source: 'google_calendar' | 'nager_date';
  isNational?: boolean;
}

export interface HolidayPreference {
  countryCode: string;
  countryName: string;
  region?: string;
}

export interface CalendarListEntry {
  id: string;
  summary: string;
  primary?: boolean;
  accessRole?: 'owner' | 'writer' | 'reader' | 'freeBusyReader';
  backgroundColor?: string;
}

export interface TimeSlotSuggestion {
  dateKey: string;
  startTime: string; // HH:MM
  endTime: string;   // HH:MM
  durationMinutes: number;
  score: number;
  reason: string;
}

export interface CalendarProposal {
  id: string;
  actionType: 'create' | 'reschedule' | 'swap';
  eventId?: string;
  calendarId?: string;
  title: string;
  originalDateKey?: string;
  originalStartTime?: string;
  originalEndTime?: string;
  proposedDateKey: string;
  proposedStartTime: string;
  proposedEndTime: string;
  durationMinutes: number;
  location?: string;
  description?: string;
  includeMeet?: boolean;
  inviteeEmails?: string[];
  sendNotifications?: boolean;
  meetUrl?: string;
  reason: string;
  isSharedMeeting: boolean;
  affectedAttendees: CalendarAttendee[];
  attendeeAvailabilityVerified: boolean;
  availabilityNote: string;
  conflictsDetected: CalendarEvent[];
  // For swaps
  swapTargetEventId?: string;
  swapTargetTitle?: string;
  swapTargetOriginalStart?: string;
  swapTargetOriginalEnd?: string;
  swapTargetProposedStart?: string;
  swapTargetProposedEnd?: string;
}

export type EmailCategory = 'priority' | 'urgent_action_reply' | 'spam_suspect';

export interface EmailItem {
  id: string;
  sender: string;
  senderName: string;
  avatar: string;
  subject: string;
  snippet: string;
  body: string;
  receivedAt: string;
  receivedTimestamp?: number;
  localDateKey?: string;
  urgency: 'high' | 'medium' | 'low';
  category: EmailCategory;
  spamLabel?: 'Possible Spam' | 'Potential Phishing' | 'Suspicious Sender';
  spamConfidence?: 'low' | 'medium' | 'high';
  spamIndicators?: string[];
  isRead: boolean;
  isReplied: boolean;
  hasAttachment?: boolean;
  attachmentName?: string;
  attachmentNames?: string[];
  driveLink?: string;
  classificationReason?: string;
  threadId?: string;
  threadMessageCount?: number;
  webLink?: string;
  labels?: string[];
}

export interface ExtractedMeetingSuggestion {
  title: string;
  purpose: string;
  suggestedDateKey: string;
  suggestedStartTime?: string;
  durationMinutes: number;
  participants: { name: string; email: string }[];
  sourceEmailId: string;
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType?: string;
  fileType: 'doc' | 'sheet' | 'slide' | 'pdf' | 'image' | 'other';
  fileTypeLabel?: string;
  lastModified: string;
  modifiedTimestamp?: number;
  modifiedBy: string;
  ownerName?: string;
  ownerEmail?: string;
  ownedByMe?: boolean;
  isSharedDrive?: boolean;
  driveLocationLabel?: 'My Drive' | 'Shared With You' | 'Shared Drive';
  sharingReason?: string;
  avatar: string;
  size: string;
  sharedWithCount: number;
  sharedWithMe?: boolean;
  parentFolderName?: string;
  description?: string;
  aiSummary: string;
  keyPoints: string[];
  contentAnalyzed?: boolean;
  extractedTextPreview?: string;
  webViewLink?: string;
}

export interface DailyTask {
  id: string;
  title: string;
  source: 'email' | 'calendar' | 'drive' | 'manual';
  sourceTitle?: string;
  priority: 'urgent' | 'high' | 'medium' | 'low';
  dueTime: string;
  completed: boolean;
  category: string;
}

export interface ScheduleConflict {
  id: string;
  event1Id: string;
  event2Id: string;
  timeSlot: string;
  event1Title: string;
  event2Title: string;
  explanation: string;
  suggestedResolution: string;
}

export interface DailyBriefing {
  overview: string;
  topPriorities: string[];
  scheduleInsights: string;
  urgentEmailAction: string;
  focusAdvice: string;
  generatedAt?: string;
}

export interface DailySyncContext {
  todayDateKey: string;
  currentTimeStr: string;
  timeZone: string;
  selectedInboxDate: string;
  selectedCalendarDate: string;
  lastSyncTime: string | null;
}

export interface IntegrationAccount {
  service: ServiceType;
  name: string;
  description: string;
  scopes: string[];
  connected: boolean;
  accountEmail?: string;
  lastSync?: string;
  itemCountLabel: string;
}

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

export interface ServiceConnectionState {
  gmail: boolean;
  calendar: boolean;
  drive: boolean;
}

export type VerificationStepStatus = 'pending' | 'checking' | 'connected' | 'error';

export type ServiceVerificationErrorCode =
  | 'UNVERIFIED'
  | 'MISSING_SCOPE'
  | 'TOKEN_EXPIRED'
  | 'TOKEN_REVOKED'
  | 'ORG_POLICY_BLOCKED'
  | 'ACCOUNT_MISMATCH'
  | 'API_ERROR';

export interface ServiceVerificationDetail {
  status: VerificationStepStatus;
  connected: boolean;
  verifiedEmail?: string | null;
  grantedScopes: string[];
  error?: string | null;
  errorCode?: ServiceVerificationErrorCode;
  checkedAt?: string | null;
}

export interface WorkspaceVerificationState {
  overallStatus: 'unverified' | 'verifying' | 'verified' | 'failed';
  allConnected: boolean;
  accountMatches: boolean;
  authenticatedEmail: string | null;
  verifiedGoogleEmail: string | null;
  identity: ServiceVerificationDetail;
  gmail: ServiceVerificationDetail;
  calendar: ServiceVerificationDetail;
  drive: ServiceVerificationDetail;
  failureSummary?: string | null;
  lastVerifiedAt?: string | null;
}

export type ActiveTab = 'dashboard' | 'briefing' | 'inbox' | 'calendar' | 'drive' | 'assistant' | 'settings' | 'admin';
