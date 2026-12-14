import {
  deleteObject,
  getDownloadURL,
  getStorage,
  ref,
  uploadBytes,
} from "firebase/storage";
import { getFirebaseApp } from "@/lib/firebase/client";

export interface StorageUploadResult {
  url: string;
  path: string;
  provider: "firebase" | "cloudflare_r2" | "external";
}

export interface StorageAdapter {
  uploadFile(file: File, pathPrefix: string): Promise<StorageUploadResult>;
  deleteFile(path: string): Promise<void>;
}

/**
 * Default Firebase Storage adapter.
 * Designed behind `StorageAdapter` so migrating to Cloudflare R2 later
 * only requires swapping `getStorageAdapter()` without touching UI components.
 */
class FirebaseStorageAdapter implements StorageAdapter {
  async uploadFile(file: File, pathPrefix: string): Promise<StorageUploadResult> {
    const storage = getStorage(getFirebaseApp());
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const fullPath = `${pathPrefix}/${Date.now()}_${safeName}`;
    const fileRef = ref(storage, fullPath);
    await uploadBytes(fileRef, file, {
      contentType: file.type || "application/octet-stream",
    });
    const url = await getDownloadURL(fileRef);
    return {
      url,
      path: fullPath,
      provider: "firebase",
    };
  }

  async deleteFile(path: string): Promise<void> {
    const storage = getStorage(getFirebaseApp());
    await deleteObject(ref(storage, path));
  }
}

let cachedAdapter: StorageAdapter | null = null;

export function getStorageAdapter(): StorageAdapter {
  if (!cachedAdapter) {
    // Future: check NEXT_PUBLIC_STORAGE_PROVIDER === "cloudflare_r2"
    cachedAdapter = new FirebaseStorageAdapter();
  }
  return cachedAdapter;
}
