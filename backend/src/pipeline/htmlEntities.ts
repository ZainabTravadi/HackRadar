const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  ndash: '–',
  mdash: '—',
  hellip: '…',
  copy: '©',
  reg: '®',
  trade: '™',
};

// A single replacement keeps escaped references such as &amp;lt; as literal &lt;.
export function decodeHtmlEntities(value: string): string {
  if (!value) return '';
  return value.replace(/&(?:#(\d+)|#x([0-9a-fA-F]+)|([a-zA-Z][a-zA-Z0-9]+));/gi, (match, dec, hex, named) => {
    if (dec !== undefined || hex !== undefined) {
      const codePoint = dec !== undefined ? Number.parseInt(dec, 10) : Number.parseInt(hex, 16);
      if (!Number.isInteger(codePoint) || codePoint <= 0 || codePoint > 0x10ffff || (codePoint >= 0xd800 && codePoint <= 0xdfff)) {
        return match;
      }
      const isControl = codePoint < 0x20 || (codePoint >= 0x7f && codePoint <= 0x9f);
      if (isControl && ![0x09, 0x0a, 0x0d].includes(codePoint)) {
        return match;
      }
      return String.fromCodePoint(codePoint);
    }

    const entityName = String(named).toLowerCase();
    return Object.hasOwn(NAMED_HTML_ENTITIES, entityName)
      ? NAMED_HTML_ENTITIES[entityName]
      : match;
  });
}
