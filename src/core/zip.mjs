// A small ZIP writer (stored, no compression). Enough for a job folder:
// the only large file is the font, which barely compresses anyway.
//
// Deterministic: fixed timestamps and sorted entries, so the same files make
// the same bytes. File names are UTF-8 (general-purpose flag bit 11), which
// macOS Archive Utility, Windows Explorer and unzip all read.
//
// Pure: no Node, no DOM. Uses only TextEncoder and Uint8Array.

const encoder = new TextEncoder();

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export const toBytes = (content) => (typeof content === "string" ? encoder.encode(content) : content);

// 1980-01-01 00:00, the earliest DOS date.
const DOS_TIME = 0;
const DOS_DATE = (0 << 9) | (1 << 5) | 1;
const LIMIT = 0xffffffff;

/**
 * @param {Map<string, string|Uint8Array>|[string, string|Uint8Array][]} files  path with "/" -> content
 * @returns {Uint8Array}
 */
export function zipFiles(files) {
  const entries = [...files]
    .map(([path, content]) => ({ name: encoder.encode(path), data: toBytes(content), path }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  if (entries.length > 0xffff) throw new RangeError("ZIP に入れるファイルが多すぎます。");

  let size = 22;
  for (const entry of entries) size += 30 + entry.name.length + entry.data.length + 46 + entry.name.length;
  if (size > LIMIT) throw new RangeError("ZIP が大きすぎます（4GB まで）。");

  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  let offset = 0;
  const u16 = (value) => {
    view.setUint16(offset, value, true);
    offset += 2;
  };
  const u32 = (value) => {
    view.setUint32(offset, value, true);
    offset += 4;
  };
  const bytes = (value) => {
    out.set(value, offset);
    offset += value.length;
  };

  const central = [];
  for (const entry of entries) {
    const crc = crc32(entry.data);
    central.push({ ...entry, crc, offset });
    u32(0x04034b50);
    u16(20); // version needed
    u16(0x0800); // UTF-8 names
    u16(0); // stored
    u16(DOS_TIME);
    u16(DOS_DATE);
    u32(crc);
    u32(entry.data.length);
    u32(entry.data.length);
    u16(entry.name.length);
    u16(0);
    bytes(entry.name);
    bytes(entry.data);
  }
  const centralStart = offset;
  for (const entry of central) {
    u32(0x02014b50);
    u16(0x031e); // made by: Unix, spec 3.0
    u16(20);
    u16(0x0800);
    u16(0);
    u16(DOS_TIME);
    u16(DOS_DATE);
    u32(entry.crc);
    u32(entry.data.length);
    u32(entry.data.length);
    u16(entry.name.length);
    u16(0); // extra
    u16(0); // comment
    u16(0); // disk
    u16(0); // internal attributes
    u32(((0o100644 << 16) >>> 0)); // regular file, rw-r--r--
    u32(entry.offset);
    bytes(entry.name);
  }
  const centralSize = offset - centralStart;
  u32(0x06054b50);
  u16(0);
  u16(0);
  u16(central.length);
  u16(central.length);
  u32(centralSize);
  u32(centralStart);
  u16(0);
  return out;
}
