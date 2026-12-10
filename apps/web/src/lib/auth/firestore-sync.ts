import { doc, getDoc, setDoc } from "firebase/firestore";
import { getFirebaseFirestore } from "@/lib/auth/firebase";

export interface CloudUserProfile {
  uid: string;
  displayName?: string;
  email?: string | null;
  level?: "beginner" | "intermediate" | "advanced";
  dailyGoalXp?: number;
  preferredTopics?: string[];
  totalXp?: number;
  streakDays?: number;
  savedSignIds?: string[];
  completedLessonIds?: string[];
  updatedAt?: string;
}

export async function loadCloudUserProfile(
  uid: string,
): Promise<CloudUserProfile | null> {
  const db = getFirebaseFirestore();
  if (!db || !uid) return null;
  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (!snap.exists()) return null;
    return { uid, ...(snap.data() as Omit<CloudUserProfile, "uid">) };
  } catch {
    return null;
  }
}

export async function saveCloudUserProfile(
  uid: string,
  patch: Partial<CloudUserProfile>,
): Promise<boolean> {
  const db = getFirebaseFirestore();
  if (!db || !uid) return false;
  try {
    await setDoc(
      doc(db, "users", uid),
      {
        ...patch,
        uid,
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );
    return true;
  } catch {
    return false;
  }
}

