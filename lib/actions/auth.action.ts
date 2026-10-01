"use server";

import { auth, db } from "@/firebase/admin";
import { createVapiUserToken as signVapiUserToken } from "@/lib/vapi-auth";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";

// Session duration (1 week)
const SESSION_DURATION = 60 * 60 * 24 * 7;

// Set session cookie
export async function setSessionCookie(idToken: string) {
  const cookieStore = await cookies();

  // Create session cookie
  const sessionCookie = await auth.createSessionCookie(idToken, {
    expiresIn: SESSION_DURATION * 1000, // milliseconds
  });

  // Set cookie in the browser
  cookieStore.set("session", sessionCookie, {
    maxAge: SESSION_DURATION,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    sameSite: "lax",
  });
}

export async function signUp(params: SignUpParams) {
  const { idToken, name } = params;

  try {
    const identity = await auth.verifyIdToken(idToken, true);
    const uid = identity.uid;
    const email = identity.email;
    if (!email || typeof name !== "string" || name.trim().length < 3) {
      return { success: false, message: "Invalid account details." };
    }
    // check if user exists in db
    const userRecord = await db.collection("users").doc(uid).get();
    if (userRecord.exists)
      return {
        success: false,
        message: "User already exists. Please sign in.",
      };

    // save user to db
    await db.collection("users").doc(uid).create({
      name: name.trim(),
      email,
      // profileURL,
      // resumeURL,
    });

    return {
      success: true,
      message: "Account created successfully. Please sign in.",
    };
  } catch (error: unknown) {
    console.error("Error creating user:", error);

    // Handle Firebase specific errors
    if (error instanceof Error && "code" in error && error.code === "auth/email-already-exists") {
      return {
        success: false,
        message: "This email is already in use",
      };
    }

    return {
      success: false,
      message: "Failed to create account. Please try again.",
    };
  }
}

export async function signIn(params: SignInParams) {
  const { email, idToken } = params;

  try {
    const identity = await auth.verifyIdToken(idToken, true);
    if (identity.email !== email) return { success: false, message: "Invalid account details." };
    const userRecord = await auth.getUser(identity.uid);
    if (!userRecord)
      return {
        success: false,
        message: "User does not exist. Create an account.",
      };

    await setSessionCookie(idToken);
    return { success: true, message: "Signed in successfully." };
  } catch (error: unknown) {
    console.error("Sign in failed:", error);

    return {
      success: false,
      message: "Failed to log into account. Please try again.",
    };
  }
}

// Sign out user by clearing the session cookie
export async function signOut() {
  const cookieStore = await cookies();

  cookieStore.delete("session");
}

export async function updateUserProfile(params: UpdateProfileParams) {
  const { userId, name, profileImage } = params;
  const currentUser = await getCurrentUser();
  const trimmedName = name.trim();

  if (!currentUser || currentUser.id !== userId) {
    return {
      success: false,
      message: "You are not allowed to update this profile.",
    };
  }

  if (trimmedName.length < 3) {
    return {
      success: false,
      message: "Name must be at least 3 characters.",
    };
  }

  try {
    await db
      .collection("users")
      .doc(userId)
      .set(
        {
          name: trimmedName,
          ...(profileImage ? { profileImage } : {}),
        },
        { merge: true }
      );

    revalidatePath("/");
    revalidatePath("/profile");
    revalidatePath("/settings");

    return {
      success: true,
      message: "Profile updated successfully.",
    };
  } catch (error) {
    console.error("Error updating profile:", error);

    return {
      success: false,
      message: "Failed to update profile. Please try again.",
    };
  }
}

// Get current user from session cookie
export async function getCurrentUser(): Promise<User | null> {
  const cookieStore = await cookies();

  const sessionCookie = cookieStore.get("session")?.value;
  if (!sessionCookie) return null;

  try {
    const decodedClaims = await auth.verifySessionCookie(sessionCookie, true);

    // get user info from db
    const userRecord = await db
      .collection("users")
      .doc(decodedClaims.uid)
      .get();
    if (!userRecord.exists) return null;

    return {
      ...userRecord.data(),
      id: userRecord.id,
    } as User;
  } catch (error) {
    console.log(error);

    // Invalid or expired session
    return null;
  }
}

export async function createVapiUserToken() {
  const user = await getCurrentUser();

  if (!user) {
    throw new Error("Unauthorized");
  }

  return signVapiUserToken(user.id);
}

// Check if user is authenticated
export async function isAuthenticated() {
  const user = await getCurrentUser();
  return !!user;
}
