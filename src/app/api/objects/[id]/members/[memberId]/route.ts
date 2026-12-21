import { getServerSession } from "next-auth";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { authOptions } from "@/app/api/auth/[...nextauth]/authOptions";
import connectMongoDB from "@/libs/mongodb";
import Household from "@/libs/models/object";

type Context = { params: { id: string; memberId: string } };

export async function PUT(req: Request, { params }: Context) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!mongoose.isValidObjectId(params.id) || !mongoose.isValidObjectId(params.memberId)) {
        return NextResponse.json({ error: "Invalid id" }, { status: 400 });
    }

    let body: unknown;
    try {
        body = await req.json();
    } catch (error) {
        if (error instanceof SyntaxError) {
            return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
        }
        throw error;
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return NextResponse.json({ error: "Invalid data" }, { status: 400 });
    }
    const data = body as Record<string, unknown>;
    if (
        typeof data.surname !== "string" || !data.surname.trim() ||
        typeof data.name !== "string" || !data.name.trim() ||
        typeof data.fatherName !== "string" || !data.fatherName.trim() ||
        typeof data.birthday !== "string" || !data.birthday ||
        typeof data.dateOfRegistration !== "string" || !data.dateOfRegistration ||
        (data.dateOfDischarge != null && typeof data.dateOfDischarge !== "string") ||
        typeof data.isOwner !== "boolean"
    ) {
        return NextResponse.json({ error: "Invalid data" }, { status: 400 });
    }

    await connectMongoDB();
    const household = await Household.findOne({ _id: params.id, owner: session.user.id });
    const member = household?.householdMembers.id(params.memberId);
    if (!member) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (data.isOwner) {
        household.householdMembers.forEach((item: { isOwner: boolean }) => {
            item.isOwner = false;
        });
    }
    member.set({
        surname: data.surname.trim(),
        name: data.name.trim(),
        fatherName: data.fatherName.trim(),
        birthday: data.birthday,
        dateOfRegistration: data.dateOfRegistration,
        dateOfDischarge: data.dateOfDischarge || undefined,
        isOwner: data.isOwner,
    });
    try {
        await household.validate();
    } catch (error) {
        if (error instanceof mongoose.Error.ValidationError) {
            return NextResponse.json({ error: "Invalid data" }, { status: 400 });
        }
        throw error;
    }
    await household.save();
    return NextResponse.json({ data: household }, { status: 200 });
}

export async function DELETE(_req: Request, { params }: Context) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!mongoose.isValidObjectId(params.id) || !mongoose.isValidObjectId(params.memberId)) {
        return NextResponse.json({ error: "Invalid id" }, { status: 400 });
    }

    await connectMongoDB();
    const household = await Household.findOne({ _id: params.id, owner: session.user.id });
    const member = household?.householdMembers.id(params.memberId);
    if (!member) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    member.deleteOne();
    await household.save();
    return NextResponse.json({ data: household }, { status: 200 });
}
