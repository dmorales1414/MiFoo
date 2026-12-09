// Choosing a photo for a meal. expo-image-picker is a native module: until the app is rebuilt
// with it (`eas build`), the require() fails and isPhotoPickerAvailable() is false, so the
// Add photo tile explains that instead of crashing the app.
export interface PickedPhoto {
  uri: string; // local file, used to show a preview
  base64: string; // sent to the backend
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
}

interface PickerAsset {
  uri: string;
  width?: number;
  height?: number;
  base64?: string | null;
  mimeType?: string | null;
}
interface PickerResult {
  canceled: boolean;
  assets?: PickerAsset[];
}
interface PickerModule {
  launchImageLibraryAsync(options: object): Promise<PickerResult>;
  launchCameraAsync(options: object): Promise<PickerResult>;
  requestCameraPermissionsAsync(): Promise<{ granted: boolean }>;
}

// expo-image-manipulator shrinks the picture BEFORE the app touches it. Optional: without it in the
// build (run `npx expo install expo-image-manipulator`, then make a new build) the app falls back to
// the picker's own compression, which is fine for normal photos but not for huge ones.
interface ManipulatorModule {
  ImageManipulator: {
    manipulate(uri: string): {
      resize(size: { width?: number; height?: number }): unknown;
      renderAsync(): Promise<{
        saveAsync(o: { format: unknown; compress: number; base64: boolean }): Promise<{ uri: string; base64?: string }>;
      }>;
    };
  };
  SaveFormat: { JPEG: unknown };
}

let picker: PickerModule | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('expo-image-picker') as PickerModule;
  if (typeof mod?.launchImageLibraryAsync === 'function') picker = mod;
} catch {
  picker = null;
}

let manipulator: ManipulatorModule | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('expo-image-manipulator') as ManipulatorModule;
  if (typeof mod?.ImageManipulator?.manipulate === 'function') manipulator = mod;
} catch {
  manipulator = null;
}

export function isPhotoPickerAvailable(): boolean {
  return picker !== null;
}

// The photo is still too big (or could not be read) even after shrinking it.
export class PhotoTooLargeError extends Error {
  constructor() {
    super('photo-too-large');
    this.name = 'PhotoTooLargeError';
  }
}

// The backend accepts up to 5 MB, which is about 6.9 million base64 characters. Stay well under.
const MAX_BASE64_CHARS = 5_000_000;
// Meal photos are shown small, so 1280 px on the long side is plenty. A 48-megapixel phone photo
// is about 190 MB once decoded: showing or encoding that is what freezes the screen on some phones.
const LONG_SIDE_STEPS = [1280, 1024, 800];
const QUALITY_STEPS = [0.7, 0.55, 0.4];

// Do NOT ask the picker for a crop screen (allowsEditing) or for base64: on Android both load the
// full-size picture into memory, which is what makes the screen go gray on very large photos.
const OPTIONS = { mediaTypes: ['images'], allowsEditing: false, quality: 1, base64: false, exif: false };
// Used only when expo-image-manipulator is not in the build yet.
const FALLBACK_OPTIONS = { mediaTypes: ['images'], allowsEditing: false, quality: 0.4, base64: true, exif: false };

async function shrink(asset: PickerAsset): Promise<PickedPhoto> {
  const m = manipulator!;
  const landscape = (asset.width ?? 1) >= (asset.height ?? 0);
  for (let i = 0; i < LONG_SIDE_STEPS.length; i++) {
    const side = LONG_SIDE_STEPS[i];
    const context = m.ImageManipulator.manipulate(asset.uri);
    // Never scale UP: only shrink when the picture is bigger than the target.
    const known = landscape ? asset.width : asset.height;
    if (!known || known > side) context.resize(landscape ? { width: side } : { height: side });
    const rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({ format: m.SaveFormat.JPEG, compress: QUALITY_STEPS[i], base64: true });
    if (saved.base64 && saved.base64.length <= MAX_BASE64_CHARS) {
      return { uri: saved.uri, base64: saved.base64, contentType: 'image/jpeg' };
    }
  }
  throw new PhotoTooLargeError();
}

async function toPhoto(result: PickerResult): Promise<PickedPhoto | null> {
  const asset = result.canceled ? null : result.assets?.[0];
  if (!asset) return null;
  if (manipulator) return shrink(asset);
  // No manipulator in this build: use what the picker gave (compressed, base64), if it is small enough.
  if (!asset.base64) return null;
  if (asset.base64.length > MAX_BASE64_CHARS) throw new PhotoTooLargeError();
  const type = asset.mimeType === 'image/png' || asset.mimeType === 'image/webp' ? asset.mimeType : 'image/jpeg';
  return { uri: asset.uri, base64: asset.base64, contentType: type };
}

const optionsNow = () => (manipulator ? OPTIONS : FALLBACK_OPTIONS);

export async function pickFromLibrary(): Promise<PickedPhoto | null> {
  if (!picker) return null;
  return toPhoto(await picker.launchImageLibraryAsync(optionsNow()));
}

// Returns null if cancelled; throws Error('camera-denied') when permission is refused.
export async function takePhoto(): Promise<PickedPhoto | null> {
  if (!picker) return null;
  const permission = await picker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new Error('camera-denied');
  return toPhoto(await picker.launchCameraAsync(optionsNow()));
}
