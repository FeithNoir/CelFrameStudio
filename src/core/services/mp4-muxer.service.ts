interface Mp4Sample {
  data: Uint8Array;
  duration: number;
  isSync: boolean;
}

interface Mp4VideoTrack {
  width: number;
  height: number;
  timescale: number;
  description: Uint8Array;
  samples: Mp4Sample[];
}

interface Mp4AudioTrack {
  sampleRate: number;
  numberOfChannels: number;
  description: Uint8Array;
  samples: Mp4Sample[];
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

function ownedBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

export function bytesToBlobPart(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function u8(value: number): Uint8Array {
  return Uint8Array.of(value & 0xff);
}

function u16(value: number): Uint8Array {
  return Uint8Array.of((value >> 8) & 0xff, value & 0xff);
}

function u32(value: number): Uint8Array {
  return Uint8Array.of((value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff);
}

function fourcc(tag: string): Uint8Array {
  return Uint8Array.of(tag.charCodeAt(0), tag.charCodeAt(1), tag.charCodeAt(2), tag.charCodeAt(3));
}

function box(tag: string, ...payload: Uint8Array[]): Uint8Array {
  const body = concatBytes(payload);
  return concatBytes([u32(body.byteLength + 8), fourcc(tag), body]);
}

function fullBox(tag: string, version: number, flags: number, ...payload: Uint8Array[]): Uint8Array {
  return box(tag, Uint8Array.of(version, (flags >> 16) & 0xff, (flags >> 8) & 0xff, flags & 0xff), ...payload);
}

function identityMatrix(): Uint8Array {
  return concatBytes([
    u32(0x00010000),
    u32(0),
    u32(0),
    u32(0),
    u32(0x00010000),
    u32(0),
    u32(0),
    u32(0),
    u32(0x40000000),
  ]);
}

function encodeLength(size: number): Uint8Array {
  const bytes: number[] = [];
  let remaining = size;
  bytes.unshift(remaining & 0x7f);
  remaining >>= 7;
  while (remaining > 0) {
    bytes.unshift((remaining & 0x7f) | 0x80);
    remaining >>= 7;
  }
  return Uint8Array.from(bytes);
}

function esdsBox(audioSpecificConfig: Uint8Array): Uint8Array {
  const decoderSpecific = concatBytes([u8(0x05), encodeLength(audioSpecificConfig.byteLength), audioSpecificConfig]);
  const decoderConfig = concatBytes([
    u8(0x04),
    encodeLength(13 + decoderSpecific.byteLength),
    u8(0x40),
    u8(0x15),
    u8(0),
    u8(0),
    u8(0),
    u32(0),
    u32(0),
    decoderSpecific,
  ]);
  const slConfig = concatBytes([u8(0x06), encodeLength(1), u8(0x02)]);
  const es = concatBytes([
    u8(0x03),
    encodeLength(3 + decoderConfig.byteLength + slConfig.byteLength),
    u16(1),
    u8(0),
    decoderConfig,
    slConfig,
  ]);
  return fullBox('esds', 0, 0, es);
}

function avcSampleEntry(width: number, height: number, description: Uint8Array): Uint8Array {
  return box(
    'avc1',
    new Uint8Array(6),
    u16(1),
    u16(0),
    u16(0),
    u32(0),
    u32(0),
    u32(0),
    u16(width),
    u16(height),
    u32(0x00480000),
    u32(0x00480000),
    u32(0),
    u16(1),
    new Uint8Array(32),
    u16(0x0018),
    u16(0xffff),
    box('avcC', description)
  );
}

function mp4aSampleEntry(sampleRate: number, channels: number, description: Uint8Array): Uint8Array {
  return box(
    'mp4a',
    new Uint8Array(6),
    u16(1),
    u32(0),
    u32(0),
    u16(channels),
    u16(16),
    u16(0),
    u16(0),
    u32(sampleRate << 16),
    esdsBox(description)
  );
}

function sttsBox(samples: Mp4Sample[]): Uint8Array {
  const entries: Array<{count: number; delta: number}> = [];
  for (const sample of samples) {
    const last = entries[entries.length - 1];
    if (last && last.delta === sample.duration) last.count += 1;
    else entries.push({count: 1, delta: sample.duration});
  }
  const payload = [u32(entries.length)];
  for (const entry of entries) {
    payload.push(u32(entry.count), u32(entry.delta));
  }
  return fullBox('stts', 0, 0, ...payload);
}

function stscBox(sampleCount: number): Uint8Array {
  if (sampleCount === 0) return fullBox('stsc', 0, 0, u32(0));
  return fullBox('stsc', 0, 0, u32(1), u32(1), u32(sampleCount), u32(1));
}

function stszBox(samples: Mp4Sample[]): Uint8Array {
  const payload = [u32(0), u32(samples.length)];
  for (const sample of samples) payload.push(u32(sample.data.byteLength));
  return fullBox('stsz', 0, 0, ...payload);
}

function stcoBox(offset: number): Uint8Array {
  return fullBox('stco', 0, 0, u32(1), u32(offset));
}

function stssBox(samples: Mp4Sample[]): Uint8Array {
  const keys = samples
    .map((sample, index) => (sample.isSync ? index + 1 : 0))
    .filter((index) => index > 0);
  const payload = [u32(keys.length)];
  for (const key of keys) payload.push(u32(key));
  return fullBox('stss', 0, 0, ...payload);
}

function mdhdBox(timescale: number, duration: number): Uint8Array {
  return fullBox('mdhd', 0, 0, u32(0), u32(0), u32(timescale), u32(duration), u16(0x55c4), u16(0));
}

function hdlrBox(handler: 'vide' | 'soun', name: string): Uint8Array {
  const nameBytes = new TextEncoder().encode(`${name}\0`);
  return fullBox('hdlr', 0, 0, u32(0), fourcc(handler), u32(0), u32(0), u32(0), nameBytes);
}

function dinfBox(): Uint8Array {
  return box('dinf', fullBox('dref', 0, 0, u32(1), fullBox('url ', 0, 1)));
}

function trackDuration(samples: Mp4Sample[]): number {
  return samples.reduce((sum, sample) => sum + sample.duration, 0);
}

function videoTrak(track: Mp4VideoTrack, chunkOffset: number): Uint8Array {
  const duration = trackDuration(track.samples);
  const stbl = box(
    'stbl',
    fullBox('stsd', 0, 0, u32(1), avcSampleEntry(track.width, track.height, track.description)),
    sttsBox(track.samples),
    stscBox(track.samples.length),
    stszBox(track.samples),
    stcoBox(chunkOffset),
    stssBox(track.samples)
  );
  return box(
    'trak',
    fullBox('tkhd', 0, 7, u32(0), u32(0), u32(1), u32(0), u32(duration), u32(0), u32(0), u16(0), u16(0), u16(0), u16(0), identityMatrix(), u32(track.width << 16), u32(track.height << 16)),
    box(
      'mdia',
      mdhdBox(track.timescale, duration),
      hdlrBox('vide', 'VideoHandler'),
      box('minf', fullBox('vmhd', 0, 1, u16(0), u16(0), u16(0), u16(0)), dinfBox(), stbl)
    )
  );
}

function audioTrak(track: Mp4AudioTrack, chunkOffset: number, movieTimescale: number): Uint8Array {
  const mediaDuration = trackDuration(track.samples);
  const movieDuration = Math.round((mediaDuration / track.sampleRate) * movieTimescale);
  const stbl = box(
    'stbl',
    fullBox('stsd', 0, 0, u32(1), mp4aSampleEntry(track.sampleRate, track.numberOfChannels, track.description)),
    sttsBox(track.samples),
    stscBox(track.samples.length),
    stszBox(track.samples),
    stcoBox(chunkOffset)
  );
  return box(
    'trak',
    fullBox(
      'tkhd',
      0,
      7,
      u32(0),
      u32(0),
      u32(2),
      u32(0),
      u32(movieDuration),
      u32(0),
      u32(0),
      u16(0),
      u16(0),
      u16(0x0100),
      u16(0),
      identityMatrix(),
      u32(0),
      u32(0)
    ),
    box(
      'mdia',
      mdhdBox(track.sampleRate, mediaDuration),
      hdlrBox('soun', 'SoundHandler'),
      box('minf', fullBox('smhd', 0, 0, u16(0), u16(0)), dinfBox(), stbl)
    )
  );
}

export function muxMp4File(video: Mp4VideoTrack, audio?: Mp4AudioTrack | null): Blob {
  if (!video.samples.length) {
    throw new Error('MP4 export produced no video samples.');
  }
  if (!video.description.byteLength) {
    throw new Error('MP4 export is missing the H.264 codec description.');
  }

  const movieTimescale = 1000;
  const videoDurationMs = Math.round((trackDuration(video.samples) / video.timescale) * movieTimescale);
  const audioDurationMs = audio
    ? Math.round((trackDuration(audio.samples) / audio.sampleRate) * movieTimescale)
    : 0;
  const movieDuration = Math.max(videoDurationMs, audioDurationMs);

  const ftyp = box('ftyp', fourcc('isom'), u32(0x200), fourcc('isom'), fourcc('iso2'), fourcc('avc1'), fourcc('mp41'));
  const videoBytes = concatBytes(video.samples.map((sample) => sample.data));
  const audioBytes = audio ? concatBytes(audio.samples.map((sample) => sample.data)) : new Uint8Array();
  const mdatPayload = concatBytes([videoBytes, audioBytes]);
  const mdat = concatBytes([u32(mdatPayload.byteLength + 8), fourcc('mdat'), mdatPayload]);

  const videoOffsetPlaceholder = 0;
  const moovWithoutOffsets = box(
    'moov',
    fullBox('mvhd', 0, 0, u32(0), u32(0), u32(movieTimescale), u32(movieDuration), u32(0x00010000), u16(0x0100), u16(0), u32(0), u32(0), identityMatrix(), u32(0), u32(0), u32(0), u32(0), u32(0), u32(0), u32(audio ? 3 : 2)),
    videoTrak(video, videoOffsetPlaceholder),
    ...(audio ? [audioTrak(audio, videoOffsetPlaceholder, movieTimescale)] : [])
  );

  const videoChunkOffset = ftyp.byteLength + moovWithoutOffsets.byteLength + 8;
  const audioChunkOffset = videoChunkOffset + videoBytes.byteLength;
  const moov = box(
    'moov',
    fullBox('mvhd', 0, 0, u32(0), u32(0), u32(movieTimescale), u32(movieDuration), u32(0x00010000), u16(0x0100), u16(0), u32(0), u32(0), identityMatrix(), u32(0), u32(0), u32(0), u32(0), u32(0), u32(0), u32(audio ? 3 : 2)),
    videoTrak(video, videoChunkOffset),
    ...(audio ? [audioTrak(audio, audioChunkOffset, movieTimescale)] : [])
  );

  return new Blob([bytesToBlobPart(ftyp), bytesToBlobPart(moov), bytesToBlobPart(mdat)], {type: 'video/mp4'});
}

export function copyEncodedChunk(chunk: EncodedVideoChunk | EncodedAudioChunk): Uint8Array<ArrayBuffer> {
  const data = new Uint8Array(chunk.byteLength);
  chunk.copyTo(data);
  return data;
}

export function copyCodecDescription(description: AllowSharedBufferSource | undefined): Uint8Array<ArrayBuffer> {
  if (!description) return new Uint8Array();
  if (description instanceof ArrayBuffer) return new Uint8Array(description.slice(0));
  if (ArrayBuffer.isView(description)) {
    return ownedBytes(new Uint8Array(description.buffer, description.byteOffset, description.byteLength));
  }
  return new Uint8Array();
}
