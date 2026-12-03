import { describe, expect, it } from 'vitest';
import { decodeHtmlEntities } from './decodeHtmlEntities';

describe('decodeHtmlEntities', () => {
    it('decodes the references Astro escapes text with', () => {
        expect(decodeHtmlEntities('I&#39;ve &quot;q&quot; &lt;x&gt; &amp; y')).toBe('I\'ve "q" <x> & y');
    });

    it('decodes hex references', () => {
        expect(decodeHtmlEntities('&#x27;&#X27;')).toBe("''");
    });

    it('decodes only once', () => {
        expect(decodeHtmlEntities('&amp;amp;')).toBe('&amp;');
    });

    it('leaves unknown names and plain text as they are', () => {
        expect(decodeHtmlEntities('&bogus; Q&A')).toBe('&bogus; Q&A');
    });
});
