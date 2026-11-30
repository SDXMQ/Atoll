import { describe, it, expect } from 'vitest';
import { getSafeYoutubeEmbedUrl, sanitizeHttpUrl } from '../src/utils/url';

describe('URL safety utilities (src/utils/url.ts)', () => {
  describe('sanitizeHttpUrl', () => {
    it('allows valid http and https URLs', () => {
      expect(sanitizeHttpUrl('https://example.com/doc.pdf')).toBe('https://example.com/doc.pdf');
      expect(sanitizeHttpUrl('http://localhost:3000/file.pdf')).toBe('http://localhost:3000/file.pdf');
    });

    it('rejects javascript, data, and malformed URLs', () => {
      expect(sanitizeHttpUrl('javascript:alert(1)')).toBeNull();
      expect(sanitizeHttpUrl('JAVASCRIPT:alert(1)')).toBeNull();
      expect(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
      expect(sanitizeHttpUrl('not a url')).toBeNull();
      expect(sanitizeHttpUrl('')).toBeNull();
      expect(sanitizeHttpUrl(undefined)).toBeNull();
    });
  });

  describe('getSafeYoutubeEmbedUrl', () => {
    it('parses standard watch, youtu.be, shorts, and embed URLs', () => {
      expect(getSafeYoutubeEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10')).toBe(
        'https://www.youtube.com/embed/dQw4w9WgXcQ'
      );
      expect(getSafeYoutubeEmbedUrl('https://youtu.be/dQw4w9WgXcQ?si=abc')).toBe(
        'https://www.youtube.com/embed/dQw4w9WgXcQ'
      );
      expect(getSafeYoutubeEmbedUrl('https://m.youtube.com/shorts/dQw4w9WgXcQ')).toBe(
        'https://www.youtube.com/embed/dQw4w9WgXcQ'
      );
      expect(getSafeYoutubeEmbedUrl('https://www.youtube.com/embed/dQw4w9WgXcQ')).toBe(
        'https://www.youtube.com/embed/dQw4w9WgXcQ'
      );
    });

    it('blocks spoofed hostnames, unsafe protocols, and invalid IDs', () => {
      expect(getSafeYoutubeEmbedUrl('https://evil.com/?youtube.com/watch?v=dQw4w9WgXcQ')).toBeNull();
      expect(getSafeYoutubeEmbedUrl('https://notyoutube.com/watch?v=dQw4w9WgXcQ')).toBeNull();
      expect(getSafeYoutubeEmbedUrl('javascript:youtube.com/watch?v=dQw4w9WgXcQ')).toBeNull();
      expect(getSafeYoutubeEmbedUrl('https://www.youtube.com/watch?v=bad/id')).toBeNull();
      expect(getSafeYoutubeEmbedUrl('https://www.youtube.com/watch')).toBeNull();
    });
  });
});
