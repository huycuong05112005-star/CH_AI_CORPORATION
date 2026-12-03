import path from 'node:path';
import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';

export interface UploadedFilePayload {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

const DISALLOWED_EXTENSIONS = new Set([
  '.exe',
  '.dll',
  '.bat',
  '.cmd',
  '.sh',
  '.ps1',
  '.vbs',
  '.js',
  '.mjs',
  '.cjs',
  '.msi',
  '.com',
  '.scr',
  '.so',
  '.dylib',
  '.jar'
]);

const ALLOWED_EXTENSIONS_BY_MIME: Record<string, string[]> = {
  'text/plain': ['.txt', '.log', '.md'],
  'text/csv': ['.csv'],
  'text/markdown': ['.md', '.markdown'],
  'application/json': ['.json'],
  'application/pdf': ['.pdf'],
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/webp': ['.webp'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx']
};

function hasExecutableSignature(buf: Buffer): boolean {
  if (buf.byteLength >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) {
    return true; // DOS / PE / MZ executable
  }
  if (
    buf.byteLength >= 4 &&
    buf[0] === 0x7f &&
    buf[1] === 0x45 &&
    buf[2] === 0x4c &&
    buf[3] === 0x46
  ) {
    return true; // ELF binary
  }
  if (
    buf.byteLength >= 4 &&
    ((buf[0] === 0xcf && buf[1] === 0xfa && buf[2] === 0xed && buf[3] === 0xfe) ||
      (buf[0] === 0xfe && buf[1] === 0xed && buf[2] === 0xfa && buf[3] === 0xcf))
  ) {
    return true; // Mach-O binary
  }
  if (buf.byteLength >= 2 && buf[0] === 0x23 && buf[1] === 0x21) {
    return true; // Shebang script (#!)
  }
  return false;
}

export function validateUploadedFileContent(
  file: UploadedFilePayload | undefined,
  maxFileSizeBytes: number
): { originalFilename: string; mimeType: string; buffer: Buffer } {
  if (!file || !file.buffer) {
    throw new BadRequestException({
      code: 'FILE_REQUIRED',
      message: 'A multipart file field named "file" is required.'
    });
  }

  if (file.buffer.byteLength === 0) {
    throw new BadRequestException({
      code: 'EMPTY_FILE_NOT_ALLOWED',
      message: 'Empty files are not permitted.'
    });
  }

  if (file.buffer.byteLength > maxFileSizeBytes) {
    throw new PayloadTooLargeException({
      code: 'FILE_TOO_LARGE',
      message: `File exceeds maximum allowed size (${maxFileSizeBytes} bytes).`
    });
  }

  const safeFilename = path.basename(file.originalname || 'attachment').replace(/[\r\n]/g, '_');
  const ext = path.extname(safeFilename).toLowerCase();

  if (DISALLOWED_EXTENSIONS.has(ext)) {
    throw new BadRequestException({
      code: 'EXECUTABLE_FILE_BLOCKED',
      message: `Executable or script file extension "${ext}" is prohibited.`
    });
  }

  if (hasExecutableSignature(file.buffer)) {
    throw new BadRequestException({
      code: 'EXECUTABLE_CONTENT_BLOCKED',
      message: 'Binary executable signatures are prohibited.'
    });
  }

  const mimeType = (file.mimetype || '').split(';')[0]?.trim().toLowerCase() ?? '';
  const allowedExts = ALLOWED_EXTENSIONS_BY_MIME[mimeType];
  if (!allowedExts) {
    throw new BadRequestException({
      code: 'UNSUPPORTED_MIME_TYPE',
      message: `Unsupported MIME type "${mimeType || 'unknown'}".`
    });
  }

  if (!ext || !allowedExts.includes(ext)) {
    throw new BadRequestException({
      code: 'MIME_EXTENSION_MISMATCH',
      message: `File extension "${ext || '(none)'}" does not match declared MIME type "${mimeType}".`
    });
  }

  const buf = file.buffer;

  if (mimeType === 'application/pdf') {
    if (!buf.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
      throw new BadRequestException('Invalid PDF file header signature.');
    }
  } else if (mimeType === 'image/png') {
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (!buf.subarray(0, 8).equals(pngSig)) {
      throw new BadRequestException('Invalid PNG image signature.');
    }
  } else if (mimeType === 'image/jpeg') {
    if (buf.byteLength < 3 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) {
      throw new BadRequestException('Invalid JPEG image signature.');
    }
  } else if (mimeType === 'image/webp') {
    if (
      buf.byteLength < 12 ||
      !buf.subarray(0, 4).equals(Buffer.from('RIFF')) ||
      !buf.subarray(8, 12).equals(Buffer.from('WEBP'))
    ) {
      throw new BadRequestException('Invalid WEBP image signature.');
    }
  } else if (
    mimeType.startsWith('application/vnd.openxmlformats-officedocument.')
  ) {
    if (
      buf.byteLength < 4 ||
      !(buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05))
    ) {
      throw new BadRequestException('Invalid Office OpenXML ZIP archive signature.');
    }
  } else if (mimeType === 'application/json') {
    try {
      const decoded = new TextDecoder('utf-8', { fatal: true }).decode(buf);
      JSON.parse(decoded);
    } catch {
      throw new BadRequestException('Invalid UTF-8 JSON file content.');
    }
  } else {
    // Plain text / CSV / Markdown: disallow NUL bytes and verify valid UTF-8
    if (buf.includes(0x00)) {
      throw new BadRequestException('Binary NUL bytes are not allowed in text files.');
    }
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(buf);
    } catch {
      throw new BadRequestException('Text file must be valid UTF-8.');
    }
  }

  return {
    originalFilename: safeFilename,
    mimeType,
    buffer: buf
  };
}
