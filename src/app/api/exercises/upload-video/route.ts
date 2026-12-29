import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  handleApiError,
  requireRole,
  verifyServerAuth,
} from "@/lib/auth/server";
import { getAdminStorage } from "@/lib/firebase/admin";

const ALLOWED_VIDEO_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-m4v",
  "video/ogg",
]);

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const MAX_SERVER_UPLOAD_BYTES = 4.2 * 1024 * 1024; // Safe under Vercel 4.5 MB body limit

export async function POST(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "No se recibió ningún archivo." },
        { status: 400 }
      );
    }

    const mime = (file.type || "").toLowerCase();
    const isVideo = ALLOWED_VIDEO_TYPES.has(mime) || mime.startsWith("video/");
    const isImage = ALLOWED_IMAGE_TYPES.has(mime);

    if (!isVideo && !isImage) {
      return NextResponse.json(
        { error: "Formato no soportado. Usa MP4, MOV, WebM, JPG, PNG o WebP." },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_SERVER_UPLOAD_BYTES) {
      return NextResponse.json(
        {
          error:
            "El archivo supera el límite de carga directa por servidor (4 MB).",
        },
        { status: 413 }
      );
    }

    const ext = isImage
      ? mime.includes("png")
        ? "png"
        : mime.includes("webp")
        ? "webp"
        : "jpg"
      : mime.includes("webm")
      ? "webm"
      : mime.includes("quicktime")
      ? "mov"
      : "mp4";

    const folder = isImage ? "exercise-photos" : "exercise-videos";
    const downloadToken = crypto.randomUUID();
    const storagePath = `${folder}/${auth.uid}/${Date.now()}_${downloadToken.slice(
      0,
      8
    )}.${ext}`;

    const bucket = getAdminStorage().bucket();
    const bucketFile = bucket.file(storagePath);
    const buffer = Buffer.from(await file.arrayBuffer());

    await bucketFile.save(buffer, {
      resumable: false,
      metadata: {
        contentType: mime || (isImage ? "image/jpeg" : "video/mp4"),
        cacheControl: "public, max-age=31536000",
        metadata: {
          firebaseStorageDownloadTokens: downloadToken,
          uploadedBy: auth.uid,
        },
      },
    });

    const encodedPath = encodeURIComponent(storagePath);
    const publicUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodedPath}?alt=media&token=${downloadToken}`;

    return NextResponse.json(
      { url: publicUrl, mediaKind: isImage ? "image" : "video" },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
