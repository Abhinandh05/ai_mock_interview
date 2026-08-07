import { SignJWT, jwtVerify } from "jose";

/** Session lifetime in seconds (1 week). */
export const SESSION_DURATION = 60 * 60 * 24 * 7;

export const SESSION_COOKIE_NAME = "session";

function getSecretKey() {
    const secret = process.env.AUTH_SECRET;

    if (!secret) {
        throw new Error(
            "AUTH_SECRET is not set. Add it to .env.local (see .env.example)."
        );
    }

    return new TextEncoder().encode(secret);
}

/** Signs a JWT that identifies the user for the lifetime of the session cookie. */
export async function createSessionToken(userId: string) {
    return await new SignJWT({ userId })
        .setProtectedHeader({ alg: "HS256" })
        .setIssuedAt()
        .setExpirationTime(`${SESSION_DURATION}s`)
        .sign(getSecretKey());
}

/** Returns the user id carried by the token, or null if it is invalid/expired. */
export async function verifySessionToken(token: string) {
    try {
        const { payload } = await jwtVerify(token, getSecretKey(), {
            algorithms: ["HS256"],
        });

        const userId = payload.userId;
        return typeof userId === "string" ? userId : null;
    } catch {
        return null;
    }
}
