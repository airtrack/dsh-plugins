import fs from 'node:fs/promises';
import { isIsoBmffExt, isMatroskaExt } from '../fs/mediaTypes.js';

export interface VideoTrackInfo {
  fourcc: string;
  codecName: string;
  codecString: string;
  /** Alternative hvc1 codec string when source uses hev1 and has hvcC metadata. */
  hvc1CompatCodecString?: string;
  width?: number;
  height?: number;
  bitDepth?: number;
  profile?: string;
}

export interface AudioTrackInfo {
  fourcc: string;
  codecName: string;
  codecString: string;
  channels?: number;
  sampleRate?: number;
}

export interface MediaProbeResult {
  probed: boolean;
  format: 'isobmff' | 'matroska' | 'unknown';
  majorBrand?: string;
  durationSeconds?: number;
  width?: number;
  height?: number;
  fastStart?: boolean;
  videoTracks: VideoTrackInfo[];
  audioTracks: AudioTrackInfo[];
  /** Absolute file byte offsets of 4-byte "hev1" sample entry types that can be losslessly patched to "hvc1". */
  hev1PatchOffsets: number[];
}

interface BoxHeader {
  type: string;
  offset: number;
  size: number;
  headerSize: number;
}

const MAX_MOOV_BYTES = 32 * 1024 * 1024; // 32 MiB safety cap for reading moov atom
const MAX_MKV_SCAN_BYTES = 512 * 1024; // 512 KiB head scan for Matroska/WebM CodecIDs

function readAscii(buf: Buffer, start: number, end: number): string {
  return buf.subarray(start, end).toString('ascii');
}

function hex2(n: number): string {
  return (n & 0xff).toString(16).padStart(2, '0');
}

function reverseBits32(n: number): number {
  let v = n >>> 0;
  let r = 0;
  for (let i = 0; i < 32; i += 1) {
    r = ((r << 1) | (v & 1)) >>> 0;
    v >>>= 1;
  }
  return r >>> 0;
}

function readBoxHeaderFromBuffer(buf: Buffer, offset: number, limit: number): BoxHeader | null {
  if (offset + 8 > limit) return null;
  const size32 = buf.readUInt32BE(offset);
  const type = readAscii(buf, offset + 4, offset + 8);
  let headerSize = 8;
  let size = size32;

  if (size32 === 1) {
    if (offset + 16 > limit) return null;
    const size64 = Number(buf.readBigUInt64BE(offset + 8));
    headerSize = 16;
    size = size64;
  } else if (size32 === 0) {
    size = limit - offset;
  }

  if (!Number.isFinite(size) || size < headerSize || offset + size > limit) {
    return null;
  }
  return { type, offset, size, headerSize };
}

function findChildBoxes(buf: Buffer, start: number, end: number): BoxHeader[] {
  const boxes: BoxHeader[] = [];
  let cursor = start;
  while (cursor + 8 <= end) {
    const box = readBoxHeaderFromBuffer(buf, cursor, end);
    if (!box) break;
    boxes.push(box);
    cursor += box.size;
  }
  return boxes;
}

function parseMvhdDuration(buf: Buffer, box: BoxHeader): number | undefined {
  const bodyStart = box.offset + box.headerSize;
  const bodyEnd = box.offset + box.size;
  if (bodyStart + 4 > bodyEnd) return undefined;
  const version = buf[bodyStart]!;
  if (version === 0) {
    if (bodyStart + 20 > bodyEnd) return undefined;
    const timescale = buf.readUInt32BE(bodyStart + 12);
    const duration = buf.readUInt32BE(bodyStart + 16);
    if (timescale > 0 && duration !== 0xffffffff) {
      return duration / timescale;
    }
  } else if (version === 1) {
    if (bodyStart + 32 > bodyEnd) return undefined;
    const timescale = buf.readUInt32BE(bodyStart + 20);
    const duration = Number(buf.readBigUInt64BE(bodyStart + 24));
    if (timescale > 0 && Number.isFinite(duration)) {
      return duration / timescale;
    }
  }
  return undefined;
}

function parseHvcCCodecString(
  fourcc: string,
  payload: Buffer,
): { codecString: string; hvc1CompatCodecString?: string; bitDepth?: number; profile?: string } {
  if (payload.length < 13) {
    return {
      codecString: `${fourcc}.1.6.L93.B0`,
      hvc1CompatCodecString: fourcc === 'hev1' ? 'hvc1.1.6.L93.B0' : undefined,
    };
  }

  const b1 = payload[1]!;
  const profileSpaceCode = (b1 >> 6) & 0x03;
  const profileSpace = ['', 'A', 'B', 'C'][profileSpaceCode] ?? '';
  const tierFlag = ((b1 >> 5) & 0x01) === 1 ? 'H' : 'L';
  const profileIdc = b1 & 0x1f;

  const compatFlags = payload.readUInt32BE(2);
  const reversedCompat = reverseBits32(compatFlags);
  const compatHex = reversedCompat.toString(16).toUpperCase();

  const levelIdc = payload[12]!;

  // Constraint indicator flags: 6 bytes at offset 6..11, omit trailing zero bytes.
  const constraintBytes: number[] = [];
  for (let i = 6; i < 12; i += 1) {
    constraintBytes.push(payload[i]!);
  }
  while (constraintBytes.length > 1 && constraintBytes[constraintBytes.length - 1] === 0) {
    constraintBytes.pop();
  }
  const constraints = constraintBytes.map((b) => b.toString(16).toUpperCase()).join('.');

  const suffix = `${profileSpace}${profileIdc}.${compatHex}.${tierFlag}${levelIdc}.${constraints}`;
  const bitDepth =
    payload.length >= 18 ? (payload[17]! & 0x07) + 8 : profileIdc === 2 ? 10 : undefined;

  const profileName =
    profileIdc === 1
      ? 'Main'
      : profileIdc === 2
        ? 'Main 10'
        : profileIdc === 4
          ? 'Format Range'
          : undefined;

  return {
    codecString: `${fourcc}.${suffix}`,
    hvc1CompatCodecString: fourcc === 'hev1' ? `hvc1.${suffix}` : undefined,
    bitDepth,
    profile: profileName,
  };
}

function parseAv1CCodecString(payload: Buffer): {
  codecString: string;
  bitDepth: number;
  profile: string;
} {
  if (payload.length < 4) {
    return { codecString: 'av01.0.04M.08', bitDepth: 8, profile: 'Main' };
  }
  const b1 = payload[1]!;
  const seqProfile = (b1 >> 5) & 0x07;
  const seqLevelIdx0 = b1 & 0x1f;
  const b2 = payload[2]!;
  const seqTier0 = ((b2 >> 7) & 0x01) === 1 ? 'H' : 'M';
  const highBitdepth = ((b2 >> 6) & 0x01) === 1;
  const twelveBit = ((b2 >> 5) & 0x01) === 1;
  const bitDepth = highBitdepth ? (twelveBit ? 12 : 10) : 8;

  const levelStr = String(seqLevelIdx0).padStart(2, '0');
  const depthStr = String(bitDepth).padStart(2, '0');
  const profileName =
    seqProfile === 0 ? 'Main' : seqProfile === 1 ? 'High' : seqProfile === 2 ? 'Professional' : '';

  return {
    codecString: `av01.${seqProfile}.${levelStr}${seqTier0}.${depthStr}`,
    bitDepth,
    profile: profileName || `Profile ${seqProfile}`,
  };
}

function parseAvcCCodecString(
  fourcc: string,
  payload: Buffer,
): { codecString: string; profile?: string } {
  if (payload.length < 4) {
    return { codecString: `${fourcc}.640028` };
  }
  const profileIdc = payload[1]!;
  const compat = payload[2]!;
  const levelIdc = payload[3]!;
  const profileName =
    profileIdc === 0x42
      ? 'Baseline'
      : profileIdc === 0x4d
        ? 'Main'
        : profileIdc === 0x64
          ? 'High'
          : profileIdc === 0x6e
            ? 'High 10'
            : undefined;
  return {
    codecString: `${fourcc}.${hex2(profileIdc)}${hex2(compat)}${hex2(levelIdc)}`,
    profile: profileName,
  };
}

function parseVpcCCodecString(payload: Buffer): { codecString: string; bitDepth?: number } {
  // vpcC is a FullBox (4 bytes version + flags before payload)
  if (payload.length < 7) {
    return { codecString: 'vp09.00.10.08' };
  }
  const profile = String(payload[4]!).padStart(2, '0');
  const level = String(payload[5]!).padStart(2, '0');
  const bitDepth = (payload[6]! >> 4) & 0x0f;
  const depthStr = String(bitDepth || 8).padStart(2, '0');
  return {
    codecString: `vp09.${profile}.${level}.${depthStr}`,
    bitDepth: bitDepth || 8,
  };
}

function readDescriptorLength(buf: Buffer, offset: number, end: number): { length: number; nextOffset: number } | null {
  let length = 0;
  let pos = offset;
  for (let i = 0; i < 4 && pos < end; i += 1) {
    const byte = buf[pos++]!;
    length = (length << 7) | (byte & 0x7f);
    if ((byte & 0x80) === 0) {
      return { length, nextOffset: pos };
    }
  }
  return null;
}

function parseEsdsCodec(payload: Buffer): { codecName: string; codecString: string } {
  // esds is a FullBox (4 bytes version/flags)
  let pos = 4;
  const end = payload.length;
  let objectTypeIndication: number | undefined;
  let audioObjectType: number | undefined;

  while (pos + 2 < end) {
    const tag = payload[pos++]!;
    const lenInfo = readDescriptorLength(payload, pos, end);
    if (!lenInfo) break;
    pos = lenInfo.nextOffset;

    if (tag === 0x03) {
      // ES_Descriptor: skip ES_ID (2 bytes) + flags (1 byte) + optional fields
      if (pos + 3 > end) break;
      const flags = payload[pos + 2]!;
      pos += 3;
      if (flags & 0x80) pos += 2; // streamDependenceFlag
      if (flags & 0x40 && pos < end) pos += 1 + payload[pos]!; // URL_Flag
      if (flags & 0x20) pos += 2; // OCRstreamFlag
    } else if (tag === 0x04) {
      // DecoderConfigDescriptor
      if (pos + 13 > end) break;
      objectTypeIndication = payload[pos]!;
      pos += 13;
    } else if (tag === 0x05) {
      // DecoderSpecificInfo
      if (pos < end) {
        const firstByte = payload[pos]!;
        let aot = (firstByte >> 3) & 0x1f;
        if (aot === 31 && pos + 1 < end) {
          aot = 32 + (((firstByte & 0x07) << 3) | ((payload[pos + 1]! >> 5) & 0x07));
        }
        audioObjectType = aot;
      }
      break;
    } else {
      pos += lenInfo.length;
    }
  }

  if (objectTypeIndication === 0x6b || objectTypeIndication === 0x69) {
    return { codecName: 'MP3', codecString: 'mp4a.40.34' };
  }
  if (objectTypeIndication === 0x40) {
    const aot = audioObjectType && audioObjectType > 0 ? audioObjectType : 2;
    const name = aot === 5 ? 'HE-AAC' : aot === 29 ? 'HE-AACv2' : 'AAC';
    return { codecName: name, codecString: `mp4a.40.${aot}` };
  }
  return { codecName: 'AAC', codecString: 'mp4a.40.2' };
}

function parseVisualSampleEntry(
  buf: Buffer,
  entry: BoxHeader,
  moovFileOffset: number,
  hev1PatchOffsets: number[],
): VideoTrackInfo {
  const entryStart = entry.offset;
  const entryEnd = entry.offset + entry.size;
  const fourcc = entry.type;

  // VisualSampleEntry: 8-byte header + 78 bytes fixed fields -> width at +32, height at +34, children at +86
  const width = entryStart + 36 <= entryEnd ? buf.readUInt16BE(entryStart + 32) : undefined;
  const height = entryStart + 36 <= entryEnd ? buf.readUInt16BE(entryStart + 34) : undefined;
  const children = entryStart + 86 < entryEnd ? findChildBoxes(buf, entryStart + 86, entryEnd) : [];

  if (fourcc === 'avc1' || fourcc === 'avc3') {
    const avcC = children.find((b) => b.type === 'avcC');
    const payload = avcC
      ? buf.subarray(avcC.offset + avcC.headerSize, avcC.offset + avcC.size)
      : Buffer.alloc(0);
    const parsed = parseAvcCCodecString(fourcc, payload);
    return {
      fourcc,
      codecName: 'H.264',
      codecString: parsed.codecString,
      profile: parsed.profile,
      width,
      height,
    };
  }

  if (fourcc === 'hvc1' || fourcc === 'hev1') {
    const hvcC = children.find((b) => b.type === 'hvcC');
    const payload = hvcC
      ? buf.subarray(hvcC.offset + hvcC.headerSize, hvcC.offset + hvcC.size)
      : Buffer.alloc(0);
    const parsed = parseHvcCCodecString(fourcc, payload);

    // If the file uses "hev1" and includes an hvcC decoder config record,
    // recording the 4-byte FourCC offset enables lossless on-the-fly hev1 -> hvc1 patching for Safari.
    if (fourcc === 'hev1' && hvcC) {
      hev1PatchOffsets.push(moovFileOffset + entryStart + 4);
    }

    return {
      fourcc,
      codecName: 'HEVC',
      codecString: parsed.codecString,
      hvc1CompatCodecString: parsed.hvc1CompatCodecString,
      bitDepth: parsed.bitDepth,
      profile: parsed.profile,
      width,
      height,
    };
  }

  if (fourcc === 'av01') {
    const av1C = children.find((b) => b.type === 'av1C');
    const payload = av1C
      ? buf.subarray(av1C.offset + av1C.headerSize, av1C.offset + av1C.size)
      : Buffer.alloc(0);
    const parsed = parseAv1CCodecString(payload);
    return {
      fourcc,
      codecName: 'AV1',
      codecString: parsed.codecString,
      bitDepth: parsed.bitDepth,
      profile: parsed.profile,
      width,
      height,
    };
  }

  if (fourcc === 'vp09' || fourcc === 'vp08') {
    const vpcC = children.find((b) => b.type === 'vpcC');
    const payload = vpcC
      ? buf.subarray(vpcC.offset + vpcC.headerSize, vpcC.offset + vpcC.size)
      : Buffer.alloc(0);
    if (fourcc === 'vp09') {
      const parsed = parseVpcCCodecString(payload);
      return {
        fourcc,
        codecName: 'VP9',
        codecString: parsed.codecString,
        bitDepth: parsed.bitDepth,
        width,
        height,
      };
    }
    return {
      fourcc,
      codecName: 'VP8',
      codecString: 'vp8',
      width,
      height,
    };
  }

  if (fourcc === 'mp4v') {
    return {
      fourcc,
      codecName: 'MPEG-4 Visual',
      codecString: 'mp4v.20.8',
      width,
      height,
    };
  }

  return {
    fourcc,
    codecName: fourcc.trim() || 'Unknown',
    codecString: fourcc.trim(),
    width,
    height,
  };
}

function parseAudioSampleEntry(buf: Buffer, entry: BoxHeader): AudioTrackInfo {
  const entryStart = entry.offset;
  const entryEnd = entry.offset + entry.size;
  const fourcc = entry.type;

  // AudioSampleEntry v0: 8-byte header + 28 bytes fixed fields -> total 36 bytes
  const version = entryStart + 18 <= entryEnd ? buf.readUInt16BE(entryStart + 16) : 0;
  const channels = entryStart + 26 <= entryEnd ? buf.readUInt16BE(entryStart + 24) : undefined;
  const sampleRateFixed = entryStart + 36 <= entryEnd ? buf.readUInt32BE(entryStart + 32) : 0;
  const sampleRate = sampleRateFixed > 0 ? Math.round(sampleRateFixed / 65536) : undefined;

  const fixedSize = version === 1 ? 36 + 16 : version === 2 ? 36 + 36 : 36;
  const children =
    entryStart + fixedSize < entryEnd ? findChildBoxes(buf, entryStart + fixedSize, entryEnd) : [];

  if (fourcc === 'mp4a') {
    const esds = children.find((b) => b.type === 'esds');
    if (esds) {
      const payload = buf.subarray(esds.offset + esds.headerSize, esds.offset + esds.size);
      const parsed = parseEsdsCodec(payload);
      return { fourcc, ...parsed, channels, sampleRate };
    }
    return { fourcc, codecName: 'AAC', codecString: 'mp4a.40.2', channels, sampleRate };
  }

  if (fourcc === 'Opus' || fourcc === 'opus') {
    return { fourcc, codecName: 'Opus', codecString: 'opus', channels, sampleRate };
  }
  if (fourcc === 'ac-3') {
    return { fourcc, codecName: 'AC-3', codecString: 'ac-3', channels, sampleRate };
  }
  if (fourcc === 'ec-3') {
    return { fourcc, codecName: 'E-AC-3', codecString: 'ec-3', channels, sampleRate };
  }
  if (fourcc === 'fLaC') {
    return { fourcc, codecName: 'FLAC', codecString: 'flac', channels, sampleRate };
  }
  if (fourcc === 'alac') {
    return { fourcc, codecName: 'ALAC', codecString: 'alac', channels, sampleRate };
  }
  if (fourcc === '.mp3' || fourcc === 'mp3 ') {
    return { fourcc, codecName: 'MP3', codecString: 'mp4a.40.34', channels, sampleRate };
  }
  if (fourcc === 'dtsc' || fourcc === 'dtse' || fourcc === 'dtsh' || fourcc === 'dtsl') {
    return { fourcc, codecName: 'DTS', codecString: fourcc, channels, sampleRate };
  }
  if (fourcc === 'lpcm' || fourcc === 'sowt' || fourcc === 'twos' || fourcc === 'in24') {
    return { fourcc, codecName: 'PCM', codecString: fourcc, channels, sampleRate };
  }

  return {
    fourcc,
    codecName: fourcc.trim() || 'Unknown',
    codecString: fourcc.trim(),
    channels,
    sampleRate,
  };
}

export function parseMoovBuffer(
  moovBuf: Buffer,
  moovFileOffset: number,
  extra: { majorBrand?: string; fastStart?: boolean } = {},
): MediaProbeResult {
  const result: MediaProbeResult = {
    probed: true,
    format: 'isobmff',
    majorBrand: extra.majorBrand,
    fastStart: extra.fastStart,
    videoTracks: [],
    audioTracks: [],
    hev1PatchOffsets: [],
  };

  const moovHeader = readBoxHeaderFromBuffer(moovBuf, 0, moovBuf.length);
  if (!moovHeader || moovHeader.type !== 'moov') {
    return { ...result, probed: false };
  }

  const moovChildren = findChildBoxes(
    moovBuf,
    moovHeader.headerSize,
    moovHeader.offset + moovHeader.size,
  );

  const mvhd = moovChildren.find((b) => b.type === 'mvhd');
  if (mvhd) {
    result.durationSeconds = parseMvhdDuration(moovBuf, mvhd);
  }

  for (const trak of moovChildren) {
    if (trak.type !== 'trak') continue;
    const trakChildren = findChildBoxes(
      moovBuf,
      trak.offset + trak.headerSize,
      trak.offset + trak.size,
    );

    const mdia = trakChildren.find((b) => b.type === 'mdia');
    if (!mdia) continue;

    const mdiaChildren = findChildBoxes(
      moovBuf,
      mdia.offset + mdia.headerSize,
      mdia.offset + mdia.size,
    );

    const hdlr = mdiaChildren.find((b) => b.type === 'hdlr');
    if (!hdlr) continue;
    const hdlrBody = hdlr.offset + hdlr.headerSize;
    if (hdlrBody + 12 > hdlr.offset + hdlr.size) continue;
    const handlerType = readAscii(moovBuf, hdlrBody + 8, hdlrBody + 12);

    if (handlerType !== 'vide' && handlerType !== 'soun') continue;

    const minf = mdiaChildren.find((b) => b.type === 'minf');
    if (!minf) continue;
    const minfChildren = findChildBoxes(
      moovBuf,
      minf.offset + minf.headerSize,
      minf.offset + minf.size,
    );

    const stbl = minfChildren.find((b) => b.type === 'stbl');
    if (!stbl) continue;
    const stblChildren = findChildBoxes(
      moovBuf,
      stbl.offset + stbl.headerSize,
      stbl.offset + stbl.size,
    );

    const stsd = stblChildren.find((b) => b.type === 'stsd');
    if (!stsd) continue;
    const stsdEntriesStart = stsd.offset + stsd.headerSize + 8; // version/flags (4) + entry_count (4)
    const stsdEnd = stsd.offset + stsd.size;
    if (stsdEntriesStart + 8 > stsdEnd) continue;

    const sampleEntries = findChildBoxes(moovBuf, stsdEntriesStart, stsdEnd);
    for (const entry of sampleEntries) {
      if (handlerType === 'vide') {
        const videoTrack = parseVisualSampleEntry(
          moovBuf,
          entry,
          moovFileOffset,
          result.hev1PatchOffsets,
        );
        result.videoTracks.push(videoTrack);
        if (!result.width && videoTrack.width) result.width = videoTrack.width;
        if (!result.height && videoTrack.height) result.height = videoTrack.height;
      } else if (handlerType === 'soun') {
        result.audioTracks.push(parseAudioSampleEntry(moovBuf, entry));
      }
    }
  }

  return result;
}

export async function probeIsoBmffFile(filePath: string): Promise<MediaProbeResult> {
  const fh = await fs.open(filePath, 'r');
  try {
    const stat = await fh.stat();
    const fileSize = stat.size;
    const headerBuf = Buffer.alloc(16);

    let offset = 0;
    let majorBrand: string | undefined;
    let moovOffset: number | undefined;
    let moovSize: number | undefined;
    let mdatOffset: number | undefined;
    let guard = 0;

    while (offset + 8 <= fileSize && guard++ < 512) {
      const toRead = Math.min(16, fileSize - offset);
      const { bytesRead } = await fh.read(headerBuf, 0, toRead, offset);
      if (bytesRead < 8) break;

      const size32 = headerBuf.readUInt32BE(0);
      const type = readAscii(headerBuf, 4, 8);
      let headerSize = 8;
      let boxSize = size32;

      if (size32 === 1) {
        if (bytesRead < 16) break;
        headerSize = 16;
        boxSize = Number(headerBuf.readBigUInt64BE(8));
      } else if (size32 === 0) {
        boxSize = fileSize - offset;
      }

      if (!Number.isFinite(boxSize) || boxSize < headerSize) break;

      if (type === 'ftyp' && !majorBrand && boxSize >= headerSize + 4) {
        const brandBuf = Buffer.alloc(4);
        const res = await fh.read(brandBuf, 0, 4, offset + headerSize);
        if (res.bytesRead === 4) {
          majorBrand = readAscii(brandBuf, 0, 4).trim();
        }
      } else if (type === 'moov' && moovOffset === undefined) {
        moovOffset = offset;
        moovSize = boxSize;
      } else if (type === 'mdat' && mdatOffset === undefined) {
        mdatOffset = offset;
      }

      offset += boxSize;
      if (moovOffset !== undefined && mdatOffset !== undefined) {
        break;
      }
    }

    if (moovOffset === undefined || moovSize === undefined || moovSize > MAX_MOOV_BYTES) {
      return {
        probed: false,
        format: 'isobmff',
        majorBrand,
        videoTracks: [],
        audioTracks: [],
        hev1PatchOffsets: [],
      };
    }

    const moovBuf = Buffer.alloc(moovSize);
    let totalRead = 0;
    while (totalRead < moovSize) {
      const { bytesRead } = await fh.read(
        moovBuf,
        totalRead,
        moovSize - totalRead,
        moovOffset + totalRead,
      );
      if (bytesRead <= 0) break;
      totalRead += bytesRead;
    }

    const fastStart = mdatOffset !== undefined ? moovOffset < mdatOffset : true;
    return parseMoovBuffer(moovBuf.subarray(0, totalRead), moovOffset, {
      majorBrand,
      fastStart,
    });
  } finally {
    await fh.close();
  }
}

const MATROSKA_VIDEO_CODECS: Array<{ marker: string; fourcc: string; codecName: string; codecString: string }> = [
  { marker: 'V_AV1', fourcc: 'av01', codecName: 'AV1', codecString: 'av01.0.04M.08' },
  { marker: 'V_VP9', fourcc: 'vp09', codecName: 'VP9', codecString: 'vp09.00.10.08' },
  { marker: 'V_VP8', fourcc: 'vp08', codecName: 'VP8', codecString: 'vp8' },
  { marker: 'V_MPEG4/ISO/AVC', fourcc: 'avc1', codecName: 'H.264', codecString: 'avc1.640028' },
  { marker: 'V_MPEGH/ISO/HEVC', fourcc: 'hvc1', codecName: 'HEVC', codecString: 'hvc1.1.6.L120.90' },
];

const MATROSKA_AUDIO_CODECS: Array<{ marker: string; fourcc: string; codecName: string; codecString: string }> = [
  { marker: 'A_OPUS', fourcc: 'Opus', codecName: 'Opus', codecString: 'opus' },
  { marker: 'A_VORBIS', fourcc: 'vorb', codecName: 'Vorbis', codecString: 'vorbis' },
  { marker: 'A_AAC', fourcc: 'mp4a', codecName: 'AAC', codecString: 'mp4a.40.2' },
  { marker: 'A_MPEG/L3', fourcc: '.mp3', codecName: 'MP3', codecString: 'mp4a.40.34' },
  { marker: 'A_EAC3', fourcc: 'ec-3', codecName: 'E-AC-3', codecString: 'ec-3' },
  { marker: 'A_AC3', fourcc: 'ac-3', codecName: 'AC-3', codecString: 'ac-3' },
  { marker: 'A_FLAC', fourcc: 'fLaC', codecName: 'FLAC', codecString: 'flac' },
  { marker: 'A_DTS', fourcc: 'dtsc', codecName: 'DTS', codecString: 'dtsc' },
];

async function probeMatroskaFile(filePath: string): Promise<MediaProbeResult> {
  const fh = await fs.open(filePath, 'r');
  try {
    const stat = await fh.stat();
    const scanLen = Math.min(stat.size, MAX_MKV_SCAN_BYTES);
    const buf = Buffer.alloc(scanLen);
    const { bytesRead } = await fh.read(buf, 0, scanLen, 0);
    const slice = buf.subarray(0, bytesRead);

    // EBML magic bytes: 1A 45 DF A3
    if (
      bytesRead < 4 ||
      slice[0] !== 0x1a ||
      slice[1] !== 0x45 ||
      slice[2] !== 0xdf ||
      slice[3] !== 0xa3
    ) {
      return {
        probed: false,
        format: 'matroska',
        videoTracks: [],
        audioTracks: [],
        hev1PatchOffsets: [],
      };
    }

    const videoTracks: VideoTrackInfo[] = [];
    const audioTracks: AudioTrackInfo[] = [];

    for (const v of MATROSKA_VIDEO_CODECS) {
      if (slice.includes(Buffer.from(v.marker, 'ascii'))) {
        videoTracks.push({
          fourcc: v.fourcc,
          codecName: v.codecName,
          codecString: v.codecString,
        });
      }
    }

    for (const a of MATROSKA_AUDIO_CODECS) {
      if (slice.includes(Buffer.from(a.marker, 'ascii'))) {
        audioTracks.push({
          fourcc: a.fourcc,
          codecName: a.codecName,
          codecString: a.codecString,
        });
      }
    }

    return {
      probed: videoTracks.length > 0 || audioTracks.length > 0,
      format: 'matroska',
      videoTracks,
      audioTracks,
      hev1PatchOffsets: [],
    };
  } finally {
    await fh.close();
  }
}

export async function probeMediaFile(filePath: string, ext: string): Promise<MediaProbeResult> {
  try {
    if (isIsoBmffExt(ext)) {
      return await probeIsoBmffFile(filePath);
    }
    if (isMatroskaExt(ext)) {
      return await probeMatroskaFile(filePath);
    }
  } catch {
    // Probing errors must never prevent direct playback attempts.
  }
  return {
    probed: false,
    format: 'unknown',
    videoTracks: [],
    audioTracks: [],
    hev1PatchOffsets: [],
  };
}
