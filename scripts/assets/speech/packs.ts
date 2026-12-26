// Keep the source MP3s and all radio assets as they are. At build time only,
// group voices by speaker, and the scanner and pedestrian calls by channel.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import speech from '../../../src/assets/speech/speech.json' with { type: 'json' };
import { voiceFamily } from '../../../src/audio/voiceFamily.ts';

export function packVoices(ids: string[]): Buffer {
  const mp3s = ids.map(id => readFileSync(new URL(`../../../src/assets/speech/${id}.mp3`, import.meta.url)));
  const index = Buffer.from(JSON.stringify(ids.map((id, i) => [id, mp3s[i]!.length])) + '\n');
  return Buffer.concat([index, ...mp3s]);
}

export function voiceFiles(): Plugin {
  const files = new Map<string, Buffer>();
  return {
    name: 'saint-azur-voices',
    apply: 'build',
    config() {
      const groups = new Map<string, string[]>();
      const clips = [...Object.values(speech.dispatch), ...Object.values(speech.barks).flat(2), ...Object.values(speech.dialogue)];
      for (const id of clips) {
        const name = voiceFamily(id);
        if (!groups.has(name)) groups.set(name, []);
        groups.get(name)!.push(id);
      }
      const urls: Record<string, string> = {};
      for (const [name, ids] of groups) {
        if (ids.length === 1) continue;
        const file = packVoices(ids);
        const hash = createHash('sha256').update(file).digest('hex').slice(0, 12);
        const path = `assets/voices-${name}-${hash}.bin`;
        files.set(path, file);
        urls[name] = './' + path;
      }
      return { define: { __VOICE_FILES__: JSON.stringify(urls) } };
    },
    buildStart() {
      for (const [fileName, source] of files) this.emitFile({ type: 'asset', fileName, source });
    },
  };
}
