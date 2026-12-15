const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const MAX_AVATAR_BYTES = 64 * 1024 * 1024;

function metadata(bytes) {
  const buf = Buffer.from(bytes);
  if (buf.length < 20 || buf.length > MAX_AVATAR_BYTES || buf.toString('ascii', 0, 4) !== 'glTF' || buf.readUInt32LE(4) !== 2 || buf.readUInt32LE(8) !== buf.length || buf.readUInt32LE(16) !== 0x4e4f534a) throw new Error('Choose a valid binary VRM under 64 MiB');
  const length = buf.readUInt32LE(12);
  if (length > buf.length - 20) throw new Error('Invalid VRM header');
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + length));
  const meta = (gltf.extensions?.VRMC_vrm || gltf.extensions?.VRM)?.meta;
  if (!meta) throw new Error('Model has no VRM metadata');
  // Imported avatars must be self-contained; never fetch local/network dependencies.
  for (const resource of [...(gltf.buffers || []), ...(gltf.images || [])]) {
    if (resource.uri && !/^data:/i.test(resource.uri)) throw new Error('VRM must embed all textures and buffers');
  }
  const text = value => typeof value === 'string' ? value.slice(0, 500) : '';
  return {
    title: text(meta.name || meta.title),
    author: Array.isArray(meta.authors) ? meta.authors.map(text).join(', ') : text(meta.author),
    license: text(meta.licenseName || meta.licenseUrl) || 'Unspecified',
    usage: text(meta.allowedUserName || meta.avatarPermission),
    commercial: text(meta.commercialUssageName || meta.commercialUsage),
  };
}

function createAvatarStore(bundledDir, importedDir) {
  const approved = new Set();
  async function approve(filePath) {
    if (typeof filePath !== 'string' || path.extname(filePath).toLowerCase() !== '.vrm') throw new Error('Choose a .vrm file');
    const real = await fs.realpath(filePath);
    await readFile(real); // validate size/header before approval
    approved.add(real);
    return real;
  }
  async function readFile(real) {
    const handle = await fs.open(real, 'r');
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > MAX_AVATAR_BYTES) throw new Error('Avatar must be a file under 64 MiB');
      // Bound allocation even if a file grows while it is being read.
      const bytes = Buffer.alloc(stat.size);
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
        if (!bytesRead) break;
        offset += bytesRead;
      }
      metadata(bytes.subarray(0, offset));
      return bytes.subarray(0, offset);
    } finally { await handle.close(); }
  }
  async function isAllowed(filePath) {
    if (typeof filePath !== 'string') return false;
    try { return approved.has(await fs.realpath(filePath)); } catch { return false; }
  }
  async function read(filePath) {
    const real = await fs.realpath(filePath);
    if (!approved.has(real)) throw new Error('Avatar was not selected through the picker or catalog');
    return readFile(real);
  }
  async function describe(filePath, bundled = false) {
    const bytes = await read(filePath);
    const meta = metadata(bytes);
    return { name: meta.title || path.basename(filePath, '.vrm'), path: filePath, size: bytes.length, meta, bundled };
  }
  async function list() {
    const entries = [];
    for (const dir of [bundledDir, importedDir]) {
      const files = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
      for (const file of files) {
        // Do not follow symlinks in the catalog.
        if (!file.isFile() || !file.name.toLowerCase().endsWith('.vrm')) continue;
        try {
          const filePath = await approve(path.join(dir, file.name));
          entries.push(await describe(filePath, dir === bundledDir));
        } catch (error) { console.warn(`Skipping invalid avatar ${file.name}: ${error.message}`); }
      }
    }
    return entries;
  }
  async function importBytes(value) {
    if (!(value instanceof Uint8Array) || value.byteLength > MAX_AVATAR_BYTES) throw new Error('Invalid avatar bytes');
    const bytes = Buffer.from(value);
    metadata(bytes);
    await fs.mkdir(importedDir, { recursive: true });
    const filePath = path.join(importedDir, `${createHash('sha256').update(bytes).digest('hex')}.vrm`);
    try { await fs.writeFile(filePath, bytes, { flag: 'wx', mode: 0o600 }); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    return approve(filePath);
  }
  return { approve, isAllowed, read, list, importBytes, describe };
}
module.exports = { createAvatarStore, metadata, MAX_AVATAR_BYTES };
