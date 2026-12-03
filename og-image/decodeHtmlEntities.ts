const NAMED_ENTITIES: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
};

/**
 * Decodes HTML character references (`&amp;`, `&#39;`, `&#x27;`...) in text.
 * satori-html leaves them in text nodes as is, so without this an Astro
 * component's escaped `{expression}` shows up in the image as `I&#39;ve`.
 */
export function decodeHtmlEntities(text: string): string {
    return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, ref: string) => {
        if (ref[0] === "#") {
            const codePoint = ref[1] === "x" || ref[1] === "X"
                ? parseInt(ref.slice(2), 16)
                : parseInt(ref.slice(1), 10);
            return codePoint <= 0x10FFFF ? String.fromCodePoint(codePoint) : match;
        }
        return NAMED_ENTITIES[ref.toLowerCase()] ?? match;
    });
}
