import mongoose from "mongoose";

const MONGODB_URI = process.env.MONGODB_URI;
const MONGODB_DB = process.env.MONGODB_DB || "ai_mock_interview";

type MongooseCache = {
    conn: typeof mongoose | null;
    promise: Promise<typeof mongoose> | null;
};

declare global {
    // eslint-disable-next-line no-var
    var _mongooseCache: MongooseCache | undefined;
}

// Next.js reloads server modules on every change in dev, so the connection is
// cached on globalThis to avoid opening a new pool on each reload.
const cached: MongooseCache = global._mongooseCache ?? { conn: null, promise: null };
global._mongooseCache = cached;

export async function connectToDatabase() {
    if (cached.conn) return cached.conn;

    if (!MONGODB_URI) {
        throw new Error(
            "MONGODB_URI is not set. Add it to .env.local (see .env.example)."
        );
    }

    if (!cached.promise) {
        cached.promise = mongoose
            .connect(MONGODB_URI, {
                dbName: MONGODB_DB,
                bufferCommands: false,
            })
            .catch((error) => {
                // Reset so the next call retries instead of reusing a rejected promise.
                cached.promise = null;
                throw error;
            });
    }

    cached.conn = await cached.promise;
    return cached.conn;
}

export function isValidObjectId(id?: string | null) {
    return !!id && mongoose.Types.ObjectId.isValid(id);
}

export default connectToDatabase;
