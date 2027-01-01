import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { withPolicy } from '../../scripts/policy.mjs';

const page = (inside: string) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>A page</title></head><body>${inside}</body></html>`;
const policyOf = (html: string) => html.match(/<meta http-equiv="content-security-policy" content="([^"]*)">/)![1]!;
const part = (html: string, name: string) => policyOf(html).split('; ').find((p) => p.startsWith(`${name} `));
const sum = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

describe('the policy of a page', () => {
  it('stands before anything that could load or run', () => {
    expect(withPolicy(page(''))).toMatch(/^<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="content-security-policy"/);
    expect(() => withPolicy('<html><head></head></html>')).toThrow('no place');
  });

  it('lets in each script of the page by its checksum, and no other', () => {
    const html = withPolicy(page('<script>one("$&")</script><script type="module">\n  two()\n</script><script>one("$&")</script><script type="module" src="/a.js"></script>'));
    expect(part(html, 'script-src')).toBe(`script-src 'self' https://apis.google.com ${sum('one("$&")')} ${sum('\n  two()\n')}`);
    expect(part(withPolicy(page('<script>\r\n  two()\r\n</script>')), 'script-src')).toContain(sum('\n  two()\n')); // browsers read it so
    expect(policyOf(html)).not.toContain('unsafe-eval');
    expect(part(html, 'default-src')).toBe("default-src 'self'");
  });

  it('knows the Firebase project that the site uses, and leaves the pretend one to the tests', () => {
    const [, domain] = readFileSync('src/lib/account/firebase.ts', 'utf8').match(/authDomain: '([^']*)',\n/)!;
    const html = withPolicy(page(''));
    expect(part(html, 'frame-src')).toBe(`frame-src https://${domain}`);
    const talk = ['identitytoolkit', 'securetoken', 'firestore'].map((name) => `${name}.googleapis.com`);
    expect(part(html, 'connect-src')).toBe(`connect-src 'self' https://apis.google.com https://www.google.com/images/cleardot.gif ${talk.map((host) => `https://${host}`).join(' ')}`);
    // only signing in on the real site would show that Firebase has moved one of them
    const firebase = ['auth/dist/esm', 'firestore/dist/lite'].flatMap((dir) => readdirSync(`node_modules/@firebase/${dir}`).filter((name) => name.endsWith('.js')).map((name) => readFileSync(`node_modules/@firebase/${dir}/${name}`, 'utf8')));
    for (const host of talk) expect(firebase.some((code) => code.includes(`"${host}"`) || code.includes(`'${host}'`)), host).toBe(true);
    expect(policyOf(html)).not.toMatch(/127\.0\.0\.1|http:/);
    expect(part(withPolicy(page(''), { pretend: true }), 'frame-src')).toBe('frame-src http://127.0.0.1:9099');
  });
});
