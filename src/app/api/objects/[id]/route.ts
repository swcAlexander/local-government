import { getServerSession } from "next-auth";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { authOptions } from "@/app/api/auth/[...nextauth]/authOptions";
import connectMongoDB from "@/libs/mongodb";
import Household from "@/libs/models/object";

type Context = { params: { id: string } };

export async function GET(_req: Request, { params }: Context) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!mongoose.isValidObjectId(params.id)) {
        return NextResponse.json({ error: "Invalid id" }, { status: 400 });
    }

    await connectMongoDB();
    const data = await Household.findOne({ _id: params.id, owner: session.user.id });
    if (!data) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ data }, { status: 200 });
}

export async function PUT(req: Request, { params }: Context) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!mongoose.isValidObjectId(params.id)) {
        return NextResponse.json({ error: "Invalid id" }, { status: 400 });
    }

    let data: unknown;
    try {
        data = await req.json();
    } catch (error) {
        if (error instanceof SyntaxError) {
            return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
        }
        throw error;
    }
    const allowedFields = new Set([
        "account", "year", "totalArea", "livinSpace", "numberOfRooms",
        "empty", "ownership", "householdMembers", "ground", "address",
    ]);
    if (!data || typeof data !== "object" || Array.isArray(data) ||
        globalThis.Object.keys(data).some((key) => !allowedFields.has(key))) {
        return NextResponse.json({ error: "Invalid update fields" }, { status: 400 });
    }

    await connectMongoDB();
    try {
        const updated = await Household.findOneAndUpdate(
            { _id: params.id, owner: session.user.id },
            { $set: data },
            { runValidators: true, new: true },
        );
        if (!updated) {
            return NextResponse.json({ error: "Not found" }, { status: 404 });
        }
        return NextResponse.json({ message: "Object updated!", data: updated }, { status: 200 });
    } catch (error) {
        if (error instanceof mongoose.Error.ValidationError || error instanceof mongoose.Error.CastError) {
            return NextResponse.json({ error: "Invalid data" }, { status: 400 });
        }
        throw error;
    }
}
