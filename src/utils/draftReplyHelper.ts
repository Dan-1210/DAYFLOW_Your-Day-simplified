import { cleanEmailDisplayText, decodeHtmlEntities, stripInvisibleUnicodeChars } from './emailTextFormatter';

export type DraftTone = 'professional' | 'direct' | 'warm';

export interface DraftDirectiveAnalysis {
  wantsLong: boolean;
  wantsShort: boolean;
  wantsBullets: boolean;
  specificCondition: string;
  rawInstruction: string;
}

export function analyzeUserDraftInstructions(userNote?: string): DraftDirectiveAnalysis {
  const raw = (userNote || '').trim();
  if (!raw) {
    return {
      wantsLong: false,
      wantsShort: false,
      wantsBullets: false,
      specificCondition: '',
      rawInstruction: ''
    };
  }

  const wantsLong = /\b(long|longer|detail|detailed|elaborate|expand|comprehensive|thorough|in[- ]?depth|full|extended)\b/i.test(raw);
  const wantsShort = !wantsLong && /\b(short|shorter|brief|concise|quick|minimal|1\s*line|2\s*lines|two\s*lines|one\s*line)\b/i.test(raw);
  const wantsBullets = /\b(bullet|bullets|points|numbered|list|breakdown)\b/i.test(raw);

  // Remove meta length/formatting commands to isolate concrete content conditions (e.g. "ask for Tuesday instead")
  let residual = raw
    .replace(/\b(please\s+)?(make|write|keep|give|generate|draft)\s+(it|this|the\s+reply|the\s+draft|response)?\s*(much\s+|very\s+|a\s+bit\s+|little\s+)?(long|longer|detailed|elaborate|comprehensive|thorough|short|shorter|brief|concise)\b/gi, ' ')
    .replace(/\b(in|use|with)\s+(bullet\s*points?|bullets|numbered\s+list|a\s+list|full\s+detail)\b/gi, ' ')
    .replace(/\b(elaborate\s+more|expand\s+on\s+it|make\s+it\s+long)\b/gi, ' ')
    .replace(/^[\s,;:\-–—]+|[\s,;:\-–—]+$/g, '')
    .replace(/^(and|also|then|to)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (residual.length < 4) {
    residual = '';
  }

  return {
    wantsLong,
    wantsShort,
    wantsBullets,
    specificCondition: residual,
    rawInstruction: raw
  };
}

function extractSubstantiveEmailExcerpt(body?: string, snippet?: string, subject?: string): string {
  const cleaned = cleanEmailDisplayText(body, snippet);
  const lines = cleaned
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => {
      if (l.length < 18) return false;
      if (/^https?:\/\//i.test(l)) return false;
      if (/^(unsubscribe|view in browser|manage preferences|privacy policy|copyright|©)/i.test(l)) return false;
      if (subject && l.toLowerCase() === subject.toLowerCase()) return false;
      return true;
    });

  const joined = lines.slice(0, 3).join(' ').replace(/\s+/g, ' ').trim();
  if (!joined) return '';
  const sentences = joined.split(/(?<=[.!?])\s+/).filter((s) => s.length >= 16);
  return (sentences.slice(0, 2).join(' ') || joined).slice(0, 240);
}

function formatConditionSentence(condition: string, tone: DraftTone): string {
  const trimmed = condition.trim().replace(/[.]+$/, '');
  if (!trimmed) return '';

  // Already starts with first person ("I ...", "We ...")
  if (/^(i|we)\b/i.test(trimmed)) {
    return `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}.`;
  }

  // Starts with imperative "ask ..."
  if (/^ask\s+(about|for|if|whether|to)\s+/i.test(trimmed)) {
    const rest = trimmed.replace(/^ask\s+/i, '');
    return tone === 'direct'
      ? `Could you clarify ${rest.replace(/^about\s+/i, '')}?`
      : `Could you please share more details ${rest.startsWith('if') || rest.startsWith('whether') ? rest : `regarding ${rest.replace(/^(about|for)\s+/i, '')}`}?`;
  }

  if (/^ask\b/i.test(trimmed)) {
    const rest = trimmed.replace(/^ask\s*/i, '');
    return `Could you please confirm ${rest}?`;
  }

  if (/^(politely\s+)?(decline|reject|say no|can't attend|cannot attend)/i.test(trimmed)) {
    const reasonMatch = trimmed.match(/(?:due to|because(?:\s+of)?|since)\s+(.+)$/i);
    const reasonClause = reasonMatch ? ` due to ${reasonMatch[1]}` : '';
    return tone === 'direct'
      ? `Unfortunately, I won't be able to participate${reasonClause}, though I appreciate you reaching out.`
      : `Unfortunately, I will need to decline this opportunity${reasonClause}, though I sincerely appreciate you keeping me informed.`;
  }

  if (/^(accept|confirm|agree)/i.test(trimmed)) {
    const rest = trimmed.replace(/^(accept|confirm|agree)(\s+that|\s+to)?\s*/i, '');
    return rest
      ? `I am happy to confirm ${rest}.`
      : `I am pleased to confirm my participation and proceed as outlined.`;
  }

  if (/^(mention|note|add|include|tell them|state|explain)\s+/i.test(trimmed)) {
    const rest = trimmed.replace(/^(mention|note|add|include|tell them|state|explain)\s+(that\s+)?/i, '');
    return `${tone === 'direct' ? 'Please note:' : 'I also wanted to note that'} ${rest}.`;
  }

  return `Regarding your update, ${trimmed.charAt(0).toLowerCase()}${trimmed.slice(1)}.`;
}

export function buildConditionAwareFallbackDraft(
  email: { senderName?: string; subject?: string; snippet?: string; body?: string },
  tone: DraftTone,
  userNote: string = '',
  signOffName: string = ''
): string {
  const firstName = stripInvisibleUnicodeChars(decodeHtmlEntities(email?.senderName || '')).trim().split(/\s+/)[0] || 'there';
  const cleanSubject = stripInvisibleUnicodeChars(decodeHtmlEntities(email?.subject || 'your message')).trim() || 'your message';
  const excerpt = extractSubstantiveEmailExcerpt(email?.body, email?.snippet, cleanSubject);
  const analysis = analyzeUserDraftInstructions(userNote);
  const conditionSentence = analysis.specificCondition
    ? formatConditionSentence(analysis.specificCondition, tone)
    : '';
  const signature = signOffName ? `\n${signOffName}` : '';

  const contextPhrase = excerpt
    ? ` Specifically, I noted the key details shared (${excerpt.replace(/\.$/, '')}).`
    : '';

  // SHORT mode
  if (analysis.wantsShort) {
    const core = conditionSentence || `I have reviewed "${cleanSubject}" and will follow up shortly.`;
    if (tone === 'direct') {
      return `${firstName} — ${core}${signOffName ? `\n\n— ${signOffName}` : ''}`;
    }
    if (tone === 'warm') {
      return `Hi ${firstName},\n\nThanks for reaching out about "${cleanSubject}"! ${core}\n\nWarmly,${signature}`;
    }
    return `Dear ${firstName},\n\nThank you for your email regarding "${cleanSubject}". ${core}\n\nBest regards,${signature}`;
  }

  // LONG / DETAILED mode (genuinely multi-paragraph & comprehensive across all tones)
  if (analysis.wantsLong) {
    const opening =
      tone === 'direct'
        ? `Hi ${firstName},\n\nThank you for sending over the details regarding "${cleanSubject}". I am writing to provide a thorough response so we can keep everything aligned and moving forward cleanly.`
        : tone === 'warm'
        ? `Hi ${firstName},\n\nI hope you are having a great week! Thank you so much for reaching out and sharing all of the context around "${cleanSubject}". I truly appreciate you keeping me updated.`
        : `Dear ${firstName},\n\nThank you very much for your message regarding "${cleanSubject}". I appreciate the thorough context provided and wanted to share a complete response covering the key points and next steps.`;

    const reviewParagraph = excerpt
      ? `I have carefully reviewed the information outlined in your note — specifically: "${excerpt.replace(/"/g, "'")}". Having these details upfront is very helpful for planning my next steps and ensuring nothing important is overlooked.`
      : `I have carefully reviewed the full details of your message regarding "${cleanSubject}" and noted the key items, timelines, and expectations involved so that everything can be handled smoothly.`;

    const pointsParagraph = analysis.wantsBullets
      ? `To keep things well-organized, here are the main items I am focusing on:\n• Confirmation & Alignment: ${conditionSentence || `Ensuring all requirements and timelines around "${cleanSubject}" are properly accounted for.`}\n• Preparation & Dependencies: Reviewing any supporting materials, prerequisites, or schedule adjustments needed ahead of time.\n• Follow-Up & Coordination: Confirming the exact next milestone and keeping communication open if anything changes.`
      : conditionSentence
      ? `${conditionSentence} Please also let me know if there are any additional materials, prerequisites, or specific deadlines I should keep in mind while preparing on my end so that we remain completely aligned.`
      : `As I organize my schedule and priorities around this, please let me know if there are any specific deadlines, prerequisites, or supporting documents you would like me to review or submit in advance. I want to make sure all details are finalized well ahead of any upcoming milestones.`;

    const closingParagraph =
      tone === 'direct'
        ? `Please reply with any updates or confirmation on your side, and I will act on them promptly.\n\nBest${signOffName ? `,${signature}` : ' regards'}`
        : tone === 'warm'
        ? `Looking forward to hearing back from you whenever convenient, and please don't hesitate to reach out if you'd like to hop on a quick call or clarify anything further!\n\nWarmly${signOffName ? `,${signature}` : ''}`
        : `Please feel free to reach out if any additional clarification is needed from my side. I look forward to your confirmation and next steps.\n\nBest regards${signOffName ? `,${signature}` : ''}`;

    return [opening, reviewParagraph, pointsParagraph, closingParagraph].join('\n\n');
  }

  // STANDARD mode (honors specific conditions + bullet formatting if requested)
  if (tone === 'direct') {
    const bodyLines = [
      `${firstName} — thanks for your note on "${cleanSubject}".`,
      conditionSentence || (excerpt ? `I noted your update (${excerpt.replace(/\.$/, '')}) and am reviewing next steps now.` : `I'm reviewing the details now and will send a concrete update shortly.`),
      analysis.wantsBullets
        ? `• Status: Under review\n• Next step: ${conditionSentence || 'Confirming timeline and final details shortly'}`
        : ''
    ].filter(Boolean);

    return `${bodyLines.join('\n\n')}${signOffName ? `\n\n— ${signOffName}` : ''}`;
  }

  if (tone === 'warm') {
    const middle = conditionSentence
      ? `${conditionSentence}${contextPhrase}`
      : `I've read through your note regarding "${cleanSubject}"${excerpt ? ` and noted the details about ${excerpt.replace(/\.$/, '')}` : ''}. I'll follow up with a full update very soon.`;

    const bulletBlock = analysis.wantsBullets
      ? `\n\n• Topic: ${cleanSubject}\n• Action: ${conditionSentence || 'Reviewing details and following up shortly'}`
      : '';

    return `Hi ${firstName},\n\nHope you're doing well! Thanks so much for reaching out about "${cleanSubject}".\n\n${middle}${bulletBlock}\n\nWarmly,${signature}`;
  }

  // Professional standard
  const profMiddle = conditionSentence
    ? `${conditionSentence}${contextPhrase}`
    : `I have reviewed the information provided${excerpt ? ` regarding ${excerpt.replace(/\.$/, '')}` : ''}, and I will follow up promptly with any required confirmation or next steps.`;

  const profBullets = analysis.wantsBullets
    ? `\n\n• Reference: ${cleanSubject}\n• Next Step: ${conditionSentence || 'Complete review and follow up'}`
    : '';

  return `Dear ${firstName},\n\nThank you for your message regarding "${cleanSubject}".\n\n${profMiddle}${profBullets}\n\nBest regards,${signature}`;
}
