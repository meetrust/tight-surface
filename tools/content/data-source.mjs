import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';

export const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export const nonempty = value => typeof value === 'string' && value.trim().length > 0;
export const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export async function resolveInside(directory, path) {
  if (!nonempty(path) || isAbsolute(path)) throw new Error('Expected a relative file path');
  const base = await realpath(directory);
  const file = await realpath(resolve(base, path));
  const suffix = relative(base, file);
  if (!suffix || suffix === '..' || suffix.startsWith(`..${sep}`) || isAbsolute(suffix)) {
    throw new Error('File is outside the declaring directory');
  }
  return file;
}

export async function readSource(options, directory) {
  const { source, basis } = options;
  if (!object(source) || !nonempty(source.id) || !nonempty(basis)) {
    throw new Error('Data rule needs a source ID and a counting basis');
  }
  if (source.kind === 'external') {
    if (!nonempty(source.uri) || !nonempty(source.as_of) || new URL(source.uri).protocol !== 'https:') {
      throw new Error('External source needs an HTTPS URI and an as_of snapshot identifier');
    }
    return { kind: 'external', id: source.id, uri: source.uri, as_of: source.as_of, basis };
  }
  if (source.kind !== 'local' || !/^[a-f0-9]{64}$/.test(source.sha256)) {
    throw new Error('Local source needs a relative path and SHA-256');
  }
  const file = await resolveInside(directory, source.path);
  const bytes = await readFile(file);
  const sha256 = digest(bytes);
  if (sha256 !== source.sha256) throw new Error(`Data source SHA-256 mismatch (observed ${sha256})`);
  const snapshot = JSON.parse(bytes.toString('utf8'));
  if (snapshot?.id !== source.id || snapshot?.basis !== basis || !Array.isArray(snapshot.entities)) {
    throw new Error('Snapshot ID, basis, or entities do not match the declaration');
  }
  const seen = new Set();
  for (const entity of snapshot.entities) {
    if (!object(entity) || !nonempty(entity.id) || seen.has(entity.id)) {
      throw new Error('Snapshot entities require unique non-empty string IDs');
    }
    seen.add(entity.id);
  }
  return { kind: 'local', id: source.id, path: source.path, sha256, basis, entities: snapshot.entities };
}
