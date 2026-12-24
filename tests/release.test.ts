import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const webDir = path.join(root, 'web');
const out = mkdtempSync(path.join(tmpdir(), 'tonspur-release-'));
execFileSync('node', [path.join(root, 'scripts/version-web.mjs'), webDir, out]);
const built = (file: string) => readFileSync(path.join(out, file), 'utf8');

afterAll(() => rmSync(out, { recursive: true, force: true }));

describe('release build', () => {
  it('references the files of one release with one version, otherwise serves them unchanged', () => {
    const version = built('index.html').match(/src="\/app\.js\?v=([0-9a-f]{12})"/)?.[1];
    expect(version).toBeTruthy();
    expect(built('index.html')).toContain(`href="/styles.css?v=${version}"`);
    expect(readdirSync(out).sort()).toEqual(readdirSync(webDir).sort());
    for (const file of readdirSync(webDir)) {
      const text = built(file);
      expect(text.split(`?v=${version}`).join('')).toBe(readFileSync(path.join(webDir, file), 'utf8'));
      if (file.endsWith('.js')) {
        for (const [, spec] of text.matchAll(/from\s+['"](\.\/[^'"]+)['"]/g)) {
          expect(spec).toMatch(new RegExp(`\\.js\\?v=${version}$`));
        }
      }
    }
  });

  it('has a web app manifest rooted at /', () => {
    expect(JSON.parse(built('manifest.json'))).toMatchObject({
      start_url: '/',
      scope: '/',
      display: 'standalone',
    });
    expect(built('index.html')).toContain('href="/manifest.json"');
  });

  it('ships no config.json: the deployment provides it', () => {
    expect(readdirSync(out)).not.toContain('config.json');
  });

  it('keeps the strict Content-Security-Policy', () => {
    const conf = readFileSync(path.join(root, 'nginx.conf'), 'utf8');
    expect(conf).toContain("script-src 'self' https://sdk.scdn.co;");
    expect(conf).toContain('frame-src https://sdk.scdn.co;');
    expect(conf).toContain("connect-src 'self' https://accounts.spotify.com https://api.spotify.com;");
    expect(conf).toContain("media-src 'none';");
  });
});
