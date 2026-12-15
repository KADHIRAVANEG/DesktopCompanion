import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

// One active request per view. Old completions are disposed without replacing it.
export class AvatarLoader {
  constructor({ read, attach, dispose = vrm => VRMUtils.deepDispose(vrm.scene), parse, progress = () => {} }) {
    const loader = new GLTFLoader();
    loader.register(parser => new VRMLoaderPlugin(parser));
    this.parse = parse || (bytes => loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), ''));
    this.read = read; this.attach = attach; this.dispose = dispose; this.progress = progress;
    this.path = null; this.pendingPath = null; this.current = null; this.sequence = 0;
  }
  load(path) {
    if (path === this.pendingPath) return this.pending;
    if (path === this.path && this.current && !this.pendingPath) return Promise.resolve(true);
    const sequence = ++this.sequence;
    this.pendingPath = path;
    this.progress(true);
    this.pending = (async () => {
      let vrm;
      try {
        const bytes = await this.read(path);
        if (sequence !== this.sequence) return false;
        const gltf = await this.parse(bytes);
        vrm = gltf.userData.vrm;
        if (!vrm) { VRMUtils.deepDispose(gltf.scene); throw new Error('Not a valid VRM'); }
        if (sequence !== this.sequence) { this.dispose(vrm); return false; }
        VRMUtils.removeUnnecessaryVertices(gltf.scene);
        VRMUtils.combineSkeletons(gltf.scene);
        VRMUtils.rotateVRM0(vrm);
        const previous = this.current;
        this.attach(vrm, previous);
        this.current = vrm; this.path = path;
        if (previous) this.dispose(previous);
        return true;
      } catch (error) {
        if (sequence !== this.sequence) return false;
        throw error;
      } finally {
        if (sequence === this.sequence) { this.pendingPath = null; this.progress(false); }
      }
    })();
    return this.pending;
  }
  clear() {
    ++this.sequence;
    if (this.current) { this.attach(null, this.current); this.dispose(this.current); }
    this.current = null; this.path = null; this.pendingPath = null; this.progress(false);
  }
}
