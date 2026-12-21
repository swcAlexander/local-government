import { getServerSession } from "next-auth";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { authOptions } from "@/app/api/auth/[...nextauth]/authOptions";
import connectMongoDB from "@/libs/mongodb";
import Household from "@/libs/models/object";
import { inTransaction, isMemberLinked } from "@/libs/families";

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
        (data.dateOfRegistration != null && typeof data.dateOfRegistration !== "string") ||
        (data.dateOfDischarge != null && typeof data.dateOfDischarge !== "string") ||
        (data.dateOfDischarge && !data.dateOfRegistration) ||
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
        dateOfRegistration: data.dateOfRegistration || null,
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
    const owner = session.user.id;
    return inTransaction(async (dbSession) => {
        const household = await Household.findOne({ _id: params.id, owner }).session(dbSession);
        const member = household?.householdMembers.id(params.memberId);
        if (!member) return NextResponse.json({ error: "Not found" }, { status: 404 });
        if (await isMemberLinked(owner, params.id, params.memberId, dbSession)) {
            return NextResponse.json({ error: "Спочатку видаліть родинні зв’язки цієї людини." }, { status: 409 });
        }
        member.deleteOne();
        await household.save({ session: dbSession });
        return NextResponse.json({ data: household }, { status: 200 });
    });
}
