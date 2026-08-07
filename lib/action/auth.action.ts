"use server";

import { cookies } from "next/headers";
import bcrypt from "bcryptjs";

import { connectToDatabase, isValidObjectId } from "@/lib/mongodb";
import { UserModel } from "@/lib/models/user.model";
import { serializeUser } from "@/lib/serialize";
import {
    SESSION_COOKIE_NAME,
    SESSION_DURATION,
    createSessionToken,
    verifySessionToken,
} from "@/lib/session";

const SALT_ROUNDS = 12;

export async function setSessionCookie(userId: string) {
    const cookieStore = await cookies();
    const token = await createSessionToken(userId);

    cookieStore.set(SESSION_COOKIE_NAME, token, {
        maxAge: SESSION_DURATION,
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        path: "/",
        sameSite: "lax",
    });
}

export async function signUp(params: SignUpParams) {
    const { name, email, password } = params;

    try {
        await connectToDatabase();

        const normalizedEmail = email.trim().toLowerCase();
        const existingUser = await UserModel.findOne({ email: normalizedEmail }).lean();

        if (existingUser)
            return { success: false, message: "User already exists. Please sign in." };

        const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

        await UserModel.create({
            name: name.trim(),
            email: normalizedEmail,
            password: passwordHash,
        });

        return {
            success: true,
            message: "Account created successfully. Please sign in.",
        };
    } catch (error: unknown) {
        console.error("Error creating user:", error);

        // Unique index on email — someone signed up with it between the check
        // above and the insert.
        if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
            return { success: false, message: "This email is already in use" };
        }

        return {
            success: false,
            message: "Failed to create account. Please try again.",
        };
    }
}

export async function signIn(params: SignInParams) {
    const { email, password } = params;

    try {
        await connectToDatabase();

        const user = await UserModel.findOne({
            email: email.trim().toLowerCase(),
        }).lean();

        if (!user)
            return { success: false, message: "User does not exist. Create an account." };

        const passwordMatches = await bcrypt.compare(password, user.password);

        if (!passwordMatches)
            return { success: false, message: "Invalid email or password." };

        await setSessionCookie(String(user._id));

        return { success: true, message: "Signed in successfully." };
    } catch (error) {
        console.error("Error signing in:", error);
        return {
            success: false,
            message: "Failed to log into account. Please try again.",
        };
    }
}

export async function signOut() {
    const cookieStore = await cookies();
    cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getCurrentUser(): Promise<User | null> {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;

    try {
        const userId = await verifySessionToken(token);
        if (!userId || !isValidObjectId(userId)) return null;

        await connectToDatabase();

        const user = await UserModel.findById(userId).select("name email").lean();
        if (!user) return null;

        return serializeUser(user);
    } catch (error) {
        console.log(error);
        return null;
    }
}

export async function isAuthenticated() {
    const user = await getCurrentUser();
    return !!user;
}
