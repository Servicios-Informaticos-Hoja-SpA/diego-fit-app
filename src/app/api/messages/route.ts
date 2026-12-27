import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ApiAuthError,
  handleApiError,
  requireRole,
  verifyServerAuth,
} from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";
import type { UserDoc } from "@/types/user";

const sendMessageSchema = z.object({
  clientId: z.string().trim().min(1).max(128),
  content: z
    .string()
    .trim()
    .min(1, "Escribe un mensaje.")
    .max(3000, "El mensaje es demasiado largo."),
});

const markReadSchema = z.object({
  clientId: z.string().trim().min(1).max(128),
});

export interface ConversationThreadSummary {
  clientId: string;
  name: string;
  email: string;
  photoUrl: string | null;
  active: boolean;
  lastMessage: string | null;
  lastMessageAt: string | null;
  lastSenderRole: "master" | "coach" | "client" | null;
  unreadCount: number;
}

export async function GET(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach", "client"]);

    const { searchParams } = new URL(request.url);
    const summaryOnly = searchParams.get("summaryOnly") === "1";

    const db = getAdminDb();

    // Fetch unread message notifications addressed to the current user
    const notifSnap = await db
      .collection("notifications")
      .where("recipientUid", "==", auth.uid)
      .select("type", "read", "link")
      .get();

    const unreadByClientId = new Map<string, number>();
    let totalUnread = 0;

    for (const d of notifSnap.docs) {
      const n = d.data() as {
        type?: string;
        read?: boolean;
        link?: string | null;
      };
      if (n.read || (n.type !== "new_message" && n.type !== "new_note")) {
        continue;
      }
      totalUnread += 1;
      const link = n.link || "";
      const match = link.match(/[?&]clientId=([^&]+)/);
      if (match?.[1]) {
        const cid = decodeURIComponent(match[1]);
        unreadByClientId.set(cid, (unreadByClientId.get(cid) ?? 0) + 1);
      }
    }

    if (summaryOnly) {
      return NextResponse.json({
        role: auth.role,
        totalUnread,
      });
    }

    if (auth.role === "client") {
      const notesSnap = await db
        .collection("users")
        .doc(auth.uid)
        .collection("sharedNotes")
        .get();
      const sorted = notesSnap.docs
        .map((d) => d.data() as { content?: string; createdAt?: string; authorRole?: string })
        .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
      const latest = sorted[0];

      return NextResponse.json({
        role: "client",
        totalUnread,
        lastMessage: latest?.content ?? null,
        lastMessageAt: latest?.createdAt ?? null,
      });
    }

    // Coach or Master: list their own assigned clients + latest shared note preview
    const clientsSnap = await db
      .collection("users")
      .where("coachId", "==", auth.uid)
      .get();

    const clients = clientsSnap.docs
      .map((d) => ({ ...(d.data() as UserDoc), uid: d.id }))
      .filter((u) => u.role === "client");

    const threads: ConversationThreadSummary[] = await Promise.all(
      clients.map(async (client) => {
        const notesSnap = await db
          .collection("users")
          .doc(client.uid)
          .collection("sharedNotes")
          .get();

        const latest = notesSnap.docs
          .map(
            (d) =>
              d.data() as {
                content?: string;
                createdAt?: string;
                authorRole?: "master" | "coach" | "client";
              }
          )
          .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))[0];

        return {
          clientId: client.uid,
          name:
            `${client.firstName ?? ""} ${client.lastName ?? ""}`.trim() ||
            client.email,
          email: client.email,
          photoUrl: client.photoUrl ?? null,
          active: client.active !== false,
          lastMessage: latest?.content ?? null,
          lastMessageAt: latest?.createdAt ?? null,
          lastSenderRole: latest?.authorRole ?? null,
          unreadCount: unreadByClientId.get(client.uid) ?? 0,
        };
      })
    );

    threads.sort((a, b) => {
      if (a.unreadCount !== b.unreadCount) return b.unreadCount - a.unreadCount;
      if (a.lastMessageAt && b.lastMessageAt) {
        return b.lastMessageAt.localeCompare(a.lastMessageAt);
      }
      if (a.lastMessageAt) return -1;
      if (b.lastMessageAt) return 1;
      return a.name.localeCompare(b.name, "es");
    });

    return NextResponse.json({
      role: auth.role,
      totalUnread,
      threads,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach", "client"]);

    const body = await request.json();
    const parsed = sendMessageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos." },
        { status: 400 }
      );
    }

    const { clientId, content } = parsed.data;
    const db = getAdminDb();

    // Verify access and load sender + client records
    const [senderSnap, clientSnap] = await Promise.all([
      db.collection("users").doc(auth.uid).get(),
      db.collection("users").doc(clientId).get(),
    ]);

    if (!clientSnap.exists) {
      throw new ApiAuthError("Alumno no encontrado.", 404, "NOT_FOUND");
    }

    const sender = senderSnap.data() as UserDoc | undefined;
    const client = clientSnap.data() as UserDoc;

    if (auth.role === "client") {
      if (auth.uid !== clientId) {
        throw new ApiAuthError(
          "Solo puedes enviar mensajes en tu propia conversación.",
          403,
          "FORBIDDEN"
        );
      }
    } else if (client.coachId !== auth.uid) {
      throw new ApiAuthError(
        "Solo puedes escribir a tus propios alumnos.",
        403,
        "FORBIDDEN"
      );
    }

    const nowIso = new Date().toISOString();
    const authorName =
      `${sender?.firstName ?? ""} ${sender?.lastName ?? ""}`.trim() ||
      (auth.role === "client" ? "Alumno" : "Entrenador");

    const noteRef = db
      .collection("users")
      .doc(clientId)
      .collection("sharedNotes")
      .doc();

    const message = {
      id: noteRef.id,
      authorId: auth.uid,
      authorRole: auth.role,
      authorName,
      scope: "general",
      content,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const batch = db.batch();
    batch.set(noteRef, message);

    // Create notification for the other participant
    const recipientUid = auth.role === "client" ? client.coachId : clientId;
    if (recipientUid && recipientUid !== auth.uid) {
      const notifRef = db.collection("notifications").doc();
      const preview =
        content.length > 120 ? `${content.slice(0, 117)}...` : content;
      batch.set(notifRef, {
        id: notifRef.id,
        recipientUid,
        type: "new_message",
        title:
          auth.role === "client"
            ? `Nuevo mensaje de ${authorName}`
            : `Nuevo mensaje de tu entrenador`,
        body: preview,
        read: false,
        link:
          auth.role === "client"
            ? `/coach/mensajes?clientId=${encodeURIComponent(clientId)}`
            : `/mensajes`,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }

    await batch.commit();

    return NextResponse.json({ message }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach", "client"]);

    const body = await request.json();
    const parsed = markReadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
    }

    const { clientId } = parsed.data;
    const db = getAdminDb();

    const notifSnap = await db
      .collection("notifications")
      .where("recipientUid", "==", auth.uid)
      .get();

    const nowIso = new Date().toISOString();
    const batch = db.batch();
    let updatedCount = 0;

    for (const d of notifSnap.docs) {
      const n = d.data() as {
        type?: string;
        read?: boolean;
        link?: string | null;
      };
      if (n.read || (n.type !== "new_message" && n.type !== "new_note")) {
        continue;
      }

      const matchesThread =
        auth.role === "client" ||
        (n.link ?? "").includes(`clientId=${encodeURIComponent(clientId)}`) ||
        (n.link ?? "").includes(`clientId=${clientId}`);

      if (matchesThread) {
        batch.update(d.ref, { read: true, updatedAt: nowIso });
        updatedCount += 1;
      }
    }

    if (updatedCount > 0) {
      await batch.commit();
    }

    return NextResponse.json({ updatedCount });
  } catch (error) {
    return handleApiError(error);
  }
}
