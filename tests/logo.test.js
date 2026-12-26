import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app from '../api/index.js';
import {
  validateLogoBuffer,
  parseMultipartFile,
  generateSafeLogoFilename,
  MAX_LOGO_SIZE_BYTES,
} from '../server/utils/logoValidator.js';

test('validateLogoBuffer accepts valid PNG, JPEG, and WEBP magic bytes', () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  assert.equal(validateLogoBuffer(png).ext, 'png');
  assert.equal(validateLogoBuffer(png).mimeType, 'image/png');

  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  assert.equal(validateLogoBuffer(jpg).ext, 'jpg');
  assert.equal(validateLogoBuffer(jpg).mimeType, 'image/jpeg');

  const webp = Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'latin1');
  assert.equal(validateLogoBuffer(webp).ext, 'webp');
  assert.equal(validateLogoBuffer(webp).mimeType, 'image/webp');
});

test('validateLogoBuffer sanitizes safe SVG and rejects XSS/script SVG', () => {
  const unsafeSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  assert.throws(() => validateLogoBuffer(unsafeSvg), /disallowed active elements/i);

  const eventSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><circle cx="10" cy="10" r="5"/></svg>');
  const clean = validateLogoBuffer(eventSvg);
  assert.equal(clean.ext, 'svg');
  assert.ok(!clean.buffer.toString('utf8').includes('onload'));
});

test('validateLogoBuffer rejects spoofed text files and oversized (>2MB) files', () => {
  const fakePng = Buffer.from('not really a png image');
  assert.throws(() => validateLogoBuffer(fakePng), /Unsupported or invalid/i);

  const oversized = Buffer.alloc(MAX_LOGO_SIZE_BYTES + 1, 0x00);
  oversized[0] = 0x89;
  oversized[1] = 0x50;
  assert.throws(() => validateLogoBuffer(oversized), /2 MB/i);
});

test('parseMultipartFile extracts uploaded file and generateSafeLogoFilename prevents path traversal', () => {
  const boundary = '----TestBoundary123';
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="logo"; filename="../../evil.png"\r\nContent-Type: image/png\r\n\r\n`),
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);

  const parsed = parseMultipartFile(payload, `multipart/form-data; boundary=${boundary}`, 'logo');
  assert.equal(parsed.buffer.length, 8);

  const safeName = generateSafeLogoFilename('png');
  assert.match(safeName, /^logo-[0-9a-f-]+\.png$/);
  assert.ok(!safeName.includes('..'));
});

test('Logo upload and delete endpoints reject unauthenticated requests', async () => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  try {
    const uploadRes = await fetch(`http://127.0.0.1:${port}/api/settings/logo`, { method: 'POST' });
    // Either 401 (when DB connected) or 503 (if no MONGODB_URI in test env) — never 200
    assert.ok([401, 503].includes(uploadRes.status));

    const delRes = await fetch(`http://127.0.0.1:${port}/api/settings/logo`, { method: 'DELETE' });
    assert.ok([401, 503].includes(delRes.status));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
