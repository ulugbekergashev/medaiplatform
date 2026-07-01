/** Split text into ~800-token chunks at paragraph boundaries, with overlap. */
const CHUNK_SIZE = 800;
const CHUNK_OVERLAP = 100;

export function chunkText(text: string, page?: number): { text: string; page?: number }[] {
  const chunks: { text: string; page?: number }[] = [];
  const paragraphs = text.split(/\n\n+/).filter(p => p.trim().length > 30);
  let buf = '';
  const maxChars = CHUNK_SIZE * 4;
  for (const p of paragraphs) {
    if ((buf + '\n\n' + p).length > maxChars) {
      if (buf.length) chunks.push({ text: buf.trim(), page });
      buf = buf.slice(-CHUNK_OVERLAP * 4) + '\n\n' + p;
    } else {
      buf = buf ? buf + '\n\n' + p : p;
    }
  }
  if (buf.trim().length > 30) chunks.push({ text: buf.trim(), page });
  return chunks;
}
