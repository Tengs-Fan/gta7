import { clipUrl, type ClipLoader } from './speech';
import { voiceFamily } from './voiceFamily';

// The production build supplies document-relative names. Vite dev serves individual clips.
declare const __VOICE_FILES__: Record<string, string> | undefined;

/** The first line of a voice file lists the lengths of the unaltered MP3s that follow. */
export function indexVoices(file: ArrayBuffer): Map<string, Uint8Array> {
  const data = new Uint8Array(file);
  const end = data.indexOf(10);
  const index: [string, number][] = JSON.parse(new TextDecoder().decode(data.subarray(0, end)));
  const result = new Map<string, Uint8Array>();
  let at = end + 1;
  for (const [id, bytes] of index) {
    result.set(id, data.subarray(at, at + bytes));
    at += bytes;
  }
  return result;
}

/** Keep speech compressed until it is spoken. Fetch the three banks one might hear right
 * outside the safehouse. A new speaker's first line can start on its own while the rest load. */
export function voiceLoader(urls = typeof __VOICE_FILES__ === 'undefined' ? {} : __VOICE_FILES__): ClipLoader {
  const clips = new Map<string, Uint8Array>();
  const requested = new Set<string>();
  function warm(family: string): void {
    const url = urls[family];
    if (!url || requested.has(family)) return;
    requested.add(family);
    fetch(url, { priority: 'low' })
      .then(async response => {
        if (response.ok) for (const [id, data] of indexVoices(await response.arrayBuffer())) clips.set(id, data);
      })
      .catch(() => { /* The individual MP3s still play if a voice file is unavailable. */ });
  }
  for (const family of ['dsp', 'bark', 'lou']) warm(family);
  return async (ctx, id) => {
    const data = clips.get(id);
    // decodeAudioData takes ownership of its argument. Give it just this line.
    if (data) return ctx.decodeAudioData(data.slice().buffer);
    const clip = fetch(clipUrl(id));
    warm(voiceFamily(id));
    return ctx.decodeAudioData(await (await clip).arrayBuffer());
  };
}
