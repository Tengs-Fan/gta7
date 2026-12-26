/** Dialogue ids are dlg-speaker-take, scanner phrases dsp-… and street voices bark-…. */
export function voiceFamily(id: string): string {
  const parts = id.split('-', 3);
  return parts[0] === 'dlg' ? parts[1]! : parts[0]!;
}
