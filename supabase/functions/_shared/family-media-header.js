export function hasMediaHeader(bytes, mime) {
  const at = (offset, ...pattern) => pattern.every((value, index) => bytes[offset + index] === value);
  const tag = (offset, value) => at(offset, ...Array.from(value, character => character.charCodeAt(0)));
  switch (mime) {
    case 'image/jpeg': return at(0, 0xff, 0xd8, 0xff);
    case 'image/png': return at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case 'image/webp': return tag(0, 'RIFF') && tag(8, 'WEBP');
    case 'audio/wav':
    case 'audio/x-wav': return tag(0, 'RIFF') && tag(8, 'WAVE');
    case 'audio/ogg': return tag(0, 'OggS');
    case 'audio/webm':
    case 'video/webm': return at(0, 0x1a, 0x45, 0xdf, 0xa3);
    case 'audio/mpeg': return tag(0, 'ID3') || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
    case 'audio/aac': return bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0;
    case 'video/quicktime': return ['ftyp', 'moov', 'mdat', 'wide'].some(atom => tag(4, atom));
    case 'audio/mp4':
    case 'video/mp4': return tag(4, 'ftyp');
    default: return false;
  }
}
