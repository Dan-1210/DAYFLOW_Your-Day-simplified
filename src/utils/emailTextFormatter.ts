const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201C',
  rdquo: '\u201D',
  sbquo: '\u201A',
  bdquo: '\u201E',
  ndash: '\u2013',
  mdash: '\u2014',
  hellip: '\u2026',
  bull: '\u2022',
  middot: '\u00B7',
  copy: '\u00A9',
  reg: '\u00AE',
  trade: '\u2122',
  deg: '\u00B0',
  plusmn: '\u00B1',
  times: '\u00D7',
  divide: '\u00F7',
  euro: '\u20AC',
  pound: '\u00A3',
  yen: '\u00A5',
  cent: '\u00A2',
  zwnj: '',
  zwj: '',
  lrm: '',
  rlm: '',
  shy: '',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
  hairsp: ' '
};

function decodeNumericCodePoint(num: number): string {
  if (!Number.isFinite(num) || num <= 0 || num > 0x10ffff) return '';
  // Drop C0/C1 control characters except tab/newline
  if ((num < 32 && num !== 9 && num !== 10 && num !== 13) || (num >= 127 && num <= 159)) {
    return '';
  }
  try {
    return String.fromCodePoint(num);
  } catch {
    return '';
  }
}

/**
 * Decodes HTML numeric (decimal & hex) and common named character references
 * cleanly in both browser and Node environments.
 */
export function decodeHtmlEntities(input?: string): string {
  if (!input) return '';

  const decodePass = (str: string) =>
    str.replace(/&(#\d+|#x[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);/g, (full, entity: string) => {
      if (entity.startsWith('#x') || entity.startsWith('#X')) {
        const code = parseInt(entity.slice(2), 16);
        return decodeNumericCodePoint(code);
      }
      if (entity.startsWith('#')) {
        const code = parseInt(entity.slice(1), 10);
        return decodeNumericCodePoint(code);
      }
      const lower = entity.toLowerCase();
      if (lower in NAMED_HTML_ENTITIES) {
        return NAMED_HTML_ENTITIES[lower];
      }
      return full;
    });

  // Two passes handle double-encoded Gmail snippets like &amp;#39; or &amp;amp;
  return decodePass(decodePass(input));
}

/**
 * Removes zero-width, BOM, combining grapheme joiner (&#847;), figure space (&#8199;),
 * and email preheader spacer padding while normalizing exotic spaces to normal spaces.
 */
export function stripInvisibleUnicodeChars(input?: string): string {
  if (!input) return '';
  return input
    // Zero-width, BOM, CGJ (U+034F), soft hyphen, bidi marks, variation selectors, braille blank
    .replace(/[\uFEFF\u034F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u00AD\u061C\u180E\u2800\uFFF9-\uFFFC]/g, '')
    // Exotic spaces (NBSP, figure space U+2007, em/en/thin/narrow spaces) -> regular space
    .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, ' ');
}

function normalizeEmailLineFormatting(text: string): string {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t\f\v]+/g, ' ').trim());

  const cleanedLines: string[] = [];
  let blankStreak = 0;

  for (const line of lines) {
    if (!line) {
      if (cleanedLines.length > 0 && blankStreak === 0) {
        cleanedLines.push('');
      }
      blankStreak++;
      continue;
    }

    // Skip lines that are purely long horizontal divider spam like "--------" or "========" when ultra-long
    if (/^[_\-=*~•·.]{12,}$/.test(line)) {
      continue;
    }

    blankStreak = 0;
    cleanedLines.push(line);
  }

  while (cleanedLines.length > 0 && cleanedLines[cleanedLines.length - 1] === '') {
    cleanedLines.pop();
  }

  return cleanedLines.join('\n');
}

/**
 * Converts raw HTML email markup into clean, well-spaced readable text
 * preserving paragraph breaks, headings, and bullet lists.
 */
export function formatHtmlEmailToReadableText(html?: string): string {
  if (!html) return '';

  let work = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<head[\s\S]*?<\/head>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    // Preserve readable structure from block & line-break elements
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<hr\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|header|footer|h[1-6]|tr|blockquote|table)>/gi, '\n')
    .replace(/<(p|div|h[1-6]|blockquote)[^>]*>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/li>/gi, '\n')
    .replace(/<\/(td|th)>/gi, '  ')
    // Strip all remaining HTML tags
    .replace(/<[^>]+>/g, ' ');

  work = decodeHtmlEntities(work);
  work = stripInvisibleUnicodeChars(work);

  return normalizeEmailLineFormatting(work);
}

/**
 * Cleans plain-text email content: decodes leaked HTML entities, removes invisible
 * preheader padding (&#65279;&#847;&#8199;), and preserves clean paragraph line breaks.
 */
export function formatPlainEmailText(text?: string): string {
  if (!text) return '';
  const decoded = stripInvisibleUnicodeChars(decodeHtmlEntities(text));
  return normalizeEmailLineFormatting(decoded);
}

/**
 * Normalizes any stored or freshly fetched email body for clean UI rendering and AI context.
 */
export function cleanEmailDisplayText(rawBody?: string, fallbackSnippet?: string): string {
  const source = rawBody || fallbackSnippet || '';
  if (!source.trim()) return 'No message content available.';

  const looksLikeHtml = /<(html|body|div|p|br|table|span|a|tr|td|style)\b/i.test(source);
  const formatted = looksLikeHtml
    ? formatHtmlEmailToReadableText(source)
    : formatPlainEmailText(source);

  if (formatted.replace(/[\s\p{P}\p{S}]/gu, '').length > 0) {
    return formatted;
  }

  if (fallbackSnippet) {
    const cleanFallback = formatPlainEmailText(fallbackSnippet);
    if (cleanFallback) return cleanFallback;
  }

  return 'No readable message content available. Open in Gmail to view rich formatting.';
}

/**
 * Cleans Gmail snippets for list cards, deriving from cleaned body if the raw snippet
 * only contained invisible preheader entities.
 */
export function cleanEmailSnippet(rawSnippet?: string, fallbackBody?: string): string {
  const cleanSnippetText = formatPlainEmailText(rawSnippet || '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleanSnippetText.replace(/[\s\p{P}\p{S}]/gu, '').length >= 8) {
    return cleanSnippetText;
  }

  if (fallbackBody) {
    const cleanBodySingleLine = cleanEmailDisplayText(fallbackBody)
      .replace(/\s+/g, ' ')
      .trim();
    if (cleanBodySingleLine) {
      return cleanBodySingleLine.slice(0, 220);
    }
  }

  return cleanSnippetText || 'No message preview available';
}
