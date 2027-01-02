/**
 * The recordings of the band, all those of an instrument in one file, because a
 * song needs about ninety of them at once. First comes a line with the name and
 * the size of each, and then the MP3 files themselves, one after the other.
 */
import { readdirSync, readFileSync } from 'node:fs';
import type { APIRoute } from 'astro';

const FOLDER = 'src/audio/band';
export const getStaticPaths = () => readdirSync(FOLDER).map((instrument) => ({ params: { instrument } }));
export const GET: APIRoute = ({ params }) => {
  const folder = `${FOLDER}/${params.instrument}`;
  const files = readdirSync(folder).sort().map((name) => ({ name: name.replace('.mp3', ''), bytes: readFileSync(`${folder}/${name}`) }));
  const line = JSON.stringify(files.map(({ name, bytes }) => [name, bytes.length]));
  return new Response(Buffer.concat([Buffer.from(`${line}\n`), ...files.map(({ bytes }) => bytes)]));
};
