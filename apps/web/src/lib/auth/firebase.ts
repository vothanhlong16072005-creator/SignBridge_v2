import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type Auth,
  type User,
} from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";
import type { FirebaseWebConfig } from "@/lib/env";

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
}

export interface WebAuthAdapter {
  isConfigured: boolean;
  subscribe: (listener: (user: AuthUser | null) => void) => () => void;
  getCurrentUser: () => AuthUser | null;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  signInWithEmail: (email: string, password: string) => Promise<AuthUser>;
  registerWithEmail: (email: string, password: string) => Promise<AuthUser>;
  signInWithGoogle: () => Promise<AuthUser>;
  signOut: () => Promise<void>;
  updateDisplayName?: (displayName: string) => Promise<AuthUser | null>;
  sendPasswordReset?: (email: string) => Promise<void>;
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let emulatorConnected = false;

function mapFirebaseUser(user: User | null): AuthUser | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
  };
}

function initFirebaseAuth(config: FirebaseWebConfig): Auth {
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

export function getFirebaseFirestore(): Firestore | null {
  if (!cachedApp) return null;
  if (!cachedDb) {
    cachedDb = getFirestore(cachedApp);
  }
  return cachedDb;
}

/**
 * Maps Firebase Auth error codes to safe bilingual user-facing messages
 * without ever exposing tokens or internal credentials.
 */
export function mapFirebaseAuthError(
  error: unknown,
  locale: "en" | "vi" = "vi",
): string {
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string"
      ? (error as { code: string }).code
      : "";

  if (locale === "en") {
    switch (code) {
      case "auth/invalid-credential":
      case "auth/wrong-password":
      case "auth/user-not-found":
        return "Incorrect email or password.";
      case "auth/invalid-email":
        return "Please enter a valid email address.";
      case "auth/email-already-in-use":
        return "An account with this email already exists.";
      case "auth/weak-password":
        return "Password must be at least 6 characters long.";
      case "auth/too-many-requests":
        return "Too many attempts. Please wait a few minutes and try again.";
      case "auth/popup-closed-by-user":
        return "Sign-in popup was closed before finishing.";
      case "auth/network-request-failed":
        return "Network error while contacting authentication service.";
      default:
        return "Unable to authenticate right now. Please try again.";
    }
  }

  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Email hoặc mật khẩu không đúng.";
    case "auth/invalid-email":
      return "Địa chỉ email không hợp lệ.";
    case "auth/email-already-in-use":
      return "Email này đã được đăng ký tài khoản.";
    case "auth/weak-password":
      return "Mật khẩu cần tối thiểu 6 ký tự.";
    case "auth/too-many-requests":
      return "Bạn thử quá nhiều lần. Vui lòng đợi ít phút rồi thử lại.";
    case "auth/popup-closed-by-user":
      return "Cửa sổ đăng nhập đã bị đóng trước khi hoàn tất.";
    case "auth/network-request-failed":
      return "Không thể kết nối máy chủ xác thực. Kiểm tra mạng và thử lại.";
    default:
      return "Không thể đăng nhập lúc này. Vui lòng thử lại.";
  }
}

export function createFirebaseWebAuthAdapter(
  config: FirebaseWebConfig | null,
): WebAuthAdapter {
  if (!config || typeof window === "undefined") {
    return {
      isConfigured: Boolean(config),
      subscribe: (listener) => {
        listener(null);
        return () => {};
      },
      getCurrentUser: () => null,
      getIdToken: async () => null,
      signInWithEmail: async () => {
        throw new Error("Firebase chưa được cấu hình trên môi trường này.");
      },
      registerWithEmail: async () => {
        throw new Error("Firebase chưa được cấu hình trên môi trường này.");
      },
      signInWithGoogle: async () => {
        throw new Error("Firebase chưa được cấu hình trên môi trường này.");
      },
      signOut: async () => {},
    };
  }

  const auth = initFirebaseAuth(config);

  return {
    isConfigured: true,
    subscribe: (listener) =>
      onAuthStateChanged(auth, (user) => {
        listener(mapFirebaseUser(user));
      }),
    getCurrentUser: () => mapFirebaseUser(auth.currentUser),
    getIdToken: async (forceRefresh = false) => {
      const user = auth.currentUser;
      if (!user) return null;
      return user.getIdToken(forceRefresh);
    },
    signInWithEmail: async (email, password) => {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      return mapFirebaseUser(cred.user)!;
    },
    registerWithEmail: async (email, password) => {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      return mapFirebaseUser(cred.user)!;
    },
    signInWithGoogle: async () => {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      return mapFirebaseUser(cred.user)!;
    },
    signOut: async () => {
      await firebaseSignOut(auth);
    },
    updateDisplayName: async (displayName: string) => {
      if (!auth.currentUser) return null;
      await updateProfile(auth.currentUser, { displayName });
      return mapFirebaseUser(auth.currentUser);
    },
    sendPasswordReset: async (email: string) => {
      await sendPasswordResetEmail(auth, email);
    },
  };
}

