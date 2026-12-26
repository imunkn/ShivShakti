import crypto from 'crypto';

export const MAX_LOGO_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB
export const ALLOWED_LOGO_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'svg']);

/**
 * Parses a single-file multipart/form-data request body without external dependencies.
 */
export function parseMultipartFile(rawBuffer, contentTypeHeader = '', fieldName = 'logo') {
  const match = String(contentTypeHeader).match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!match) {
    throw new Error('Invalid multipart/form-data boundary.');
  }
  const boundary = `--${match[1] || match[2]}`;
  const boundaryBuf = Buffer.from(boundary, 'latin1');

  let pos = rawBuffer.indexOf(boundaryBuf);
  while (pos !== -1) {
    const partStart = pos + boundaryBuf.length + 2; // skip \r\n
    if (partStart >= rawBuffer.length) break;
    const nextPos = rawBuffer.indexOf(boundaryBuf, partStart);
    if (nextPos === -1) break;

    const part = rawBuffer.subarray(partStart, nextPos - 2); // strip trailing \r\n
    const headerEnd = part.indexOf(Buffer.from('\r\n\r\n'));
    if (headerEnd !== -1) {
      const headersStr = part.subarray(0, headerEnd).toString('utf8');
      const bodyBuf = part.subarray(headerEnd + 4);
      const dispMatch = headersStr.match(/name="([^"]+)"/i);
      const fileMatch = headersStr.match(/filename="([^"]*)"/i);
      const typeMatch = headersStr.match(/Content-Type:\s*([^\r\n;]+)/i);

      if (dispMatch && dispMatch[1] === fieldName && fileMatch) {
        return {
          originalName: fileMatch[1] || 'logo',
          declaredMime: (typeMatch ? typeMatch[1] : '').trim().toLowerCase(),
          buffer: bodyBuf,
        };
      }
    }
    pos = nextPos;
  }
  throw new Error('No logo file found in upload payload.');
}

/**
 * Strictly sanitizes SVG markup to prevent XSS (scripts, event handlers, javascript: URIs, foreignObject).
 */
export function sanitizeSvg(svgBuffer) {
  let svg = svgBuffer.toString('utf8').replace(/^\uFEFF/, '').trim();
  if (!/<svg[\s>]/i.test(svg)) {
    throw new Error('Invalid SVG document.');
  }
  // Reject dangerous tags outright
  if (/<script[\s>]|<foreignObject[\s>]|<iframe[\s>]|<object[\s>]|<embed[\s>]/i.test(svg)) {
    throw new Error('SVG contains disallowed active elements (script/foreignObject/iframe).');
  }
  // Strip inline event handlers (onload=, onclick=, etc.) and javascript:/data:text/html URIs
  svg = svg
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript:|data:text\/html|https?:\/\/)[^"]*"|'\s*(?:javascript:|data:text\/html|https?:\/\/)[^']*')/gi, '');

  return Buffer.from(svg, 'utf8');
}

/**
 * Validates actual file magic bytes / structure (not just extension or Content-Type).
 */
export function validateLogoBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Uploaded file is empty.');
  }
  if (buffer.length > MAX_LOGO_SIZE_BYTES) {
    throw new Error('Logo file exceeds the 2 MB maximum size limit.');
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: 'png', mimeType: 'image/png', buffer };
  }

  // JPEG: FF D8 FF
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mimeType: 'image/jpeg', buffer };
  }

  // WEBP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mimeType: 'image/webp', buffer };
  }

  // SVG: text starting with <?xml or <svg
  const head = buffer.subarray(0, 256).toString('utf8').replace(/^\uFEFF/, '').trimStart();
  if (/^(<\?xml[\s\S]*?)?<svg[\s>]/i.test(head)) {
    const cleanSvg = sanitizeSvg(buffer);
    return { ext: 'svg', mimeType: 'image/svg+xml', buffer: cleanSvg };
  }

  throw new Error('Unsupported or invalid image file. Allowed formats: PNG, JPG, JPEG, WEBP, SVG.');
}

export function generateSafeLogoFilename(ext) {
  const safeExt = ALLOWED_LOGO_EXTENSIONS.has(ext) ? ext : 'png';
  return `logo-${crypto.randomUUID()}.${safeExt}`;
}
