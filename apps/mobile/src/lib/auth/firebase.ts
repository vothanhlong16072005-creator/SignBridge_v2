import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type Auth,
  type User,
} from "firebase/auth";
import type { FirebaseMobileConfig } from "@/lib/env";

export interface MobileAuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
}

export interface MobileAuthAdapter {
  isConfigured: boolean;
  subscribe: (listener: (user: MobileAuthUser | null) => void) => () => void;
  getCurrentUser: () => MobileAuthUser | null;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  signInWithEmail: (email: string, password: string) => Promise<MobileAuthUser>;
  registerWithEmail: (
    email: string,
    password: string,
  ) => Promise<MobileAuthUser>;
  signOut: () => Promise<void>;
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let emulatorConnected = false;

function mapUser(user: User | null): MobileAuthUser | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
  };
}

function initFirebaseAuth(config: FirebaseMobileConfig): Auth {
  if (cachedAuth) return cachedAuth;

  if (!cachedApp) {
    const existing = getApps();
    cachedApp =
      existing.length > 0
        ? existing[0]!
        : initializeApp({
            apiKey: config.apiKey,
            authDomain: config.authDomain,
            projectId: config.projectId,
            appId: config.appId,
          });
  }

  cachedAuth = getAuth(cachedApp);
  if (config.authEmulatorHost && !emulatorConnected) {
    const emulatorUrl = config.authEmulatorHost.startsWith("http")
      ? config.authEmulatorHost
      : `http://${config.authEmulatorHost}`;
    connectAuthEmulator(cachedAuth, emulatorUrl, { disableWarnings: true });
    emulatorConnected = true;
  }
  return cachedAuth;
}

export function mapMobileAuthError(error: unknown): string {
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string"
      ? (error as { code: string }).code
      : "";

  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Email hoặc mật khẩu không đúng.";
    case "auth/invalid-email":
      return "Địa chỉ email không hợp lệ.";
    case "auth/email-already-in-use":
      return "Email này đã được đăng ký.";
    case "auth/weak-password":
      return "Mật khẩu cần tối thiểu 6 ký tự.";
    case "auth/network-request-failed":
      return "Không có kết nối mạng. Bạn vẫn có thể học với gói đã tải về.";
    default:
      return "Không thể đăng nhập lúc này. Vui lòng thử lại.";
  }
}

export function createFirebaseMobileAuthAdapter(
  config: FirebaseMobileConfig | null,
): MobileAuthAdapter {
  if (!config) {
    return {
      isConfigured: false,
      subscribe: (listener) => {
        listener(null);
        return () => {};
      },
      getCurrentUser: () => null,
      getIdToken: async () => null,
      signInWithEmail: async () => {
        throw new Error("Firebase chưa được cấu hình trên thiết bị.");
      },
      registerWithEmail: async () => {
        throw new Error("Firebase chưa được cấu hình trên thiết bị.");
      },
      signOut: async () => {},
    };
  }

  const auth = initFirebaseAuth(config);

  return {
    isConfigured: true,
    subscribe: (listener) =>
      onAuthStateChanged(auth, (user) => {
        listener(mapUser(user));
      }),
    getCurrentUser: () => mapUser(auth.currentUser),
    getIdToken: async (forceRefresh = false) => {
      const user = auth.currentUser;
      if (!user) return null;
      return user.getIdToken(forceRefresh);
    },
    signInWithEmail: async (email, password) => {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      return mapUser(cred.user)!;
    },
    registerWithEmail: async (email, password) => {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      return mapUser(cred.user)!;
    },
    signOut: async () => {
      await firebaseSignOut(auth);
    },
  };
}

